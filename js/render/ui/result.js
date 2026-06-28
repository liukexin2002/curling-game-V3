/**
 * UI 结果画面模块
 * 职责：渲染胜利庆祝画面和 Game Over 最终画面。
 * 依赖：CurlingConfig.CONFIG, CurlingUIBase (easeOutBack)
 * 导出：CurlingUIResult { drawVictoryCelebration, drawGameOver }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var easeOutBack = global.CurlingUIBase.easeOutBack;

    /**
     * 胜利庆祝阶段 UI：大号冠军文字 + 比分 + 中英文欢呼
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} gs - 游戏状态对象 gameState
     * @param {number} w - 画布宽度
     * @param {number} victoryStartTime - 胜利开始的时间戳
     */
    function drawVictoryCelebration(ctx, gs, w, victoryStartTime) {
        var winner = gs.scores.red > gs.scores.blue ? 'Red'
                   : gs.scores.blue > gs.scores.red ? 'Blue' : 'Draw';
        var winnerColor = winner === 'Red' ? '#c0392b'
                        : winner === 'Blue' ? '#1f6da8' : '#d4a843';
        var gx = w / 2;

        ctx.fillStyle = 'rgba(20, 30, 48, 0.75)';
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);

        var glowGrad = ctx.createRadialGradient(gx, 200, 20, gx, 200, 180);
        glowGrad.addColorStop(0, winnerColor);
        glowGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        var elapsed = victoryStartTime ? Date.now() - victoryStartTime : 2000;
        var t = Math.min(1, Math.max(0, (elapsed - 200) / 1000));
        var scale = easeOutBack(t);
        var alpha = Math.min(1, (elapsed - 200) / 600);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = winnerColor;
        ctx.font = 'bold 20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('CHAMPION', gx, 135);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(gx, 200);
        ctx.scale(scale, scale);
        ctx.fillStyle = winnerColor;
        ctx.font = 'bold 44px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.shadowColor = winnerColor;
        ctx.shadowBlur = 20;
        ctx.fillText(winner + ' TEAM', 0, 0);
        ctx.shadowBlur = 0;
        ctx.restore();

        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#FFD700';
        ctx.font = 'bold 26px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('🏆  胜  利  🏆', gx, 260);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 22px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Red ' + gs.scores.red + '   :   ' + gs.scores.blue + ' Blue', gx, 310);

        ctx.globalAlpha = 1;
    }

    /**
     * Game Over 最终画面：显示胜者和重新开始提示
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} gs - 游戏状态对象 gameState
     * @param {number} w - 画布宽度
     * @param {object} teamColors - { red: string, blue: string }
     */
    function drawGameOver(ctx, gs, w, teamColors) {
        ctx.fillStyle = 'rgba(28, 40, 56, 0.88)';
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);
        var gx = w / 2;

        var winner = gs.scores.red > gs.scores.blue ? 'Red'
                   : gs.scores.blue > gs.scores.red ? 'Blue' : 'Draw';
        var winnerColor = winner === 'Red' ? teamColors.red
                        : winner === 'Blue' ? teamColors.blue : '#d4a843';

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 36px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Game Over', gx, 225);

        ctx.fillStyle = winnerColor;
        ctx.font = 'bold 28px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.shadowColor = winnerColor;
        ctx.shadowBlur = 12;
        ctx.fillText(winner === 'Draw' ? 'Draw!' : winner + ' Wins!', gx, 285);
        ctx.shadowBlur = 0;

        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Red ' + gs.scores.red + '  :  ' + gs.scores.blue + ' Blue', gx, 335);

        var blinkAlpha = 0.5 + Math.sin(Date.now() * 0.004) * 0.5;
        ctx.globalAlpha = blinkAlpha;
        ctx.fillStyle = '#4da6ff';
        ctx.font = '15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Tap to restart', gx, 385);
        ctx.globalAlpha = 1;
    }

    global.CurlingUIResult = {
        drawVictoryCelebration: drawVictoryCelebration,
        drawGameOver: drawGameOver
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
