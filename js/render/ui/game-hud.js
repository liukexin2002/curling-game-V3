/**
 * UI 游戏内 HUD 模块
 * 职责：渲染游戏进行时的抬头显示信息（回合、比分、剩余冰壶、等待对手提示、退出按钮）。
 * 依赖：CurlingConfig.CONFIG, CurlingStoneRender (通过全局引用)
 * 导出：CurlingUIHUD { drawGameHUD, drawRow, drawRemainingStones, drawExitButton, drawWaitingOpponent }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var roundRect = global.CurlingUIBase.roundRect;

    /**
     * 绘制单行队伍信息：圆点 + 队名 + 分数
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} x - 左侧起始 X
     * @param {number} y - 垂直中心 Y
     * @param {string} name - 队伍名称
     * @param {string} score - 分数（已补零字符串）
     * @param {string} color - 颜色值
     */
    function drawRow(ctx, x, y, name, score, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#2c3e50';
        ctx.font = '17px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'left';
        var nameX = x + 10;
        ctx.fillText(name, nameX, y);
        var nameW = ctx.measureText(name).width;

        ctx.fillStyle = color;
        ctx.font = 'bold 17px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(score, nameX + nameW + 12, y);
    }

    /**
     * 绘制底部剩余冰壶展示（左侧蓝队、右侧红队）
     */
    function drawRemainingStones(ctx, gs) {
        var StoneRender = global.CurlingStoneRender;
        var r = CONFIG.STONE_RADIUS;
        var max = CONFIG.STONES_PER_TEAM;
        var gap = r * 2 + 6;
        var y = CONFIG.HEIGHT - 35;

        // Blue team（左侧 → 向右排）
        var blueStartX = 24;
        var blueCount = gs.remaining.blue;
        for (var i = 0; i < max; i++) {
            _drawMiniStone(ctx, StoneRender, blueStartX + i * gap, y, r, 'blue', i >= blueCount);
        }

        // Red team（右侧 → 向左排）
        var redStartX = CONFIG.WIDTH - 24;
        var redCount = gs.remaining.red;
        for (var j = 0; j < max; j++) {
            _drawMiniStone(ctx, StoneRender, redStartX - j * gap, y, r, 'red', j >= redCount);
        }
    }

    /**
     * 创建一个轻量 mock Stone 对象供 StoneRender.drawStone 复用
     */
    function _drawMiniStone(ctx, StoneRender, x, y, r, team, removed) {
        StoneRender.drawStone(ctx, {
            x: x, y: y,
            radius: r,
            team: team,
            angle: 0,
            removed: removed
        }, false);
    }

    /**
     * 绘制退出按钮（右上角，游戏进行中）
     */
    function drawExitButton(ctx, w) {
        var x = w - 52, y = CONFIG.TOP_OFFSET + 24;
        var bw = 40, bh = 40;

        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        roundRect(ctx, x, y, bw, bh, 13);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#5badf5';
        ctx.font = '22px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔙', x + bw / 2, y + bh / 2);
    }

    /**
     * 绘制"等待对手操作"提示
     */
    function drawWaitingOpponent(ctx, w) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2, gy = h / 2 - 20;

        ctx.fillStyle = 'rgba(10, 20, 40, 0.55)';
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        var pulse = 0.5 + Math.sin(Date.now() * 0.003) * 0.5;
        ctx.globalAlpha = 0.6 + pulse * 0.4;

        ctx.fillStyle = '#5badf5';
        ctx.font = '36px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('⏳', gx, gy - 30);

        ctx.globalAlpha = 1;

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('等待对手操作...', gx, gy + 20);

        ctx.fillStyle = 'rgba(180,210,240,0.7)';
        ctx.font = '13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('对手正在思考策略', gx, gy + 48);
    }

    global.CurlingUIHUD = {
        drawRow: drawRow,
        drawRemainingStones: drawRemainingStones,
        drawExitButton: drawExitButton,
        drawWaitingOpponent: drawWaitingOpponent
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
