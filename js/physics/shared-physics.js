/**
 * 共享物理引擎（云端 + 客户端通用）
 *
 * 设计目标：
 *   1. 纯计算模块，零外部依赖（无 Canvas、无 wx、无 DOM）
 *   2. 固定时间步长，帧率无关，保证跨设备确定性
 *   3. 零随机数 —— 相同输入必然产生相同输出
 *   4. 所有坐标归一化到 0~1 范围，与屏幕尺寸解耦
 *
 * 虚拟画布参考尺寸：375 × 667（设计稿基准）
 */

(function(global) {
    'use strict';

    // ==================== 虚拟基准配置（固定值，绝不依赖设备屏幕；基准：iPhone 16 Pro 402×874） ====================
    var VW = 402;   // Virtual Width
    var VH = 874;   // Virtual Height

    var _houseCenterY_raw = Math.round(VH * 0.22);     // 192
    var _startLineY_raw   = VH - 90;                   // 784
    var _backLineY_raw    = _houseCenterY_raw - 60;    // 132

    var PHYSICS_CONFIG = {
        WIDTH: VW,
        HEIGHT: VH,
        STONE_RADIUS: 15,
        HOUSE_CENTER_X: Math.round(VW / 2),         // 201
        HOUSE_CENTER_Y: _backLineY_raw + 72,        // 204
        HOUSE_RINGS: [24, 48, 72],
        HOG_LINE_Y: Math.round(_houseCenterY_raw + (_startLineY_raw - _houseCenterY_raw) * 0.45), // 458
        BACK_LINE_Y: _backLineY_raw,
        START_LINE_Y: _startLineY_raw,

        // 物理常量
        FRICTION: 0.985,
        FRICTION_LOW: 0.93,
        LOW_SPEED_THRESHOLD: 1.5,
        WALL_BOUNCE: 0.3,
        STONE_BOUNCE: 0.5,
        STOP_THRESHOLD: 0.08,

        // 弹弓参数（用于 AI 力量校准）
        SLINGSHOT_ANCHOR_Y: _startLineY_raw - 190,  // 594
        SLINGSHOT_MAX_PULL: 150,
        SLINGSHOT_MAX_SPEED: 12
    };

    // 轨迹采样间隔（每隔多少步记录一帧）
    var TRAJECTORY_SAMPLE_INTERVAL = 2;  // 每2帧采样一次，关键帧间隔约33ms，线性插值与真实物理曲线的误差<0.5px

    // ==================== 内部 Stone 类 ====================

    /**
     * 纯物理冰壶（无渲染，无随机数）
     */
    function SharedStone(id, x, y, team) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.radius = PHYSICS_CONFIG.STONE_RADIUS;
        this.team = team;
        this.removed = false;
        // 注意：无 angle / angularVelocity —— 共享引擎不需要视觉旋转
    }

    SharedStone.prototype.update = function() {
        if (this.removed) return;

        // 欧拉积分（固定步长 dt=1，相当于 60fps 下的 1 帧）
        this.x += this.vx;
        this.y += this.vy;

        // 摩擦衰减
        this.vx *= PHYSICS_CONFIG.FRICTION;
        this.vy *= PHYSICS_CONFIG.FRICTION;

        // 低速急刹
        var speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        if (speed < PHYSICS_CONFIG.LOW_SPEED_THRESHOLD && speed > 0.01) {
            this.vx *= PHYSICS_CONFIG.FRICTION_LOW;
            this.vy *= PHYSICS_CONFIG.FRICTION_LOW;
        }

        // 边界碰撞
        var r = this.radius;
        var W = PHYSICS_CONFIG.WIDTH;
        var H = PHYSICS_CONFIG.HEIGHT;
        if (this.x - r < 0) { this.x = r; this.vx = Math.abs(this.vx) * PHYSICS_CONFIG.WALL_BOUNCE; }
        if (this.x + r > W) { this.x = W - r; this.vx = -Math.abs(this.vx) * PHYSICS_CONFIG.WALL_BOUNCE; }
        if (this.y - r < 0) { this.y = r; this.vy = Math.abs(this.vy) * PHYSICS_CONFIG.WALL_BOUNCE; }
        if (this.y + r > H) { this.y = H - r; this.vy = -Math.abs(this.vy) * PHYSICS_CONFIG.WALL_BOUNCE; }
    };

    SharedStone.prototype.applyImpulse = function(dirX, dirY, power) {
        this.vx += dirX * power;
        this.vy += dirY * power;
        // 无 angularVelocity —— 确定性保证
    };

    SharedStone.prototype.getSpeed = function() {
        return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    };

    SharedStone.prototype.isStopped = function() {
        return this.getSpeed() < PHYSICS_CONFIG.STOP_THRESHOLD;
    };

    // ==================== 内部 PhysicsWorld ====================

    function SharedWorld() {
        this.stones = [];
        this.nextId = 0;
    }

    SharedWorld.prototype.addStone = function(stone) {
        this.stones.push(stone);
    };

    SharedWorld.prototype.step = function() {
        for (var i = 0; i < this.stones.length; i++) {
            this.stones[i].update();
        }
        this._checkCollisions();
    };

    SharedWorld.prototype._checkCollisions = function() {
        var stones = this.stones;
        var events = this._collisionEvents;
        var currentStep = this._stepCount || 0;
        for (var i = 0; i < stones.length; i++) {
            for (var j = i + 1; j < stones.length; j++) {
                var s1 = stones[i];
                var s2 = stones[j];
                if (s1.removed || s2.removed) continue;

                var dx = s2.x - s1.x;
                var dy = s2.y - s1.y;
                var dist = Math.sqrt(dx * dx + dy * dy);
                var minDist = s1.radius + s2.radius;

                if (dist < minDist && dist > 0) {
                    // 重叠分离
                    var overlap = minDist - dist;
                    var nx = dx / dist;
                    var ny = dy / dist;
                    s1.x -= nx * overlap * 0.5;
                    s1.y -= ny * overlap * 0.5;
                    s2.x += nx * overlap * 0.5;
                    s2.y += ny * overlap * 0.5;

                    // 记录碰撞事件（归一化坐标 + 步数）
                    if (events) {
                        var cx = (s1.x + s2.x) / 2;
                        var cy = (s1.y + s2.y) / 2;
                        var cn = toNormalized(cx, cy);
                        events.push({
                            step: currentStep,
                            x: cn.x,
                            y: cn.y,
                            team: s1.team
                        });
                    }

                    // 相对速度
                    var dvx = s2.vx - s1.vx;
                    var dvy = s2.vy - s1.vy;
                    var velAlongNormal = dvx * nx + dvy * ny;
                    if (velAlongNormal > 0) continue;

                    // 冲量
                    var impulse = -(1 + PHYSICS_CONFIG.STONE_BOUNCE) * velAlongNormal / 2;
                    s1.vx -= impulse * nx;
                    s1.vy -= impulse * ny;
                    s2.vx += impulse * nx;
                    s2.vy += impulse * ny;
                }
            }
        }
    };

    SharedWorld.prototype.allStopped = function() {
        if (this.stones.length === 0) return true;
        for (var i = 0; i < this.stones.length; i++) {
            if (!this.stones[i].isStopped()) return false;
        }
        return true;
    };

    // ==================== 计分 ====================

    function calculateScore(stones) {
        var cx = PHYSICS_CONFIG.HOUSE_CENTER_X;
        var cy = PHYSICS_CONFIG.HOUSE_CENTER_Y;
        var outerR = PHYSICS_CONFIG.HOUSE_RINGS[2];

        var inHouse = [];
        for (var i = 0; i < stones.length; i++) {
            var s = stones[i];
            if (s.removed) continue;
            var dx = s.x - cx;
            var dy = s.y - cy;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < outerR) {
                inHouse.push({ stone: s, distance: dist });
            }
        }

        inHouse.sort(function(a, b) { return a.distance - b.distance; });

        if (inHouse.length === 0) return { red: 0, blue: 0, scoringStones: [] };

        var winner = inHouse[0].stone.team;
        var score = 0;
        var scoringStones = [];
        for (var j = 0; j < inHouse.length; j++) {
            if (inHouse[j].stone.team === winner) {
                score++;
                scoringStones.push(inHouse[j].stone);
            } else {
                break;
            }
        }

        var result = { red: 0, blue: 0, scoringStones: scoringStones };
        result[winner] = score;
        return result;
    }

    // ==================== 归一化工具 ====================

    /**
     * 虚拟像素坐标 → 归一化坐标（0~1）
     */
    function toNormalized(vx, vy) {
        return {
            x: vx / PHYSICS_CONFIG.WIDTH,
            y: vy / PHYSICS_CONFIG.HEIGHT
        };
    }

    /**
     * 归一化坐标 → 虚拟像素坐标
     */
    function fromNormalized(nx, ny) {
        return {
            x: nx * PHYSICS_CONFIG.WIDTH,
            y: ny * PHYSICS_CONFIG.HEIGHT
        };
    }

    // ==================== 轨迹快照 ====================

    /**
     * 获取当前所有冰壶的快照（归一化坐标）
     */
    function takeSnapshot(stones) {
        var snap = [];
        for (var i = 0; i < stones.length; i++) {
            var s = stones[i];
            var n = toNormalized(s.x, s.y);
            snap.push({
                id: s.id,
                x: n.x,
                y: n.y,
                team: s.team,
                removed: s.removed
            });
        }
        return snap;
    }

    // ==================== 主入口：模拟一次投壶 ====================

    /**
     * 模拟一次完整的冰壶发射，从发射到所有冰壶静止。
     *
     * @param {Object} params
     *   params.shotData = {
     *     dirX: number,     // 发射方向 X（单位向量）
     *     dirY: number,     // 发射方向 Y（单位向量）
     *     power: number,    // 发射力度
     *     stoneX: number,   // 发射起始 X（归一化 0~1）
     *     stoneY: number,   // 发射起始 Y（归一化 0~1）
     *     team: string,     // 'red' | 'blue'
     *     stoneIndex: number // 本回合第几个冰壶（用于 ID 计算）
     *   }
     *   params.existingStones = [
     *     { id, x, y, team, removed }  // 归一化坐标
     *   ]
     *
     * @returns {Object}
     *   {
     *     trajectory: [               // 关键帧数组（归一化坐标）
     *       { t: 0, stones: [...] },
     *       { t: 3, stones: [...] },
     *       ...
     *     ],
     *     finalState: [...],          // 最终静止状态（归一化坐标）
     *     scoring: { red, blue, scoringStones },
     *     meta: { totalSteps, simDurationMs }
     *   }
     */
    function simulateShot(params) {
        var startTime = Date.now();

        var shotData = params.shotData;
        var existingStones = params.existingStones || [];

        // 1. 创建物理世界，添加已有冰壶
        var world = new SharedWorld();

        var maxExistingId = 0;
        for (var i = 0; i < existingStones.length; i++) {
            var es = existingStones[i];
            var vPos = fromNormalized(es.x, es.y);
            var stone = new SharedStone(es.id, vPos.x, vPos.y, es.team);
            stone.removed = es.removed || false;
            world.addStone(stone);
            if (es.id > maxExistingId) maxExistingId = es.id;
        }
        world.nextId = maxExistingId + 1;

        // 2. 创建新冰壶
        var startPos = fromNormalized(shotData.stoneX, shotData.stoneY);
        var newStone = new SharedStone(world.nextId++, startPos.x, startPos.y, shotData.team);

        // 3. 施加冲量
        newStone.applyImpulse(shotData.dirX, shotData.dirY, shotData.power);
        world.addStone(newStone);

        // 4. 运行模拟，录制轨迹 + 碰撞事件
        var trajectory = [];
        var collisionEvents = [];
        world._collisionEvents = collisionEvents;
        var stepCount = 0;
        var MAX_STEPS = 3000; // 安全上限（~50 秒 @60fps），防止死循环

        // 记录初始帧
        trajectory.push({ t: 0, stones: takeSnapshot(world.stones) });

        while (!world.allStopped() && stepCount < MAX_STEPS) {
            world._stepCount = stepCount;
            world.step();
            stepCount++;

            if (stepCount % TRAJECTORY_SAMPLE_INTERVAL === 0) {
                trajectory.push({ t: stepCount, stones: takeSnapshot(world.stones) });
            }
        }

        // 确保最后一帧被记录
        if (stepCount % TRAJECTORY_SAMPLE_INTERVAL !== 0) {
            trajectory.push({ t: stepCount, stones: takeSnapshot(world.stones) });
        }

        // 5. Hog 线判定：超过 Hog 线的冰壶标记为 removed
        for (var k = 0; k < world.stones.length; k++) {
            var st = world.stones[k];
            if (st.y >= PHYSICS_CONFIG.HOG_LINE_Y && !st.removed) {
                st.removed = true;
            }
        }

        // 6. 最终状态快照
        var finalState = takeSnapshot(world.stones);

        // 7. 计分（仅当场上所有冰壶都投完后有意义；单次投壶后也返回以供参考）
        var scoring = calculateScore(world.stones);

        // 8. 标记 scoringStones 为 ID 数组，方便传输
        var scoringStoneIds = [];
        for (var ssi = 0; ssi < scoring.scoringStones.length; ssi++) {
            scoringStoneIds.push(scoring.scoringStones[ssi].id);
        }

        var simDurationMs = Date.now() - startTime;

        return {
            trajectory: trajectory,
            collisionEvents: collisionEvents,
            finalState: finalState,
            scoring: {
                red: scoring.red,
                blue: scoring.blue,
                scoringStoneIds: scoringStoneIds
            },
            meta: {
                totalSteps: stepCount,
                simDurationMs: simDurationMs
            }
        };
    }

    // ==================== 导出 ====================
    global.SharedPhysics = {
        CONFIG: PHYSICS_CONFIG,
        simulateShot: simulateShot,
        calculateScore: calculateScore,
        toNormalized: toNormalized,
        fromNormalized: fromNormalized
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
