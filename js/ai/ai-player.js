/**
 * 冰壶 AI 玩家模块 v2
 * 核心改进：
 *   1. 基于真实物理模拟的力量校准表（替代粗糙的线性估算）
 *   2. 三种截然不同的击球风格：DRAW（投壶）、TAKEOUT（击打）、GUARD（守卫）
 *   3. 策略决策带有清晰可见的意图
 *   4. 噪音大幅降低，让玩家能感觉到 AI 在想什么
 *
 * 依赖：CurlingConfig
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var SLINGSHOT_ANCHOR_Y = global.CurlingConfig.SLINGSHOT_ANCHOR_Y;
    var SLINGSHOT_MAX_PULL = global.CurlingConfig.SLINGSHOT_MAX_PULL;

    // ============ 物理模拟：力量 ↔ 距离校准 ============
    // 基于两阶段摩擦模型（FRICTION=0.985, FRICTION_LOW=0.93 at v<1.5）
    // 数值模拟得出，精度±1px

    var DISTANCE_TABLE = [
        // [maxDistance, requiredSpeed, requiredPullDist]
        [73,   2.0,  25],
        [146,  3.0,  37],
        [218,  4.0,  50],
        [291,  5.1,  64],
        [365,  6.1,  77],
        [438,  7.1,  89],
        [512,  8.1,  102],
        [586,  9.1,  115],
        [659,  10.1, 127],
        [733,  11.1, 140],
        [807,  12.0, 150]
    ];

    /**
     * 目标距离 → 需要的拉拽距离（查表 + 线性内插 + 难度噪音）
     */
    function distanceToPull(straightDist, cfg) {
        var table = DISTANCE_TABLE;
        if (straightDist <= table[0][0]) return table[0][2];
        if (straightDist >= table[table.length - 1][0]) return table[table.length - 1][2];

        for (var i = 1; i < table.length; i++) {
            if (straightDist <= table[i][0]) {
                var t = (straightDist - table[i - 1][0]) / (table[i][0] - table[i - 1][0]);
                var basePull = table[i - 1][2] + t * (table[i][2] - table[i - 1][2]);
                // 加力量噪音
                basePull += (Math.random() - 0.5) * cfg.powerNoise * 2;
                return Math.max(10, Math.min(SLINGSHOT_MAX_PULL, basePull));
            }
        }
        return table[table.length - 1][2];
    }

    // ============ 难度配置 ============
    var DIFFICULTY_PRESETS = {
        EASY: {
            name: '初级', label: 'Easy',
            aimNoise: 20,          // 瞄准偏差（像素）
            powerNoise: 8,         // 力量偏差（拉拽像素）
            strategyRandomness: 0.50,
            description: '适合新手练习',
            thinkingTime: [600, 1400]
        },
        MEDIUM: {
            name: '中级', label: 'Medium',
            aimNoise: 10,
            powerNoise: 4,
            strategyRandomness: 0.20,
            description: '适度挑战',
            thinkingTime: [400, 1000]
        },
        HARD: {
            name: '高级', label: 'Hard',
            aimNoise: 4,
            powerNoise: 2,
            strategyRandomness: 0.03,
            description: '高手对决',
            thinkingTime: [300, 700]
        }
    };

    var difficulty = 'medium';
    var team = 'blue';

    function setDifficulty(level) { difficulty = level; }
    function getDifficulty() { return difficulty; }
    function getDifficultyConfig() {
        return DIFFICULTY_PRESETS[difficulty.toUpperCase()] || DIFFICULTY_PRESETS.MEDIUM;
    }
    function setTeam(t) { team = t; }
    function getTeam() { return team; }

    // ============ 核心入口 ============

    function makeDecision(stones, gameState) {
        var cfg = getDifficultyConfig();
        var anchorX = CONFIG.WIDTH / 2;
        var anchorY = SLINGSHOT_ANCHOR_Y;

        var analysis = analyzeBoard(stones);
        var plan = chooseStrategy(analysis, gameState, cfg);
        var shot = calculateShot(anchorX, anchorY, plan, cfg);

        var delay = cfg.thinkingTime[0] + Math.random() * (cfg.thinkingTime[1] - cfg.thinkingTime[0]);

        return {
            stoneX: shot.x,
            stoneY: shot.y,
            delayMs: delay,
            targetType: plan.type
        };
    }

    // ============ 局面分析 ============

    function analyzeBoard(stones) {
        var hcx = CONFIG.HOUSE_CENTER_X;
        var hcy = CONFIG.HOUSE_CENTER_Y;
        var outerR = CONFIG.HOUSE_RINGS[2];

        var inHouse = [];
        var aiStonesInHouse = [];
        var oppStonesInHouse = [];

        stones.forEach(function(s) {
            var d = Math.sqrt(Math.pow(s.x - hcx, 2) + Math.pow(s.y - hcy, 2));
            if (d <= outerR + CONFIG.STONE_RADIUS) {
                inHouse.push({ stone: s, dist: d });
                if (s.team === team) aiStonesInHouse.push({ stone: s, dist: d });
                else oppStonesInHouse.push({ stone: s, dist: d });
            }
        });

        inHouse.sort(function(a, b) { return a.dist - b.dist; });

        var scoringTeam = null;
        var scoringCount = 0;
        if (inHouse.length > 0) {
            scoringTeam = inHouse[0].stone.team;
            for (var i = 0; i < inHouse.length; i++) {
                if (inHouse[i].stone.team === scoringTeam) scoringCount++;
                else break;
            }
        }

        return {
            houseCenterX: hcx,
            houseCenterY: hcy,
            inHouse: inHouse,
            aiStonesInHouse: aiStonesInHouse,
            oppStonesInHouse: oppStonesInHouse,
            scoringTeam: scoringTeam,
            scoringCount: scoringCount,
            houseEmpty: inHouse.length === 0,
            aiScoring: scoringTeam === team,
            oppScoring: scoringTeam === (team === 'red' ? 'blue' : 'red')
        };
    }

    // ============ 策略选择 ============

    function chooseStrategy(analysis, gameState, cfg) {
        var hcx = analysis.houseCenterX;
        var hcy = analysis.houseCenterY;

        // 随机比例（低难度经常走这里——故意乱丢）
        if (Math.random() < cfg.strategyRandomness) {
            return {
                type: 'draw',
                targetX: hcx + (Math.random() - 0.5) * 100,
                targetY: hcy + (Math.random() - 0.5) * 80,
                powerMode: 'normal'
            };
        }

        // 分发到对应的策略函数
        if (difficulty === 'easy')  return easyStrategy(analysis, hcx, hcy);
        if (difficulty === 'medium') return mediumStrategy(analysis, hcx, hcy);
        return hardStrategy(analysis, hcx, hcy, gameState);
    }

    // ---- 初级 ----
    function easyStrategy(_analysis, hcx, hcy) {
        return { type: 'draw', targetX: hcx + rand(45), targetY: hcy + rand(35), powerMode: 'normal' };
    }

    // ---- 中级 ----
    function mediumStrategy(analysis, hcx, hcy) {
        if (analysis.houseEmpty || analysis.inHouse.length <= 1) {
            return drawToHouse(hcx, hcy, 25);
        }

        if (analysis.oppScoring) {
            if (Math.random() < 0.6) {
                return takeoutAt(analysis.inHouse[0].stone, 15);
            }
            return drawToHouse(hcx, hcy, 30);
        }

        if (analysis.aiScoring) {
            if (Math.random() < 0.5) return guardAt(analysis, hcx, hcy, 20);
            return drawToHouse(hcx, hcy, 20);
        }

        return drawToHouse(hcx, hcy, 25);
    }

    // ---- 高级 ----
    function hardStrategy(analysis, hcx, hcy, _gameState) {
        // 1. 空大本营 → 精准投壶到圆心
        if (analysis.houseEmpty) {
            return drawToHouse(hcx, hcy, 8);
        }

        // 2. 对方得分 → 击打对方最近壶（takeout）
        if (analysis.oppScoring) {
            var target = analysis.inHouse[0].stone;
            // 瞄准对方壶略靠后方，确保推力贯穿
            return takeoutAt(target, 5);
        }

        // 3. 已方得分 → 防守或继续抢分
        if (analysis.aiScoring) {
            // 2分以上或紧贴圆心 → 放守卫
            if (analysis.scoringCount >= 2 || analysis.inHouse[0].dist < CONFIG.HOUSE_RINGS[0]) {
                return guardAt(analysis, hcx, hcy, 8);
            }
            // 否则继续投壶抢位
            return drawToHouse(hcx, hcy, 8);
        }

        // 4. 无人在大本营（但场上有壶）→ 投壶
        return drawToHouse(hcx, hcy, 10);
    }

    // ============ 击球计划构建 ============

    function drawToHouse(hcx, hcy, spread) {
        return {
            type: 'draw',
            targetX: hcx + rand(spread),
            targetY: hcy + rand(spread * 0.5),
            powerMode: 'draw'  // 精确力量
        };
    }

    function takeoutAt(stone, offsetSpread) {
        // 击打：瞄准对方壶略靠后（y 偏小一点点 = 更靠近圆心方向），确保把壶往外推
        var offsetY = -(4 + Math.random() * 6); // 稍过头顶，推向后方
        return {
            type: 'takeout',
            targetX: stone.x + rand(offsetSpread),
            targetY: stone.y + offsetY + rand(offsetSpread * 0.5),
            powerMode: 'takeout'  // 重力量
        };
    }

    function guardAt(analysis, hcx, hcy, spread) {
        // 守卫：投到圆心前方（Y 偏大 = 更靠近投壶方），挡住对手进入路线
        var guardY = hcy + 45 + Math.random() * 20;
        // 中心线对齐
        var guardX = hcx + rand(spread);
        return {
            type: 'guard',
            targetX: guardX,
            targetY: guardY,
            powerMode: 'guard'  // 轻力量
        };
    }

    function rand(amp) {
        return (Math.random() - 0.5) * amp * 2;
    }

    // ============ 物理计算 ============

    /**
     * 根据击球计划计算拉拽位置
     * @param {number} anchorX
     * @param {number} anchorY
     * @param {Object} plan - { type, targetX, targetY, powerMode }
     * @param {Object} cfg  - 难度配置
     */
    function calculateShot(anchorX, anchorY, plan, cfg) {
        // 方向：锚点 → 目标
        var dx = plan.targetX - anchorX;
        var dy = plan.targetY - anchorY;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 1) { dx = 0; dy = -100; dist = 100; }

        var dirX = dx / dist;
        var dirY = dy / dist;

        // 角度约束 ±60°
        var maxTan = Math.tan(60 * Math.PI / 180);
        if (Math.abs(dirX) > maxTan * Math.abs(dirY)) {
            dirX = Math.sign(dirX) * maxTan * Math.abs(dirY);
            var n = Math.sqrt(dirX * dirX + dirY * dirY);
            dirX /= n; dirY /= n;
        }

        // ====== 力量校准 ======
        var pullDist;

        if (plan.powerMode === 'takeout') {
            // 击打：用最大力量的 95%（给 ~11.4 速）
            pullDist = SLINGSHOT_MAX_PULL * 0.95;
        } else if (plan.powerMode === 'guard') {
            // 守卫：精确力量落到 guard 位置
            pullDist = distanceToPull(dist, cfg);
        } else {
            // 投壶：精确力量落到目标
            pullDist = distanceToPull(dist, cfg);
        }

        // ====== 拉拽位置 ======
        var stoneX = anchorX - dirX * pullDist;
        var stoneY = anchorY - dirY * pullDist;

        // 瞄准噪音
        stoneX += rand(cfg.aimNoise);
        stoneY += rand(cfg.aimNoise);

        // 保证在锚点下方
        if (stoneY <= anchorY) {
            stoneY = anchorY + 10 + Math.random() * 20;
        }

        // 边界保护
        stoneX = Math.max(20, Math.min(CONFIG.WIDTH - 20, stoneX));

        return { x: stoneX, y: stoneY };
    }

    // ============ 公开 API ============

    global.CurlingAI = {
        DIFFICULTY: DIFFICULTY_PRESETS,
        setDifficulty: setDifficulty,
        getDifficulty: getDifficulty,
        getDifficultyConfig: getDifficultyConfig,
        setTeam: setTeam,
        getTeam: getTeam,
        makeDecision: makeDecision
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
