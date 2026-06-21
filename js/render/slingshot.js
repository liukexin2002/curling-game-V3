/**
 * 弹弓装置渲染模块（支柱与橡皮筋分离架构）
 *   - drawProngs:  固定木柱，游戏全程常驻
 *   - drawBands:   橡皮筋 + 瞄准辅助，按阶段控制末端坐标
 *   - drawSlingshot: 兼容旧接口，内部调用上面两个
 * 依赖：CurlingConfig.CONFIG + 弹弓常量
 */
(function(global) {
    'use strict';

    var CC = global.CurlingConfig;
    var CONFIG = CC.CONFIG;
    var SLINGSHOT_ANCHOR_Y = CC.SLINGSHOT_ANCHOR_Y;
    var SLINGSHOT_PRONG_OFFSET = CC.SLINGSHOT_PRONG_OFFSET;
    var SLINGSHOT_MAX_PULL = CC.SLINGSHOT_MAX_PULL;

    // ---- 共享常量 ----
    var ANCHOR_X = CONFIG.WIDTH / 2;
    var ANCHOR_Y = SLINGSHOT_ANCHOR_Y;
    var PRONG_OFFSET = SLINGSHOT_PRONG_OFFSET;
    var LEFT_PRONG_X = ANCHOR_X - PRONG_OFFSET;
    var RIGHT_PRONG_X = ANCHOR_X + PRONG_OFFSET;
    var PRONG_Y = ANCHOR_Y + 6;

    /**
     * 绘制固定木柱（游戏全程常驻）
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} opacity - 透明度 0~1
     */
    function drawProngs(ctx, opacity) {
        opacity = opacity !== undefined ? opacity : 1;

        ctx.save();
        ctx.globalAlpha = opacity;

        var woodColor = 'rgba(100, 70, 40, ' + (0.85 * opacity) + ')';
        var woodDark  = 'rgba(70, 45, 25, ' + (0.85 * opacity) + ')';
        var woodLight = 'rgba(140, 100, 60, ' + (0.6 * opacity) + ')';

        [LEFT_PRONG_X, RIGHT_PRONG_X].forEach(function(px) {
            // 阴影
            ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.3 * opacity) + ')';
            ctx.fillRect(px - 5, PRONG_Y - 14, 12, 22);

            // 木纹柱身
            var prongGrad = ctx.createLinearGradient(px - 4, 0, px + 4, 0);
            prongGrad.addColorStop(0, woodDark);
            prongGrad.addColorStop(0.4, woodColor);
            prongGrad.addColorStop(0.6, woodLight);
            prongGrad.addColorStop(1, woodDark);
            ctx.fillStyle = prongGrad;
            ctx.fillRect(px - 4, PRONG_Y - 12, 8, 20);

            // 圆柱顶端
            ctx.fillStyle = woodColor;
            ctx.beginPath();
            ctx.arc(px, PRONG_Y - 12, 5, Math.PI, 0);
            ctx.fill();

            // 底座
            ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.35 * opacity) + ')';
            ctx.fillRect(px - 5, PRONG_Y + 7, 10, 3);
        });

        ctx.restore();
    }

    /**
     * 绘制橡皮筋 + 瞄准辅助
     * 皮筋从左右叉口连到 (bandEndX, bandEndY)，
     * 调用侧按阶段传入不同末端：aiming→石头位置，moving→锚点，释放→缓动坐标。
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} bandEndX - 皮筋末端 X
     * @param {number} bandEndY - 皮筋末端 Y
     * @param {number} opacity - 透明度 0~1
     * @param {boolean} showAngle - 是否显示瞄准辅助
     * @param {string} team - 当前队伍
     */
    function drawBands(ctx, bandEndX, bandEndY, opacity, showAngle, team) {
        opacity = opacity !== undefined ? opacity : 1;
        showAngle = showAngle !== undefined ? showAngle : false;
        team = team || 'red';

        // 拉拽状态（用于橡皮筋粗细、张力线、瞄准辅助）
        var pullDx = bandEndX - ANCHOR_X;
        var pullDy = bandEndY - ANCHOR_Y;
        var pullDist = Math.sqrt(pullDx * pullDx + pullDy * pullDy);
        var isDragging = pullDist >= 5;

        var launchDirX = 0, launchDirY = -1, angleDeg = 0;
        if (isDragging) {
            launchDirX = (ANCHOR_X - bandEndX) / pullDist;
            launchDirY = (ANCHOR_Y - bandEndY) / pullDist;
            var maxTan = Math.tan(60 * Math.PI / 180);
            if (Math.abs(launchDirX) > maxTan * Math.abs(launchDirY)) {
                launchDirX = Math.sign(launchDirX) * maxTan * Math.abs(launchDirY);
                var norm = Math.sqrt(launchDirX * launchDirX + launchDirY * launchDirY);
                launchDirX /= norm;
                launchDirY /= norm;
            }
            angleDeg = Math.atan2(launchDirX, -launchDirY) * 180 / Math.PI;
        }

        ctx.save();
        ctx.globalAlpha = opacity;

        var bandOriginY = PRONG_Y - 10;

        // --- 橡皮筋 ---
        var aboveAnchor = bandEndY <= ANCHOR_Y;
        var endX = aboveAnchor ? ANCHOR_X : bandEndX;
        var endY = aboveAnchor ? ANCHOR_Y : bandEndY;
        var stretchRatio = (!aboveAnchor && isDragging) ? Math.min(pullDist / SLINGSHOT_MAX_PULL, 1) : 0;
        var bandWidth = 3 + stretchRatio * 3;

        ctx.strokeStyle = 'rgba(102, 187, 106, ' + (0.7 * opacity) + ')';
        ctx.lineWidth = bandWidth;
        ctx.lineCap = 'round';

        // 左皮筋（贝塞尔曲线模拟自然弧度）
        ctx.beginPath();
        ctx.moveTo(LEFT_PRONG_X, bandOriginY);
        ctx.quadraticCurveTo(
            (LEFT_PRONG_X + endX) / 2,
            (bandOriginY + endY) / 2 - 15 * stretchRatio,
            endX, endY
        );
        ctx.stroke();

        // 右皮筋
        ctx.beginPath();
        ctx.moveTo(RIGHT_PRONG_X, bandOriginY);
        ctx.quadraticCurveTo(
            (RIGHT_PRONG_X + endX) / 2,
            (bandOriginY + endY) / 2 - 15 * stretchRatio,
            endX, endY
        );
        ctx.stroke();

        // 张力虚线（拉伸时辅助阅读拉力方向）
        if (!aboveAnchor && isDragging) {
            ctx.strokeStyle = 'rgba(102, 187, 106, ' + (0.12 * opacity) + ')';
            ctx.lineWidth = 0.8;
            ctx.setLineDash([3, 6]);

            ctx.beginPath();
            ctx.moveTo(LEFT_PRONG_X, bandOriginY);
            ctx.lineTo(endX - 3, endY);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(RIGHT_PRONG_X, bandOriginY);
            ctx.lineTo(endX + 3, endY);
            ctx.stroke();

            ctx.setLineDash([]);
        }

        // --- 瞄准辅助（仅在瞄准 + 拖拽时） ---
        if (isDragging && showAngle) {
            var arcR = 76;
            var centerAngle = -Math.PI / 2;

            // 背景弧
            ctx.beginPath();
            ctx.arc(ANCHOR_X, ANCHOR_Y, arcR, centerAngle - Math.PI / 3, centerAngle + Math.PI / 3);
            ctx.strokeStyle = 'rgba(80, 80, 80, ' + (0.25 * opacity) + ')';
            ctx.lineWidth = 2;
            ctx.stroke();

            // 0° 标记
            ctx.fillStyle = 'rgba(80, 80, 80, ' + (0.4 * opacity) + ')';
            ctx.beginPath();
            ctx.arc(ANCHOR_X, ANCHOR_Y - arcR, 2.5, 0, Math.PI * 2);
            ctx.fill();

            // 当前角度标记点（带辉光）
            var cA = Math.atan2(launchDirY, launchDirX);
            cA = cA < 0 ? cA + 2 * Math.PI : cA;
            var dotX = ANCHOR_X + Math.cos(cA) * arcR;
            var dotY = ANCHOR_Y + Math.sin(cA) * arcR;

            var glowGrad = ctx.createRadialGradient(dotX, dotY, 0, dotX, dotY, 10);
            glowGrad.addColorStop(0, 'rgba(60, 60, 60, ' + (0.85 * opacity) + ')');
            glowGrad.addColorStop(0.5, 'rgba(60, 60, 60, ' + (0.25 * opacity) + ')');
            glowGrad.addColorStop(1, 'rgba(60, 60, 60, 0)');
            ctx.fillStyle = glowGrad;
            ctx.beginPath();
            ctx.arc(dotX, dotY, 10, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = 'rgba(50, 50, 50, ' + (0.95 * opacity) + ')';
            ctx.beginPath();
            ctx.arc(dotX, dotY, 4, 0, Math.PI * 2);
            ctx.fill();

            // 锚点到角标虚线
            ctx.strokeStyle = 'rgba(80, 80, 80, ' + (0.4 * opacity) + ')';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 5]);
            ctx.beginPath();
            ctx.moveTo(ANCHOR_X, ANCHOR_Y);
            ctx.lineTo(dotX, dotY);
            ctx.stroke();
            ctx.setLineDash([]);

            // 角度文字
            ctx.font = 'bold 13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillStyle = 'rgba(65, 65, 65, ' + (0.9 * opacity) + ')';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(Math.round(angleDeg) + '°', ANCHOR_X, ANCHOR_Y + arcR + 12);

            // 轨迹预览虚线
            var previewLen = 55;
            ctx.strokeStyle = 'rgba(80, 80, 80, ' + (0.3 * opacity) + ')';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 6]);
            ctx.beginPath();
            ctx.moveTo(ANCHOR_X, ANCHOR_Y);
            ctx.lineTo(ANCHOR_X + launchDirX * previewLen, ANCHOR_Y + launchDirY * previewLen);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        ctx.restore();
    }

    /**
     * 兼容旧接口：同时绘制木柱 + 皮筋
     */
    function drawSlingshot(ctx, stoneX, stoneY, _fingerX, _fingerY, opacity, showAngle, team) {
        drawProngs(ctx, opacity);
        drawBands(ctx, stoneX, stoneY, opacity, showAngle, team);
    }

    global.CurlingSlingshot = {
        drawProngs: drawProngs,
        drawBands: drawBands,
        drawSlingshot: drawSlingshot
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
