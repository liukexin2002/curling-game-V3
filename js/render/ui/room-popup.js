/**
 * UI 房间输入弹窗模块
 * 职责：渲染"加入房间"数字键盘输入弹窗。
 * 依赖：CurlingConfig.CONFIG, CurlingUIBase (roundRect)
 * 导出：CurlingUIRoomInput { drawRoomInputPopup }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var roundRect = global.CurlingUIBase.roundRect;

    /**
     * 绘制房间号输入弹窗
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} gs - 游戏状态对象 gameState
     * @param {number} w - 画布宽度
     */
    function drawRoomInputPopup(ctx, gs, w) {
        var h = CONFIG.HEIGHT;
        var popW = 280, popH = 360;
        var popX = (w - popW) / 2, popY = (h - popH) / 2 - 30;

        ctx.fillStyle = 'rgba(10, 18, 30, 0.72)';
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 4;
        roundRect(ctx, popX, popY, popW, popH, 14);
        ctx.fillStyle = '#f8f9fc';
        ctx.fill();
        ctx.restore();

        var titleGrad = ctx.createLinearGradient(popX, popY, popX, popY + 46);
        titleGrad.addColorStop(0, '#27ae60');
        titleGrad.addColorStop(1, '#58d68d');
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(popX + 14, popY);
        ctx.lineTo(popX + popW - 14, popY);
        ctx.arcTo(popX + popW, popY, popX + popW, popY + 14, 14);
        ctx.lineTo(popX + popW, popY + 46);
        ctx.lineTo(popX, popY + 46);
        ctx.lineTo(popX, popY + 14);
        ctx.arcTo(popX, popY, popX + 14, popY, 14);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = titleGrad;
        ctx.fillRect(popX, popY, popW, 46);
        ctx.restore();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 17px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('🚪 加入房间', popX + popW / 2, popY + 23);

        ctx.fillStyle = '#2c3e50';
        ctx.font = '13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('输入好友分享的6位房间号', popX + popW / 2, popY + 70);

        var inputW = 180, inputH = 44;
        var inputX = popX + (popW - inputW) / 2, inputY = popY + 90;
        ctx.strokeStyle = '#b0bec5';
        ctx.lineWidth = 1.5;
        roundRect(ctx, inputX, inputY, inputW, inputH, 8);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.stroke();

        var codeText = (gs.roomInput || '') + '|';
        ctx.fillStyle = '#2c3e50';
        ctx.font = 'bold 26px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(codeText, inputX + inputW / 2, inputY + inputH / 2);

        var btnW = 60, btnH = 44, gap = 8;
        var gridLeft = popX + (popW - (btnW * 3 + gap * 2)) / 2;
        var gridTop = popY + 148;

        var digits = [['1','2','3'],['4','5','6'],['7','8','9']];
        for (var r = 0; r < 3; r++) {
            for (var c = 0; c < 3; c++) {
                var bx = gridLeft + c * (btnW + gap);
                var by = gridTop + r * (btnH + gap);
                roundRect(ctx, bx, by, btnW, btnH, 8);
                ctx.fillStyle = '#fff';
                ctx.fill();
                ctx.strokeStyle = '#d0d7de';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = '#2c3e50';
                ctx.font = 'bold 20px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
                ctx.fillText(digits[r][c], bx + btnW / 2, by + btnH / 2);
            }
        }

        var row4Y = gridTop + 3 * (btnH + gap);
        var btns4 = [
            { x: gridLeft, label: '←', color: '#e74c3c' },
            { x: gridLeft + btnW + gap, label: '0', color: '#2c3e50' },
            { x: gridLeft + (btnW + gap) * 2, label: '✓', color: '#27ae60' }
        ];
        btns4.forEach(function(b) {
            roundRect(ctx, b.x, row4Y, btnW, btnH, 8);
            ctx.fillStyle = b.color === '#2c3e50' ? '#fff' : b.color;
            ctx.fill();
            if (b.color === '#2c3e50') {
                ctx.strokeStyle = '#d0d7de';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
            ctx.fillStyle = b.color === '#2c3e50' ? '#2c3e50' : '#fff';
            ctx.font = 'bold 18px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(b.label, b.x + btnW / 2, row4Y + btnH / 2);
        });

        var bigBtnW = 160, bigBtnH = 42;
        var bigBtnX = popX + (popW - bigBtnW) / 2, bigBtnY = popY + popH - 52;
        var bigGrad = ctx.createLinearGradient(bigBtnX, bigBtnY, bigBtnX, bigBtnY + bigBtnH);
        bigGrad.addColorStop(0, '#27ae60');
        bigGrad.addColorStop(1, '#2ecc71');
        ctx.fillStyle = bigGrad;
        roundRect(ctx, bigBtnX, bigBtnY, bigBtnW, bigBtnH, 10);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('加入房间 🚪', bigBtnX + bigBtnW / 2, bigBtnY + bigBtnH / 2);

        var closeX = popX + popW - 26, closeY = popY + 10, closeS = 24;
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.beginPath();
        ctx.arc(closeX + closeS / 2, closeY + closeS / 2, closeS / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#95a5a6';
        ctx.font = 'bold 13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('✕', closeX + closeS / 2, closeY + closeS / 2);
    }

    global.CurlingUIRoomInput = {
        drawRoomInputPopup: drawRoomInputPopup
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
