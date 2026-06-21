/**
 * 冰面与赛道渲染模块
 * 绘制冰面背景纹理和 WCF 标准赛道标记。
 * 依赖：CurlingConfig.CONFIG
 *
 * 性能优化：静态冰面背景预渲染到离屏 Canvas，每帧只需 drawImage，
 * 省去 200 次随机麻点 + 40 条刮痕的重复计算。
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;

    /** 缓存的冰面离屏 Canvas */
    var _cachedIceCanvas = null;

    /**
     * 初始化/获取冰面缓存
     * 将静态的冰面纹理 + 赛道标记预渲染到一个离屏 Canvas 上，
     * 后续每帧只需 drawImage 即可，大幅提升渲染性能。
     * @param {number} [w] - Canvas 宽度（可选，默认 CONFIG.WIDTH）
     * @param {number} [h] - Canvas 高度（可选，默认 CONFIG.HEIGHT）
     * @returns {HTMLCanvasElement} 缓存的离屏 Canvas
     */
    function getCachedIceSurface(w, h) {
        w = w || CONFIG.WIDTH;
        h = h || CONFIG.HEIGHT;

        if (_cachedIceCanvas && _cachedIceCanvas.width === w && _cachedIceCanvas.height === h) {
            return _cachedIceCanvas;
        }

        // 创建离屏 Canvas（平台安全：浏览器/HarmonyOS/微信小游戏通用）
        var CC = global.CurlingConfig;
        var offscreen = CC.createCanvas(w, h);
        var ctx = offscreen.getContext('2d');

        // —— 冰面背景 ——
        var iceGradient = ctx.createLinearGradient(0, 0, 0, h);
        iceGradient.addColorStop(0, '#d4dee8');
        iceGradient.addColorStop(0.35, '#d9e2eb');
        iceGradient.addColorStop(0.7, '#dde6ee');
        iceGradient.addColorStop(1, '#e1e8f0');
        ctx.fillStyle = iceGradient;
        ctx.fillRect(0, 0, w, h);

        // Pebble 麻点纹理
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        for (var i = 0; i < 200; i++) {
            var px = Math.random() * w;
            var py = Math.random() * h;
            ctx.beginPath();
            ctx.arc(px, py, 0.5 + Math.random() * 0.8, 0, Math.PI * 2);
            ctx.fill();
        }

        // 冰面刮痕
        ctx.strokeStyle = 'rgba(200, 215, 225, 0.12)';
        ctx.lineWidth = 0.5;
        for (var j = 0; j < 40; j++) {
            var x1 = Math.random() * w;
            var y1 = Math.random() * h;
            var length = 30 + Math.random() * 120;
            var angle = Math.random() * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x1 + Math.cos(angle) * length, y1 + Math.sin(angle) * length);
            ctx.stroke();
        }

        // 冰面光泽
        var shineGradient = ctx.createLinearGradient(0, 0, 0, h * 0.5);
        shineGradient.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
        shineGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = shineGradient;
        ctx.fillRect(0, 0, w, h * 0.5);

        // —— 赛道标记 ——
        var cx = CONFIG.HOUSE_CENTER_X;
        var cy = CONFIG.HOUSE_CENTER_Y;
        var rings = CONFIG.HOUSE_RINGS;

        // 赛道分区色带
        ctx.fillStyle = 'rgba(180, 210, 235, 0.18)';
        ctx.fillRect(0, CONFIG.BACK_LINE_Y - 5, w, CONFIG.HOG_LINE_Y - CONFIG.BACK_LINE_Y + 5);

        ctx.fillStyle = 'rgba(200, 208, 215, 0.15)';
        ctx.fillRect(0, CONFIG.HOG_LINE_Y, w, h - CONFIG.HOG_LINE_Y);

        // 中心线
        ctx.strokeStyle = 'rgba(160, 180, 195, 0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h);
        ctx.stroke();

        // 底线（Back Line）
        ctx.strokeStyle = 'rgba(200, 50, 50, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, CONFIG.BACK_LINE_Y);
        ctx.lineTo(w, CONFIG.BACK_LINE_Y);
        ctx.stroke();
        ctx.setLineDash([]);

        // T 线（Tee Line）
        ctx.strokeStyle = 'rgba(40, 80, 160, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(w, cy);
        ctx.stroke();

        // 大本营（House）
        for (var k = rings.length - 1; k >= 0; k--) {
            ctx.beginPath();
            ctx.arc(cx, cy, rings[k], 0, Math.PI * 2);
            if (k === 0) {
                ctx.fillStyle = 'rgba(200, 40, 40, 0.55)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
            } else if (k === 1) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(180, 190, 200, 0.5)';
            } else {
                ctx.fillStyle = 'rgba(50, 90, 170, 0.45)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(30, 60, 130, 0.6)';
            }
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        // Button（圆心）
        ctx.beginPath();
        ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150, 160, 170, 0.5)';
        ctx.lineWidth = 0.8;
        ctx.stroke();

        // Hog 线
        ctx.strokeStyle = 'rgba(200, 45, 45, 0.75)';
        ctx.lineWidth = 3;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, CONFIG.HOG_LINE_Y);
        ctx.lineTo(w, CONFIG.HOG_LINE_Y);
        ctx.stroke();

        ctx.fillStyle = 'rgba(200, 45, 45, 0.6)';
        ctx.font = '9px Arial';
        ctx.textAlign = 'right';
        ctx.fillText('HOG', w - 8, CONFIG.HOG_LINE_Y - 4);

        // Hack 线
        ctx.strokeStyle = 'rgba(100, 110, 125, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, CONFIG.START_LINE_Y);
        ctx.lineTo(w, CONFIG.START_LINE_Y);
        ctx.stroke();

        // Hack 标记
        var hackWidth = 14;
        var hackHeight = 8;
        var hackGap = 20;
        ctx.fillStyle = 'rgba(80, 90, 105, 0.55)';
        ctx.fillRect(cx - hackGap - hackWidth, CONFIG.START_LINE_Y, hackWidth, hackHeight);
        ctx.fillRect(cx + hackGap, CONFIG.START_LINE_Y, hackWidth, hackHeight);

        ctx.fillStyle = 'rgba(80, 90, 105, 0.5)';
        ctx.font = '9px Arial';
        ctx.textAlign = 'right';
        ctx.fillText('HACK', w - 8, CONFIG.START_LINE_Y - 4);

        _cachedIceCanvas = offscreen;
        return offscreen;
    }

    /**
     * 绘制缓存的冰面背景（高性能版本）
     * 直接使用预渲染的离屏 Canvas，替代每帧重新绘制冰面纹理和赛道标记。
     * @param {CanvasRenderingContext2D} ctx - 主 Canvas 上下文
     */
    function drawCachedIceSurface(ctx) {
        var cached = getCachedIceSurface();
        ctx.drawImage(cached, 0, 0);
    }

    /**
     * 绘制冰面背景（保留兼容接口，内部使用缓存版本）
     */
    function drawIceSurface(ctx) {
        drawCachedIceSurface(ctx);
    }

    /**
     * 绘制赛道标记（保留兼容接口，赛道已合入缓存）
     */
    function drawRink() {
        // 赛道标记已合并到 getCachedIceSurface 中，
        // 调用 drawCachedIceSurface 后无需再单独调用 drawRink。
        // 保留此空函数以保证旧调用不报错。
    }

    /**
     * 强制刷新冰面缓存（如窗口尺寸变化时调用）
     */
    function invalidateIceCache() {
        _cachedIceCanvas = null;
    }

    global.CurlingRink = {
        drawIceSurface: drawIceSurface,
        drawRink: drawRink,
        drawCachedIceSurface: drawCachedIceSurface,
        getCachedIceSurface: getCachedIceSurface,
        invalidateIceCache: invalidateIceCache
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);

