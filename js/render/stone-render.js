/**
 * 冰壶渲染模块
 * 绘制单个冰壶（多层渲染）和运动轨迹。
 * 依赖：CurlingConfig.CONFIG
 *
 * 性能优化：红/蓝冰壶的径向渐变缓存，避免每帧重新创建渐变对象。
 */
(function(global) {
    'use strict';

    /** 缓存的冰壶渐变离屏 Canvas：{ red: Canvas, blue: Canvas } */
    var _stoneCache = {};
    var _cachedRadius = 0;

    /**
     * 创建单个冰壶的离屏渲染缓存
     * @param {string} team - 'red' 或 'blue'
     * @param {number} r - 冰壶半径
     * @returns {HTMLCanvasElement}
     */
    function _getStoneGradientCanvas(team, r) {
        // 半径不变时复用缓存
        if (_stoneCache[team] && _cachedRadius === r) {
            return _stoneCache[team];
        }

        var size = Math.ceil(r * 2.8); // 留出阴影和高光空间
        // 平台安全的离屏 Canvas 创建
        var offscreen = global.CurlingConfig.createCanvas(size, size);
        var octx = offscreen.getContext('2d');

        var cx = size / 2;
        var cy = r + 2; // 主体圆心

        // 阴影
        octx.fillStyle = 'rgba(0,0,0,0.3)';
        octx.beginPath();
        octx.ellipse(cx + 2, cy + r + 2, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
        octx.fill();

        // 主体渐变
        var gradient = octx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r);
        if (team === 'red') {
            gradient.addColorStop(0, '#ff6666');
            gradient.addColorStop(0.5, '#ff4444');
            gradient.addColorStop(1, '#cc0000');
        } else {
            gradient.addColorStop(0, '#66aaff');
            gradient.addColorStop(0.5, '#4488ff');
            gradient.addColorStop(1, '#0044cc');
        }
        octx.fillStyle = gradient;
        octx.beginPath();
        octx.arc(cx, cy, r, 0, Math.PI * 2);
        octx.fill();

        // 边框（默认白色边框，isCurrent 动态处理）
        octx.strokeStyle = 'rgba(255,255,255,0.5)';
        octx.lineWidth = 1.5;
        octx.stroke();

        // 手柄（默认角度 0，实际使用时 translate + rotate）
        octx.fillStyle = 'rgba(255,255,255,0.9)';
        octx.fillRect(cx - 2, cy - r * 0.6, 4, r * 0.4);

        // 高光
        octx.fillStyle = 'rgba(255,255,255,0.4)';
        octx.beginPath();
        octx.ellipse(cx - r * 0.3, cy - r * 0.3, r * 0.3, r * 0.18, -0.5, 0, Math.PI * 2);
        octx.fill();

        _stoneCache[team] = offscreen;
        _cachedRadius = r;
        return offscreen;
    }

    /**
     * 绘制单个冰壶
     * 使用预缓存的渐变 Canvas + 动态旋转手柄实现高效渲染。
     * @param {CanvasRenderingContext2D} ctx
     * @param {Stone} stone - 要绘制的冰壶对象
     * @param {boolean} isCurrent - 是否为当前正在操作的冰壶（高亮显示）
     */
    function drawStone(ctx, stone, isCurrent) {
        if (stone.removed) return;

        var x = stone.x;
        var y = stone.y;
        var r = stone.radius;

        // 使用缓存的离屏 Canvas 绘制阴影+主体+高光
        var cached = _getStoneGradientCanvas(stone.team, r);
        var size = cached.width;
        var offsetX = x - size / 2;
        var offsetY = y - (r + 2);
        ctx.drawImage(cached, offsetX, offsetY);

        // 动态边框（isCurrent 时高亮黄色）
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.strokeStyle = isCurrent ? '#f1c40f' : 'rgba(255,255,255,0.5)';
        ctx.lineWidth = isCurrent ? 3 : 1.5;
        ctx.stroke();

        // 手柄（需要动态旋转，每帧独立绘制）
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(stone.angle);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(-2, -r * 0.6, 4, r * 0.4);
        ctx.restore();
    }

    /** 清空冰壶缓存（游戏重置时调用） */
    function clearStoneCache() {
        _stoneCache = {};
        _cachedRadius = 0;
    }

    /**
     * 绘制冰壶运动轨迹
     * @param {CanvasRenderingContext2D} ctx
     * @param {Stone} stone - 要绘制轨迹的冰壶对象
     */
    function drawTrail(ctx, stone) {
        if (stone.trail.length < 2) return;
        ctx.strokeStyle = stone.team === 'red' ? 'rgba(231,76,60,0.3)' : 'rgba(52,152,219,0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(stone.trail[0].x, stone.trail[0].y);
        for (var i = 1; i < stone.trail.length; i++) {
            ctx.lineTo(stone.trail[i].x, stone.trail[i].y);
        }
        ctx.stroke();
    }

    global.CurlingStoneRender = {
        drawStone: drawStone,
        drawTrail: drawTrail,
        clearStoneCache: clearStoneCache
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
