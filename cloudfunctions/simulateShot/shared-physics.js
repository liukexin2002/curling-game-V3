/**
 * 共享物理引擎（云端版本 - CommonJS 导出）
 * 与客户端 js/physics/shared-physics.js 保持逻辑完全一致，
 * 仅导出方式不同 —— 云函数 Node.js 环境使用 module.exports。
 */

'use strict';

// ==================== 虚拟基准配置（固定值，绝不依赖设备屏幕；基准：iPhone 16 Pro 402×874） ====================
var VW = 402;
var VH = 874;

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
    FRICTION: 0.985,
    FRICTION_LOW: 0.93,
    LOW_SPEED_THRESHOLD: 1.5,
    WALL_BOUNCE: 0.3,
    STONE_BOUNCE: 0.5,
    STOP_THRESHOLD: 0.08,
    SLINGSHOT_ANCHOR_Y: _startLineY_raw - 190,  // 594
    SLINGSHOT_MAX_PULL: 150,
    SLINGSHOT_MAX_SPEED: 12
};

var TRAJECTORY_SAMPLE_INTERVAL = 2;  // 每2帧采样一次，关键帧间隔约33ms，线性插值与真实物理曲线的误差<0.5px

// ==================== 内部 Stone 类 ====================
function SharedStone(id, x, y, team) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = PHYSICS_CONFIG.STONE_RADIUS;
    this.team = team;
    this.removed = false;
}

SharedStone.prototype.update = function() {
    if (this.removed) return;
    this.x += this.vx;
    this.y += this.vy;
    this.vx *= PHYSICS_CONFIG.FRICTION;
    this.vy *= PHYSICS_CONFIG.FRICTION;
    var speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    if (speed < PHYSICS_CONFIG.LOW_SPEED_THRESHOLD && speed > 0.01) {
        this.vx *= PHYSICS_CONFIG.FRICTION_LOW;
        this.vy *= PHYSICS_CONFIG.FRICTION_LOW;
    }
    var r = this.radius, W = PHYSICS_CONFIG.WIDTH, H = PHYSICS_CONFIG.HEIGHT;
    if (this.x - r < 0) { this.x = r; this.vx = Math.abs(this.vx) * PHYSICS_CONFIG.WALL_BOUNCE; }
    if (this.x + r > W) { this.x = W - r; this.vx = -Math.abs(this.vx) * PHYSICS_CONFIG.WALL_BOUNCE; }
    if (this.y - r < 0) { this.y = r; this.vy = Math.abs(this.vy) * PHYSICS_CONFIG.WALL_BOUNCE; }
    if (this.y + r > H) { this.y = H - r; this.vy = -Math.abs(this.vy) * PHYSICS_CONFIG.WALL_BOUNCE; }
};

SharedStone.prototype.applyImpulse = function(dirX, dirY, power) {
    this.vx += dirX * power;
    this.vy += dirY * power;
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
            var s1 = stones[i], s2 = stones[j];
            if (s1.removed || s2.removed) continue;
            var dx = s2.x - s1.x, dy = s2.y - s1.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            var minDist = s1.radius + s2.radius;
            if (dist < minDist && dist > 0) {
                var overlap = minDist - dist;
                var nx = dx / dist, ny = dy / dist;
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

                var dvx = s2.vx - s1.vx, dvy = s2.vy - s1.vy;
                var velAlongNormal = dvx * nx + dvy * ny;
                if (velAlongNormal > 0) continue;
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
    var cx = PHYSICS_CONFIG.HOUSE_CENTER_X, cy = PHYSICS_CONFIG.HOUSE_CENTER_Y;
    var outerR = PHYSICS_CONFIG.HOUSE_RINGS[2];
    var inHouse = [];
    for (var i = 0; i < stones.length; i++) {
        var s = stones[i];
        if (s.removed) continue;
        var dx = s.x - cx, dy = s.y - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < outerR) inHouse.push({ stone: s, distance: dist });
    }
    inHouse.sort(function(a, b) { return a.distance - b.distance; });
    if (inHouse.length === 0) return { red: 0, blue: 0, scoringStones: [] };
    var winner = inHouse[0].stone.team;
    var score = 0;
    var scoringStones = [];
    for (var j = 0; j < inHouse.length; j++) {
        if (inHouse[j].stone.team === winner) { score++; scoringStones.push(inHouse[j].stone); }
        else break;
    }
    var result = { red: 0, blue: 0, scoringStones: scoringStones };
    result[winner] = score;
    return result;
}

// ==================== 归一化工具 ====================
function toNormalized(vx, vy) {
    return { x: vx / PHYSICS_CONFIG.WIDTH, y: vy / PHYSICS_CONFIG.HEIGHT };
}

function fromNormalized(nx, ny) {
    return { x: nx * PHYSICS_CONFIG.WIDTH, y: ny * PHYSICS_CONFIG.HEIGHT };
}

// ==================== 轨迹快照 ====================
function takeSnapshot(stones) {
    var snap = [];
    for (var i = 0; i < stones.length; i++) {
        var s = stones[i];
        var n = toNormalized(s.x, s.y);
        snap.push({ id: s.id, x: n.x, y: n.y, team: s.team, removed: s.removed });
    }
    return snap;
}

// ==================== 主入口 ====================
function simulateShot(params) {
    var startTime = Date.now();
    var shotData = params.shotData;
    var existingStones = params.existingStones || [];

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

    var startPos = fromNormalized(shotData.stoneX, shotData.stoneY);
    var newStone = new SharedStone(world.nextId++, startPos.x, startPos.y, shotData.team);
    newStone.applyImpulse(shotData.dirX, shotData.dirY, shotData.power);
    world.addStone(newStone);

    var trajectory = [];
    var collisionEvents = [];
    world._collisionEvents = collisionEvents;
    var stepCount = 0;
    var MAX_STEPS = 3000;
    trajectory.push({ t: 0, stones: takeSnapshot(world.stones) });

    while (!world.allStopped() && stepCount < MAX_STEPS) {
        world._stepCount = stepCount;
        world.step();
        stepCount++;
        if (stepCount % TRAJECTORY_SAMPLE_INTERVAL === 0) {
            trajectory.push({ t: stepCount, stones: takeSnapshot(world.stones) });
        }
    }
    if (stepCount % TRAJECTORY_SAMPLE_INTERVAL !== 0) {
        trajectory.push({ t: stepCount, stones: takeSnapshot(world.stones) });
    }

    for (var k = 0; k < world.stones.length; k++) {
        var st = world.stones[k];
        if (st.y >= PHYSICS_CONFIG.HOG_LINE_Y && !st.removed) st.removed = true;
    }

    var finalState = takeSnapshot(world.stones);
    var scoring = calculateScore(world.stones);
    var scoringStoneIds = [];
    for (var ssi = 0; ssi < scoring.scoringStones.length; ssi++) {
        scoringStoneIds.push(scoring.scoringStones[ssi].id);
    }

    var simDurationMs = Date.now() - startTime;

    return {
        trajectory: trajectory,
        collisionEvents: collisionEvents,
        finalState: finalState,
        scoring: { red: scoring.red, blue: scoring.blue, scoringStoneIds: scoringStoneIds },
        meta: { totalSteps: stepCount, simDurationMs: simDurationMs }
    };
}

// ==================== CommonJS 导出 ====================
module.exports = {
    CONFIG: PHYSICS_CONFIG,
    simulateShot: simulateShot,
    calculateScore: calculateScore,
    toNormalized: toNormalized,
    fromNormalized: fromNormalized
};
