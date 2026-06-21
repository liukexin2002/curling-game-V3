/**
 * 粒子特效系统模块
 * 提供碰撞粒子、浮动文字、发射粒子三种视觉效果。
 * 依赖：CurlingConfig.CONFIG
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;

    /** @type {Array<{x, y, vx, vy, life, color, size}>} 碰撞粒子数组 */
    var particles = [];

    /** @type {Array<{x, y, text, color, life, vy}>} 浮动文字数组 */
    var floatingTexts = [];

    /** @type {Array<{x, y, vx, vy, life, color, size}>} 发射粒子数组 */
    var launchParticles = [];

    /** @type {Array<{x, y, vx, vy, life, color, size, rotation, rotSpeed}>} 胜利庆祝粒子（烟花+彩纸） */
    var victoryParticles = [];
    var victoryFireworkTimer = 0;
    var VICTORY_PARTICLE_CAP = 150; // 上限，防止粒子爆炸导致卡顿

    /**
     * 创建碰撞粒子特效
     * @param {number} x - 粒子生成中心 X
     * @param {number} y - 粒子生成中心 Y
     * @param {string} team - 队伍标识，决定粒子颜色
     */
    function createCollisionParticles(x, y, team) {
        var color = team === 'red' ? '#e74c3c' : '#3498db';
        for (var i = 0; i < 8; i++) {
            particles.push({
                x: x, y: y,
                vx: (Math.random() - 0.5) * 6,
                vy: (Math.random() - 0.5) * 6,
                life: 1.0,
                color: color,
                size: 2 + Math.random() * 3
            });
        }
    }

    /**
     * 创建浮动文字特效
     * @param {number} x - 文字起始 X
     * @param {number} y - 文字起始 Y
     * @param {string} text - 显示的文字
     * @param {string} color - 文字颜色
     */
    function createFloatingText(x, y, text, color) {
        floatingTexts.push({ x: x, y: y, text: text, color: color, life: 1.0, vy: -1.5 });
    }

    /**
     * 创建弹弓发射粒子特效
     * @param {number} stoneX - 冰壶 X
     * @param {number} stoneY - 冰壶 Y
     * @param {number} dirX - 发射方向 X（归一化）
     * @param {number} dirY - 发射方向 Y（归一化）
     * @param {number} power - 发射力度
     * @param {string} team - 队伍标识
     */
    function spawnLaunchParticles(stoneX, stoneY, dirX, dirY, power, team) {
        var count = 10 + Math.floor(power * 1.5);
        var teamColor = team === 'red' ? '#e74c3c' : '#3498db';
        var burstColor = '#fff';

        for (var i = 0; i < count; i++) {
            var angle = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 1.2;
            var speed = 2 + Math.random() * power * 0.5;
            launchParticles.push({
                x: stoneX,
                y: stoneY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.6 + Math.random() * 0.4,
                color: Math.random() < 0.3 ? burstColor : teamColor,
                size: 1.5 + Math.random() * 3
            });
        }
    }

    /** 更新所有特效（每帧调用） */
    function updateEffects() {
        particles = particles.filter(function(p) {
            p.x += p.vx;
            p.y += p.vy;
            p.life -= 0.03;
            return p.life > 0;
        });

        floatingTexts = floatingTexts.filter(function(t) {
            t.y += t.vy;
            t.life -= 0.015;
            return t.life > 0;
        });
    }

    /** 更新发射粒子 */
    function updateLaunchParticles() {
        launchParticles = launchParticles.filter(function(p) {
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.96;
            p.vy *= 0.96;
            p.life -= 0.025;
            return p.life > 0;
        });
    }

    /** 绘制所有特效 */
    function drawEffects(ctx) {
        particles.forEach(function(p) {
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;

        floatingTexts.forEach(function(t) {
            ctx.globalAlpha = t.life;
            ctx.fillStyle = t.color;
            ctx.font = 'bold 18px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(t.text, t.x, t.y);
        });
        ctx.globalAlpha = 1;
    }

    /** 绘制发射粒子 */
    function drawLaunchParticles(ctx) {
        launchParticles.forEach(function(p) {
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
    }

    /**
     * 创建得分爆散粒子
     * @param {number} x - 爆散中心 X
     * @param {number} y - 爆散中心 Y
     */
    function spawnScoreBurst(x, y) {
        var colors = ['#FFD700', '#FFA500', '#FFEC8B', '#FFF8DC', '#FFE4B5'];
        var count = 22;
        for (var i = 0; i < count; i++) {
            var angle = Math.random() * Math.PI * 2;
            var speed = 1 + Math.random() * 5;
            particles.push({
                x: x, y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1.0,
                color: colors[Math.floor(Math.random() * colors.length)],
                size: 2 + Math.random() * 4
            });
        }
    }

    /**
     * 创建废球移除粒子（未越过 Hog Line 的冰壶被移除时调用）
     * @param {number} x - 冰壶 X 坐标
     * @param {number} y - 冰壶 Y 坐标
     */
    function spawnDeadStoneParticles(x, y) {
        var grayColor = '#8899a6';
        var redColor = '#c0392b';
        for (var i = 0; i < 12; i++) {
            particles.push({
                x: x, y: y,
                vx: (Math.random() - 0.5) * 4,
                vy: (Math.random() - 0.5) * 4 - 1,
                life: 0.8 + Math.random() * 0.4,
                color: Math.random() < 0.4 ? redColor : grayColor,
                size: 2 + Math.random() * 3
            });
        }
    }

    /**
     * 生成胜利烟花爆散（单次爆发）
     * @param {number} x - 爆散中心 X
     * @param {number} y - 爆散中心 Y
     */
    function spawnVictoryFirework(x, y) {
        var colors = ['#FFD700', '#FF6347', '#00CED1', '#FF69B4', '#7B68EE',
                      '#32CD32', '#FF4500', '#1E90FF', '#FF1493', '#00FF7F',
                      '#FFA500', '#EE82EE', '#87CEEB', '#FFB6C1'];
        var count = 35 + Math.floor(Math.random() * 15);
        for (var i = 0; i < count; i++) {
            var angle = Math.random() * Math.PI * 2;
            var speed = 1 + Math.random() * 6;
            victoryParticles.push({
                x: x, y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1.0,
                color: colors[Math.floor(Math.random() * colors.length)],
                size: 2 + Math.random() * 3,
                rotation: Math.random() * Math.PI * 2,
                rotSpeed: (Math.random() - 0.5) * 0.2
            });
        }
    }

    /**
     * 生成胜利彩纸（从天而降）
     */
    function spawnVictoryConfetti() {
        var colors = ['#FFD700', '#FF6347', '#00CED1', '#FF69B4', '#7B68EE',
                      '#32CD32', '#FF4500', '#1E90FF', '#FF1493', '#FFA500'];
        var x = 20 + Math.random() * (CONFIG.WIDTH - 40);
        victoryParticles.push({
            x: x, y: -10 - Math.random() * 80,
            vx: (Math.random() - 0.5) * 1.5,
            vy: 0.5 + Math.random() * 1.5,
            life: 1.0,
            color: colors[Math.floor(Math.random() * colors.length)],
            size: 3 + Math.random() * 5,
            rotation: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.15
        });
    }

    /**
     * 自动调度烟花和彩纸（每帧调用，用于胜利庆祝）
     * @param {boolean} includeFireworks - 是否包含烟花（前2秒）
     * @param {boolean} includeConfetti - 是否包含彩纸
     */
    function updateVictoryCelebration(includeFireworks, includeConfetti) {
        // 烟花自动调度
        if (includeFireworks && victoryParticles.length < VICTORY_PARTICLE_CAP) {
            victoryFireworkTimer++;
            if (victoryFireworkTimer > 25) { // 约每0.4秒一发
                victoryFireworkTimer = 0;
                var fx = 60 + Math.random() * (CONFIG.WIDTH - 120);
                var fy = 80 + Math.random() * 200;
                spawnVictoryFirework(fx, fy);
            }
        }

        // 彩纸自动生成（受数量上限约束）
        if (includeConfetti && victoryParticles.length < VICTORY_PARTICLE_CAP) {
            if (Math.random() < 0.5) {
                spawnVictoryConfetti();
            }
        }

        // 更新所有胜利粒子
        victoryParticles = victoryParticles.filter(function(p) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.03; // 重力
            p.vx *= 0.995;
            p.rotation += p.rotSpeed;
            p.life -= 0.008;
            return p.life > 0 && p.y < CONFIG.HEIGHT + 60;
        });
    }

    /** 绘制胜利庆祝粒子 */
    function drawVictoryCelebration(ctx) {
        victoryParticles.forEach(function(p) {
            ctx.save();
            ctx.globalAlpha = p.life > 0.3 ? 1 : p.life / 0.3;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);
            ctx.fillStyle = p.color;

            // 彩纸效果：扁矩形带圆角，烟花粒子：圆形
            if (p.size >= 4 && Math.abs(p.rotSpeed) > 0.05) {
                ctx.fillRect(-p.size * 0.6, -p.size * 0.3, p.size * 1.2, p.size * 0.6);
            } else {
                ctx.beginPath();
                ctx.arc(0, 0, p.size * 0.8, 0, Math.PI * 2);
                ctx.fill();
            }

            // 光晕效果
            ctx.globalAlpha = p.life * 0.25;
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 1.8, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        });
    }

    /** 清空所有粒子（游戏重置时调用） */
    function clearAll() {
        particles = [];
        floatingTexts = [];
        launchParticles = [];
        victoryParticles = [];
        victoryFireworkTimer = 0;
    }

    global.CurlingEffects = {
        createCollisionParticles: createCollisionParticles,
        createFloatingText: createFloatingText,
        spawnLaunchParticles: spawnLaunchParticles,
        spawnScoreBurst: spawnScoreBurst,
        spawnDeadStoneParticles: spawnDeadStoneParticles,
        spawnVictoryFirework: spawnVictoryFirework,
        spawnVictoryConfetti: spawnVictoryConfetti,
        updateVictoryCelebration: updateVictoryCelebration,
        drawVictoryCelebration: drawVictoryCelebration,
        updateEffects: updateEffects,
        updateLaunchParticles: updateLaunchParticles,
        drawEffects: drawEffects,
        drawLaunchParticles: drawLaunchParticles,
        clearAll: clearAll
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
