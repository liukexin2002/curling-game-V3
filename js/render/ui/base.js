/**
 * UI 基础工具模块
 * 职责：提供 UI 渲染所需的通用工具函数（圆角矩形、缓动、补零等）。
 * 依赖：无
 * 导出：CurlingUIBase { roundRect, easeOutBack, pad }
 */
(function(global) {
    'use strict';

    /**
     * 绘制圆角矩形路径（不自动 beginPath/closePath，调用者需自行管理）
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} x - 左上角 X
     * @param {number} y - 左上角 Y
     * @param {number} w - 宽度
     * @param {number} h - 高度
     * @param {number} r - 圆角半径
     */
    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.lineTo(x + w, y + h - r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
    }

    /**
     * easeOutBack 缓动函数（先超出再弹回）
     * @param {number} t - 进度值 [0, 1]
     * @returns {number} 缓动后的值
     */
    function easeOutBack(t) {
        var c1 = 1.70158;
        var c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    /**
     * 数字补零（0-9 → "00"-"09"）
     * @param {number} n
     * @returns {string}
     */
    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    global.CurlingUIBase = {
        roundRect: roundRect,
        easeOutBack: easeOutBack,
        pad: pad
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
