/**
 * UI 答题弹窗模块
 * 职责：渲染算术答题弹窗（数字键盘 + 输入显示 + 错误反馈）及触摸命中检测。
 * 依赖：CurlingConfig.CONFIG, CurlingUIBase (roundRect)
 * 导出：CurlingUIQuiz { drawQuizPopup, hitTestQuizButton }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var roundRect = global.CurlingUIBase.roundRect;

    /** 答题弹窗按钮布局（延迟计算一次后缓存） */
    var QUIZ_BUTTONS = [];
    var QUIZ_LAYOUT = null;

    function _calcQuizLayout(w, h) {
        if (QUIZ_LAYOUT) return QUIZ_LAYOUT;
        var popW = 286;
        var popH = 400;
        var popX = (w - popW) / 2;
        var popY = (h - popH) / 2 - 25;
        var btnW = 60;
        var btnH = 42;
        var gap = 9;
        var gridLeft = popX + (popW - (btnW * 3 + gap * 2)) / 2;
        var gridTop = popY + 132;
        var btns = [];

        var digits = [['7','8','9'],['4','5','6'],['1','2','3']];
        for (var r = 0; r < 3; r++) {
            for (var c = 0; c < 3; c++) {
                btns.push({
                    x: gridLeft + c * (btnW + gap),
                    y: gridTop + r * (btnH + gap),
                    w: btnW, h: btnH,
                    type: 'digit', value: digits[r][c],
                    label: digits[r][c]
                });
            }
        }

        var row4Y = gridTop + 3 * (btnH + gap);
        btns.push({ x: gridLeft, y: row4Y, w: btnW, h: btnH, type: 'negate', label: '±' });
        btns.push({ x: gridLeft + btnW + gap, y: row4Y, w: btnW, h: btnH, type: 'digit', value: '0', label: '0' });
        btns.push({ x: gridLeft + (btnW + gap) * 2, y: row4Y, w: btnW, h: btnH, type: 'backspace', label: '←' });

        var subW = 160;
        var subH = 44;
        var subX = popX + (popW - subW) / 2;
        var subY = popY + popH - 56;
        btns.push({ x: subX, y: subY, w: subW, h: subH, type: 'submit', label: '确认提交 ✓' });

        btns.push({ x: popX + popW - 28, y: popY + 10, w: 28, h: 28, type: 'cancel', label: '✕' });

        QUIZ_BUTTONS = btns;
        QUIZ_LAYOUT = { popX: popX, popY: popY, popW: popW, popH: popH, btns: btns };
        return QUIZ_LAYOUT;
    }

    /**
     * 绘制答题弹窗
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} gs - 游戏状态对象 gameState
     * @param {number} w - 画布宽度
     */
    function drawQuizPopup(ctx, gs, w) {
        var layout = _calcQuizLayout(w, CONFIG.HEIGHT);
        var px = layout.popX, py = layout.popY, pw = layout.popW, ph = layout.popH;

        ctx.fillStyle = 'rgba(10, 18, 30, 0.72)';
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 4;
        roundRect(ctx, px, py, pw, ph, 14);
        ctx.fillStyle = '#f8f9fc';
        ctx.fill();
        ctx.restore();

        var titleGrad = ctx.createLinearGradient(px, py, px, py + 46);
        titleGrad.addColorStop(0, '#3b6fb6');
        titleGrad.addColorStop(1, '#5c94d4');
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(px + 14, py);
        ctx.lineTo(px + pw - 14, py);
        ctx.arcTo(px + pw, py, px + pw, py + 14, 14);
        ctx.lineTo(px + pw, py + 46);
        ctx.lineTo(px, py + 46);
        ctx.lineTo(px, py + 14);
        ctx.arcTo(px, py, px + 14, py, 14);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = titleGrad;
        ctx.fillRect(px, py, pw, 46);
        ctx.restore();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 18px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('🧊 算术答题', px + pw / 2, py + 23);

        ctx.fillStyle = '#2c3e50';
        ctx.font = 'bold 22px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(gs.quizQuestion, px + pw / 2, py + 75);

        var inputBoxW = 150;
        var inputBoxH = 43;
        var inputBoxX = px + (pw - inputBoxW) / 2;
        var inputBoxY = py + 86;

        ctx.strokeStyle = gs.quizFeedback === 'wrong' ? '#e74c3c' : '#b0bec5';
        ctx.lineWidth = gs.quizFeedback === 'wrong' ? 2.5 : 1.5;
        roundRect(ctx, inputBoxX, inputBoxY, inputBoxW, inputBoxH, 8);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.stroke();

        var displayText = gs.quizInput || '';
        ctx.fillStyle = '#2c3e50';
        ctx.font = 'bold 20px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        if (displayText) {
            ctx.fillText(displayText, inputBoxX + inputBoxW / 2, inputBoxY + inputBoxH / 2);
        } else {
            ctx.fillStyle = '#bdc3c7';
            ctx.font = '14px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText('输入答案', inputBoxX + inputBoxW / 2, inputBoxY + inputBoxH / 2);
        }

        if (gs.quizFeedback === 'wrong') {
            var fbElapsed = Date.now() - (gs.quizFeedbackTime || 0);
            if (fbElapsed < 1500) {
                var fbAlpha = fbElapsed < 200 ? 1 : Math.max(0, 1 - (fbElapsed - 200) / 1300);
                ctx.globalAlpha = fbAlpha;
                ctx.fillStyle = '#e74c3c';
                ctx.font = 'bold 15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
                ctx.fillText('✗ 答错了，再算一次！', px + pw / 2, py + ph + 22);
                ctx.globalAlpha = 1;
            }
        }

        layout.btns.forEach(function(btn) {
            var isSpecial = btn.type === 'submit' || btn.type === 'negate' || btn.type === 'backspace' || btn.type === 'cancel';
            var isDigit = btn.type === 'digit';
            var isClose = btn.type === 'cancel';

            if (isClose) {
                ctx.fillStyle = 'rgba(0,0,0,0.06)';
                ctx.beginPath();
                ctx.arc(btn.x + btn.w / 2, btn.y + btn.h / 2, btn.w / 2, 0, Math.PI * 2);
                ctx.fill();
            } else {
                roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
                if (isSpecial && btn.type !== 'cancel') {
                    var bgrad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
                    bgrad.addColorStop(0, '#6c8ebf');
                    bgrad.addColorStop(1, '#4a7ab5');
                    ctx.fillStyle = bgrad;
                } else if (isDigit) {
                    ctx.fillStyle = '#fff';
                }
                ctx.fill();
                ctx.strokeStyle = isDigit ? '#d0d7de' : 'transparent';
                ctx.lineWidth = 1;
                ctx.stroke();
            }

            if (isClose) {
                ctx.fillStyle = '#95a5a6';
                ctx.font = 'bold 14px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            } else if (isDigit) {
                ctx.fillStyle = '#2c3e50';
                ctx.font = 'bold 20px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
            } else {
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            }
            ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
        });
    }

    /**
     * 检测触摸是否命中答题弹窗按钮
     * @param {number} tx - 触摸 X 坐标
     * @param {number} ty - 触摸 Y 坐标
     * @returns {object|null} { type: string, value: string } 或 null（未命中按钮但命中弹窗内区域），
     *                       点击弹窗外部返回 { type: 'cancel', value: '' }
     */
    function hitTestQuizButton(tx, ty) {
        if (!QUIZ_LAYOUT) return null;
        for (var i = 0; i < QUIZ_BUTTONS.length; i++) {
            var btn = QUIZ_BUTTONS[i];
            if (tx >= btn.x && tx <= btn.x + btn.w &&
                ty >= btn.y && ty <= btn.y + btn.h) {
                if (btn.type === 'cancel') return { type: 'cancel', value: '' };
                return { type: btn.type, value: btn.value || '' };
            }
        }
        if (tx < QUIZ_LAYOUT.popX || tx > QUIZ_LAYOUT.popX + QUIZ_LAYOUT.popW ||
            ty < QUIZ_LAYOUT.popY || ty > QUIZ_LAYOUT.popY + QUIZ_LAYOUT.popH) {
            return { type: 'cancel', value: '' };
        }
        return null;
    }

    global.CurlingUIQuiz = {
        drawQuizPopup: drawQuizPopup,
        hitTestQuizButton: hitTestQuizButton
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
