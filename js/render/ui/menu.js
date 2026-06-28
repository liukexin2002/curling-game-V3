/**
 * UI 菜单模块
 * 职责：渲染主菜单界面（模式选择、难度选择、等待对手加入）。
 * 依赖：CurlingConfig.CONFIG, CurlingUIBase (roundRect)
 * 导出：CurlingUIMenu { drawMenu, drawModeMenu, drawDifficultyMenu, drawWaitingRoom }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var roundRect = global.CurlingUIBase.roundRect;

    /**
     * 菜单调度：根据 gameState 分发到对应的子菜单
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} w - 画布宽度
     * @param {object} gs - 游戏状态对象 gameState
     */
    function drawMenu(ctx, w, gs) {
        if (gs.onlinePhase === 'waiting') {
            drawWaitingRoom(ctx, w, gs);
            return;
        }
        if (gs.menuSubPhase === 'difficulty') {
            drawDifficultyMenu(ctx, w);
        } else {
            drawModeMenu(ctx, w, gs);
        }
    }

    /**
     * 模式选择菜单：AI对战 / 双人对战 / 创建房间 / 加入房间
     */
    function drawModeMenu(ctx, w, gs) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2;

        // 冰蓝色半透明背景
        ctx.fillStyle = 'rgba(20, 40, 70, 0.65)';
        ctx.fillRect(0, 0, w, h);

        // 标题大圆光晕
        var titleGlow = ctx.createRadialGradient(gx, 90, 10, gx, 90, 140);
        titleGlow.addColorStop(0, 'rgba(100,180,255,0.25)');
        titleGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = titleGlow;
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 标题
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 34px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.shadowColor = 'rgba(100,160,255,0.6)';
        ctx.shadowBlur = 18;
        ctx.fillText('冰壶对战', gx, 90);
        ctx.shadowBlur = 0;

        // 副标题
        ctx.fillStyle = 'rgba(180,210,240,0.85)';
        ctx.font = '14px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('选择对战模式', gx, 126);

        // 四个模式按钮
        var modes = [
            { name: 'AI 对战',  sub: '我与电脑对战',       icon: '🤖',     y: 215, color: '#3b6fb6', color2: '#5c94d4' },
            { name: '双人对战', sub: '家长 vs 小朋友',       icon: '👨‍👧', y: 285, color: '#7c4dff', color2: '#b388ff' },
            { name: '创建房间', sub: '分享给好友对战',       icon: '🏠',     y: 355, color: '#e67e22', color2: '#f0a55a' },
            { name: '加入房间', sub: '输入房间号加入',       icon: '🚪',     y: 425, color: '#27ae60', color2: '#58d68d' }
        ];
        var btnW = 220, btnH = 50;
        var btnX = (w - btnW) / 2;

        modes.forEach(function(m) {
            var grad = ctx.createLinearGradient(btnX, m.y, btnX, m.y + btnH);
            grad.addColorStop(0, m.color);
            grad.addColorStop(1, m.color2);
            ctx.fillStyle = grad;
            roundRect(ctx, btnX, m.y, btnW, btnH, 10);
            ctx.fill();

            ctx.strokeStyle = 'rgba(255,255,255,0.25)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.fillStyle = '#fff';
            ctx.font = 'bold 16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(m.icon + '  ' + m.name, gx, m.y + 20);

            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.font = '11px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(m.sub, gx, m.y + 38);
        });

        // 出题开关
        var toggleY = 510;
        var tgW = 52, tgH = 26;
        var tgX = gx + 15;
        var on = gs.quizEnabled;

        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText('发射前出题', gx - 20, toggleY);

        ctx.fillStyle = on ? 'rgba(76,175,80,0.5)' : 'rgba(149,165,166,0.5)';
        roundRect(ctx, tgX, toggleY - tgH / 2, tgW, tgH, tgH / 2);
        ctx.fill();

        var knobR = 11;
        var knobX = on ? tgX + tgW - knobR - 2 : tgX + knobR + 2;
        ctx.fillStyle = on ? '#4CAF50' : '#95a5a6';
        ctx.beginPath();
        ctx.arc(knobX, toggleY, knobR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(on ? 'ON' : 'OFF', on ? tgX + 16 : tgX + tgW - 16, toggleY);

        ctx.textAlign = 'center';
    }

    /**
     * 难度选择菜单（含返回按钮）
     */
    function drawDifficultyMenu(ctx, w) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2;

        ctx.fillStyle = 'rgba(20, 40, 70, 0.65)';
        ctx.fillRect(0, 0, w, h);

        var titleGlow = ctx.createRadialGradient(gx, 120, 10, gx, 120, 140);
        titleGlow.addColorStop(0, 'rgba(100,180,255,0.25)');
        titleGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = titleGlow;
        ctx.fillRect(0, 0, w, h);

        // ← 返回按钮
        var backX = 14, backY = 14, backW = 66, backH = 30;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        roundRect(ctx, backX, backY, backW, backH, 8);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('← 返回', backX + backW / 2, backY + backH / 2);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 36px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.shadowColor = 'rgba(100,160,255,0.6)';
        ctx.shadowBlur = 18;
        ctx.fillText('冰壶对战', gx, 120);
        ctx.shadowBlur = 0;

        ctx.fillStyle = 'rgba(180,210,240,0.85)';
        ctx.font = '16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('人机对战  |  Blue AI', gx, 162);

        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = '14px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('选 择 AI 难 度', gx, 215);

        var levels = [
            { name: '初级', en: 'Easy', desc: '适合新手练习', y: 260, color: '#4CAF50', color2: '#81C784' },
            { name: '中级', en: 'Medium', desc: '适度挑战',     y: 320, color: '#FF9800', color2: '#FFB74D' },
            { name: '高级', en: 'Hard',   desc: '高手对决',     y: 380, color: '#E53935', color2: '#EF5350' }
        ];

        var btnW = 200;
        var btnH = 44;
        var btnX = (w - btnW) / 2;

        levels.forEach(function(lvl) {
            var grad = ctx.createLinearGradient(btnX, lvl.y, btnX, lvl.y + btnH);
            grad.addColorStop(0, lvl.color);
            grad.addColorStop(1, lvl.color2);
            ctx.fillStyle = grad;
            roundRect(ctx, btnX, lvl.y, btnW, btnH, 10);
            ctx.fill();

            ctx.strokeStyle = 'rgba(255,255,255,0.3)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.fillStyle = '#fff';
            ctx.font = 'bold 17px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(lvl.name + '  ' + lvl.en, gx, lvl.y + 18);

            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.font = '12px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(lvl.desc, gx, lvl.y + btnH - 10);
        });
    }

    /**
     * "等待对手加入"画面
     */
    function drawWaitingRoom(ctx, w, gs) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2;

        ctx.fillStyle = 'rgba(20, 40, 70, 0.75)';
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 32px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('🏠 房间已创建', gx, 160);

        ctx.fillStyle = '#FFD700';
        ctx.font = 'bold 48px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(gs.roomId || '------', gx, 230);

        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('等待对手加入中...', gx, 285);

        var dots = Math.floor(Date.now() / 500) % 4;
        var dotStr = '';
        for (var d = 0; d < dots; d++) dotStr += '.';
        ctx.fillStyle = 'rgba(200,220,240,0.6)';
        ctx.font = '20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText(dotStr, gx, 320);

        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('分享房间号给好友即可开始对战', gx, 390);

        var btnW = 140, btnH = 40;
        var btnX = (w - btnW) / 2, btnY = 430;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        roundRect(ctx, btnX, btnY, btnW, btnH, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = '15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('← 返回', btnX + btnW / 2, btnY + btnH / 2);
    }

    global.CurlingUIMenu = {
        drawMenu: drawMenu,
        drawModeMenu: drawModeMenu,
        drawDifficultyMenu: drawDifficultyMenu,
        drawWaitingRoom: drawWaitingRoom
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
