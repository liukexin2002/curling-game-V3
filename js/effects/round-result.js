/**
 * 回合结果动画模块
 * 一局结束后展示：大本营聚光灯 → 金色光芒静态展示 → 得分爆出 → 平滑退场
 *
 * 依赖：CurlingConfig.CONFIG, CurlingEffects
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var Effects = global.CurlingEffects;

    // ==================== 动画状态 ====================
    var anim = null;
    var burstSpawned = false;

    // 时间节点（毫秒，相对于动画开始时刻）
    var VIGNETTE_FADE_MS = 400;   // 暗角淡入时长
    var DISPLAY_MS       = 2600;  // 静态金色光芒展示持续 2.6 秒
    var SCORE_START_MS   = 2600;  // 得分爆出开始
    var EXIT_START_MS    = 3400;  // 退场开始
    var TOTAL_MS         = 3900;  // 动画总时长

    // ==================== 缓动函数 ====================
    function easeOutBack(t) {
        var c1 = 1.70158;
        var c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    // ==================== 公开接口 ====================
    function start(scoringTeam, score, scoringStones) {
        anim = {
            active: true,
            startTime: Date.now(),
            scoringTeam: scoringTeam,
            score: score,
            scoringStones: scoringStones
        };
        burstSpawned = false;
    }

    function isActive() {
        return anim && anim.active;
    }

    /**
     * 每帧更新，返回 true 表示动画已结束
     */
    function update() {
        if (!anim || !anim.active) return true;
        var elapsed = Date.now() - anim.startTime;

        // 得分爆出时触发金色粒子
        if (elapsed >= SCORE_START_MS && !burstSpawned) {
            burstSpawned = true;
            Effects.spawnScoreBurst(CONFIG.HOUSE_CENTER_X, CONFIG.HOUSE_CENTER_Y);
        }

        if (elapsed > TOTAL_MS) {
            anim.active = false;
            return true;
        }
        return false;
    }

    function isScoringStone(stone) {
        if (!anim || !anim.active || !anim.scoringStones) return false;
        for (var i = 0; i < anim.scoringStones.length; i++) {
            if (anim.scoringStones[i] === stone) return true;
        }
        return false;
    }

    // ==================== 绘制入口 ====================
    function draw(ctx) {
        if (!anim || !anim.active) return;
        var elapsed = Date.now() - anim.startTime;

        var vignetteAlpha = getVignetteAlpha(elapsed);
        if (vignetteAlpha > 0.001) {
            drawVignette(ctx, vignetteAlpha);
        }

        drawHouseGlow(ctx, elapsed);
        drawStoneGlow(ctx, elapsed);

        if (elapsed >= SCORE_START_MS) {
            drawScoreText(ctx, elapsed);
        }
    }

    // ==================== 暗角遮罩 ====================
    function getVignetteAlpha(elapsed) {
        var fadeIn = Math.min(elapsed / VIGNETTE_FADE_MS, 1);
        if (elapsed >= EXIT_START_MS) {
            var exitProgress = (elapsed - EXIT_START_MS) / (TOTAL_MS - EXIT_START_MS);
            fadeIn = 1 - Math.min(exitProgress, 1);
        }
        return Math.max(0, fadeIn * 0.55);
    }

    function drawVignette(ctx, alpha) {
        var cx = CONFIG.HOUSE_CENTER_X;
        var cy = CONFIG.HOUSE_CENTER_Y;

        // 亮区保留到 80px，让整个大本营清晰可见
        var innerR = 80;
        var outerR = Math.max(CONFIG.WIDTH, CONFIG.HEIGHT);

        var grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.35, 'rgba(0,0,0,' + (alpha * 0.3) + ')');
        grad.addColorStop(1, 'rgba(0,0,0,' + alpha + ')');

        ctx.save();
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
        ctx.restore();
    }

    // ==================== 大本营静态金色光环 ====================
    function drawHouseGlow(ctx, elapsed) {
        if (elapsed > EXIT_START_MS) return;

        var cx = CONFIG.HOUSE_CENTER_X;
        var cy = CONFIG.HOUSE_CENTER_Y;
        var outerRing = CONFIG.HOUSE_RINGS[2]; // 72px

        ctx.save();
        ctx.shadowColor = 'rgba(255,215,0,0.25)';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = 'rgba(255,215,0,0.18)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, outerRing, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
    }

    // ==================== 得分冰壶静态金色高亮 ====================
    function drawStoneGlow(ctx, elapsed) {
        if (!anim.scoringStones || anim.scoringStones.length === 0) return;
        if (elapsed > EXIT_START_MS) return;

        ctx.save();
        ctx.shadowColor = 'rgba(255,215,0,0.55)';
        ctx.shadowBlur = 8;

        for (var i = 0; i < anim.scoringStones.length; i++) {
            var s = anim.scoringStones[i];

            // 金色外环
            ctx.strokeStyle = 'rgba(255,215,0,0.65)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.radius + 3, 0, Math.PI * 2);
            ctx.stroke();

            // 内侧金色渐变填充
            ctx.fillStyle = 'rgba(255,215,0,0.08)';
            ctx.fill();
        }

        ctx.shadowBlur = 0;
        ctx.restore();
    }

    // ==================== 得分大字 ====================
    function drawScoreText(ctx, elapsed) {
        var cx = CONFIG.WIDTH / 2;
        var cy = CONFIG.HEIGHT / 2;
        var teamColor = anim.scoringTeam === 'red' ? '#E53E3E' : '#3182CE';

        var textElapsed = elapsed - SCORE_START_MS;
        var bounceMs = 450;
        var scale, yOffset, alpha;

        if (textElapsed < bounceMs) {
            var t = Math.min(textElapsed / bounceMs, 1);
            var eased = easeOutBack(t);
            scale = 0.3 + eased * 0.7;
            yOffset = -40 * (1 - t);
            alpha = Math.min(t * 3, 1);
        } else {
            scale = 1;
            yOffset = 0;
            alpha = 1;
        }

        // 退场淡出
        if (elapsed >= EXIT_START_MS) {
            var exitProgress = (elapsed - EXIT_START_MS) / (TOTAL_MS - EXIT_START_MS);
            alpha *= (1 - exitProgress);
            scale = 1 - exitProgress * 0.3;
        }

        if (alpha <= 0.01) return;

        ctx.save();
        ctx.globalAlpha = alpha;

        var textY = cy + yOffset - 5;
        ctx.font = 'bold 56px "HarmonyOS Sans SC", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.translate(cx, textY);
        ctx.scale(scale, scale);

        // 外发光阴影
        ctx.shadowColor = teamColor;
        ctx.shadowBlur = 14;

        // 白色描边
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.strokeText('+' + anim.score, 0, 0);

        // 填充
        ctx.fillStyle = teamColor;
        ctx.fillText('+' + anim.score, 0, 0);

        ctx.shadowBlur = 0;
        ctx.restore();

        // "分" 小字（延迟 200ms）
        if (textElapsed > 200 && alpha > 0.3) {
            ctx.save();
            ctx.globalAlpha = alpha * 0.85;
            ctx.font = 'bold 20px "HarmonyOS Sans SC", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.fillText('分', cx, cy + 35);
            ctx.restore();
        }
    }

    // ==================== 导出 ====================
    global.CurlingRoundResult = {
        start: start,
        update: update,
        draw: draw,
        isActive: isActive,
        isScoringStone: isScoringStone
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
