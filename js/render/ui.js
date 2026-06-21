/**
 * UI 渲染模块
 * 左上角纯文字信息：局数 + 蓝队/红队（紧凑排列），无背景框。
 * 底部剩余冰壶数展示区：左侧蓝色、右侧红色，用掉一个消除一个。
 * 依赖：CurlingConfig.CONFIG, CurlingStoneRender
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;

    function drawUI(ctx, gs, victoryStartTime) {
        var w = CONFIG.WIDTH;
        var teamColors = { red: '#c0392b', blue: '#1f6da8' };

        // 房间号输入弹窗（覆盖在菜单之上，必须在menu检查之前处理）
        if (gs.showRoomInput) {
            if (gs.phase === 'menu') {
                _drawMenu(ctx, w, gs);
            }
            _drawRoomInputPopup(ctx, gs, w);
            return;
        }

        // 菜单阶段
        if (gs.phase === 'menu') {
            _drawMenu(ctx, w, gs);
            return;
        }

        // 纯文字，无背景
        var X = 16;
        var y = CONFIG.TOP_OFFSET + 36;

        ctx.textBaseline = 'middle';

        // Round
        ctx.fillStyle = '#2c3e50';
        ctx.font = 'bold 17px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Round ' + gs.round + '/' + CONFIG.TOTAL_ROUNDS, X, y);
        y += 24;

        // Blue / Red 标签
        var blueLabel, redLabel;
        if (gs.gameMode === 'online') {
            blueLabel = 'Blue' + (gs.myTeam === 'blue' ? ' (你)' : ' (对手)');
            redLabel = 'Red' + (gs.myTeam === 'red' ? ' (你)' : ' (对手)');
        } else if (gs.gameMode === 'pvp') {
            blueLabel = 'Blue (家长)';
            redLabel = 'Red (小朋友)';
        } else {
            blueLabel = 'Blue (AI)';
            redLabel = 'Red (You)';
        }
        _row(ctx, X, y, blueLabel, pad(gs.scores.blue), teamColors.blue);
        y += 22;

        // Red
        _row(ctx, X, y, redLabel, pad(gs.scores.red), teamColors.red);

        // 在线模式房间号显示
        if (gs.gameMode === 'online' && gs.roomId) {
            y += 26;
            ctx.fillStyle = 'rgba(100,180,255,0.9)';
            ctx.font = '12px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText('房间: ' + gs.roomId, X, y);
        }

        // 在线等待对手回合提示
        if (gs.phase === 'waiting_opponent') {
            _drawWaitingOpponent(ctx, w);
        }

        // 底部剩余冰壶（非结束阶段显示）
        if (gs.phase !== 'game_over' && gs.phase !== 'victory' && gs.phase !== 'waiting_opponent') {
            _drawRemainingStones(ctx, gs);
        }

        // Victory 庆祝阶段
        if (gs.phase === 'victory') {
            _drawVictoryCelebration(ctx, gs, w, victoryStartTime);
        }

        // Game Over
        if (gs.phase === 'game_over') {
            _drawGameOver(ctx, gs, w, teamColors);
        }

        // 退出按钮（游戏进行中，右上角）
        if (gs.phase === 'aiming' || gs.phase === 'moving' || gs.phase === 'post_round' || gs.phase === 'scoring' || gs.phase === 'waiting_opponent') {
            _drawExitButton(ctx, w);
        }

        // 算术答题弹窗（覆盖在最上层）
        if (gs.showQuiz) {
            _drawQuizPopup(ctx, gs, w);
        }

        // 房间号输入弹窗（覆盖在最上层）
        if (gs.showRoomInput) {
            _drawRoomInputPopup(ctx, gs, w);
        }
    }

    /** 队伍行：圆点 + 队名 + 分数 */
    function _row(ctx, x, y, name, score, color) {
        // 圆点
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // 队名
        ctx.fillStyle = '#2c3e50';
        ctx.font = '17px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'left';
        var nameX = x + 10;
        ctx.fillText(name, nameX, y);
        var nameW = ctx.measureText(name).width;

        // 分数（紧跟队名后方，留 12px 间距）
        ctx.fillStyle = color;
        ctx.font = 'bold 17px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(score, nameX + nameW + 12, y);
    }

    /**
     * 底部剩余冰壶展示
     * 左侧蓝色、右侧红色，与发射冰壶同尺寸，用掉后消除。
     */
    function _drawRemainingStones(ctx, gs) {
        var StoneRender = global.CurlingStoneRender;
        var r = CONFIG.STONE_RADIUS;
        var max = CONFIG.STONES_PER_TEAM;
        var gap = r * 2 + 6;
        var y = CONFIG.HEIGHT - 35;

        // Blue team（左侧 → 向右排，靠中心的先消除）
        var blueStartX = 24;
        var blueCount = gs.remaining.blue;
        for (var i = 0; i < max; i++) {
            _drawMiniStone(ctx, StoneRender, blueStartX + i * gap, y, r, 'blue', i >= blueCount);
        }

        // Red team（右侧 → 向左排，靠中心的先消除）
        var redStartX = CONFIG.WIDTH - 24;
        var redCount = gs.remaining.red;
        for (var j = 0; j < max; j++) {
            _drawMiniStone(ctx, StoneRender, redStartX - j * gap, y, r, 'red', j >= redCount);
        }
    }

    /** 创建一个轻量 mock Stone 对象供 StoneRender.drawStone 复用 */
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
     * 胜利庆祝阶段 UI：大号冠军文字 + 比分 + 中英文欢呼
     */
    function _drawVictoryCelebration(ctx, gs, w, victoryStartTime) {
        var winner = gs.scores.red > gs.scores.blue ? 'Red'
                   : gs.scores.blue > gs.scores.red ? 'Blue' : 'Draw';
        var winnerColor = winner === 'Red' ? '#c0392b'
                        : winner === 'Blue' ? '#1f6da8' : '#d4a843';
        var gx = w / 2;

        // 半透明暗色遮罩
        ctx.fillStyle = 'rgba(20, 30, 48, 0.75)';
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);

        // 头顶光圈
        var glowGrad = ctx.createRadialGradient(gx, 200, 20, gx, 200, 180);
        glowGrad.addColorStop(0, winnerColor);
        glowGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 计算动画进度（0→1，easeOutBack）
        var elapsed = victoryStartTime ? Date.now() - victoryStartTime : 2000;
        var t = Math.min(1, Math.max(0, (elapsed - 200) / 1000));
        var scale = easeOutBack(t);
        var alpha = Math.min(1, (elapsed - 200) / 600);

        // 冠军英文
        ctx.globalAlpha = alpha;
        ctx.fillStyle = winnerColor;
        ctx.font = 'bold 20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('CHAMPION', gx, 135);

        // 获胜者名称（缩放动画）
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

        // 欢呼中文
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#FFD700';
        ctx.font = 'bold 26px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('🏆  胜  利  🏆', gx, 260);

        // 比分
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 22px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Red ' + gs.scores.red + '   :   ' + gs.scores.blue + ' Blue', gx, 310);

        ctx.globalAlpha = 1;
    }

    /**
     * Game Over 最终画面：显示胜者和重新开始提示
     */
    function _drawGameOver(ctx, gs, w, teamColors) {
        ctx.fillStyle = 'rgba(28, 40, 56, 0.88)';
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);
        var gx = w / 2;

        var winner = gs.scores.red > gs.scores.blue ? 'Red'
                   : gs.scores.blue > gs.scores.red ? 'Blue' : 'Draw';
        var winnerColor = winner === 'Red' ? teamColors.red
                        : winner === 'Blue' ? teamColors.blue : '#d4a843';

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 比赛结束
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 36px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Game Over', gx, 225);

        // 胜者
        ctx.fillStyle = winnerColor;
        ctx.font = 'bold 28px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.shadowColor = winnerColor;
        ctx.shadowBlur = 12;
        ctx.fillText(winner === 'Draw' ? 'Draw!' : winner + ' Wins!', gx, 285);
        ctx.shadowBlur = 0;

        // 最终比分
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Red ' + gs.scores.red + '  :  ' + gs.scores.blue + ' Blue', gx, 335);

        // 重新开始提示（闪烁效果）
        var blinkAlpha = 0.5 + Math.sin(Date.now() * 0.004) * 0.5;
        ctx.globalAlpha = blinkAlpha;
        ctx.fillStyle = '#4da6ff';
        ctx.font = '15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('Tap to restart', gx, 385);
        ctx.globalAlpha = 1;
    }

    /** 退出按钮（右上角，游戏进行中） */
    function _drawExitButton(ctx, w) {
        var x = w - 52, y = CONFIG.TOP_OFFSET + 24;
        var bw = 40, bh = 40;

        // 半透明背景
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath();
        _roundRect(ctx, x, y, bw, bh, 13);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 返回图标
        ctx.fillStyle = '#5badf5';
        ctx.font = '22px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔙', x + bw / 2, y + bh / 2 );
    }

    /**
     * 菜单：两层 — 模式选择 or 难度选择 or 等待对手
     */
    function _drawMenu(ctx, w, gs) {
        // 等待对手加入
        if (gs.onlinePhase === 'waiting') {
            _drawWaitingRoom(ctx, w, gs);
            return;
        }
        if (gs.menuSubPhase === 'difficulty') {
            _drawDifficultyMenu(ctx, w);
        } else {
            _drawModeMenu(ctx, w, gs);
        }
    }

    /** 模式选择菜单 */
    function _drawModeMenu(ctx, w, gs) {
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
            ctx.beginPath();
            _roundRect(ctx, btnX, m.y, btnW, btnH, 10);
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

        // 出题开关（下移）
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
        ctx.beginPath();
        _roundRect(ctx, tgX, toggleY - tgH / 2, tgW, tgH, tgH / 2);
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

    /** 难度选择菜单（含返回按钮） */
    function _drawDifficultyMenu(ctx, w) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2;

        // 冰蓝色半透明背景
        ctx.fillStyle = 'rgba(20, 40, 70, 0.65)';
        ctx.fillRect(0, 0, w, h);

        // 标题大圆光晕
        var titleGlow = ctx.createRadialGradient(gx, 120, 10, gx, 120, 140);
        titleGlow.addColorStop(0, 'rgba(100,180,255,0.25)');
        titleGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = titleGlow;
        ctx.fillRect(0, 0, w, h);

        // ← 返回按钮
        var backX = 14, backY = 14, backW = 66, backH = 30;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        _roundRect(ctx, backX, backY, backW, backH, 8);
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

        // 标题
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 36px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.shadowColor = 'rgba(100,160,255,0.6)';
        ctx.shadowBlur = 18;
        ctx.fillText('冰壶对战', gx, 120);
        ctx.shadowBlur = 0;

        // 副标题
        ctx.fillStyle = 'rgba(180,210,240,0.85)';
        ctx.font = '16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('人机对战  |  Blue AI', gx, 162);

        // 难度选择标签
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = '14px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('选 择 AI 难 度', gx, 215);

        // 三个按钮
        var levels = [
            { name: '初级', en: 'Easy', desc: '适合新手练习', y: 260, color: '#4CAF50', color2: '#81C784' },
            { name: '中级', en: 'Medium', desc: '适度挑战',     y: 320, color: '#FF9800', color2: '#FFB74D' },
            { name: '高级', en: 'Hard',   desc: '高手对决',     y: 380, color: '#E53935', color2: '#EF5350' }
        ];

        var btnW = 200;
        var btnH = 44;
        var btnX = (w - btnW) / 2;

        levels.forEach(function(lvl) {
            // 按钮背景
            var grad = ctx.createLinearGradient(btnX, lvl.y, btnX, lvl.y + btnH);
            grad.addColorStop(0, lvl.color);
            grad.addColorStop(1, lvl.color2);
            ctx.fillStyle = grad;
            ctx.beginPath();
            _roundRect(ctx, btnX, lvl.y, btnW, btnH, 10);
            ctx.fill();

            // 按钮边框
            ctx.strokeStyle = 'rgba(255,255,255,0.3)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // 难度名
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 17px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(lvl.name + '  ' + lvl.en, gx, lvl.y + 18);

            // 描述
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.font = '12px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText(lvl.desc, gx, lvl.y + btnH - 10);
        });
    }

    /** 绘制圆角矩形 */
    function _roundRect(ctx, x, y, w, h, r) {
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

    /** easeOutBack 缓动函数 */
    function easeOutBack(t) {
        var c1 = 1.70158;
        var c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    // ==================== 答题弹窗按钮布局 ====================
    var QUIZ_BUTTONS = [];
    var QUIZ_LAYOUT = null; // 动态计算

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

        // 数字键：3 行 × 3 列
        var digits = [
            ['7', '8', '9'],
            ['4', '5', '6'],
            ['1', '2', '3']
        ];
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

        // 第四行：负号 | 0 | 退格
        var row4Y = gridTop + 3 * (btnH + gap);
        btns.push({ x: gridLeft, y: row4Y, w: btnW, h: btnH, type: 'negate', label: '±' });
        btns.push({ x: gridLeft + btnW + gap, y: row4Y, w: btnW, h: btnH, type: 'digit', value: '0', label: '0' });
        btns.push({ x: gridLeft + (btnW + gap) * 2, y: row4Y, w: btnW, h: btnH, type: 'backspace', label: '←' });

        // 提交按钮
        var subW = 160;
        var subH = 44;
        var subX = popX + (popW - subW) / 2;
        var subY = popY + popH - 56;
        btns.push({ x: subX, y: subY, w: subW, h: subH, type: 'submit', label: '确认提交 ✓' });

        // 关闭按钮（右上角 X）
        btns.push({ x: popX + popW - 28, y: popY + 10, w: 28, h: 28, type: 'cancel', label: '✕' });

        QUIZ_BUTTONS = btns;
        QUIZ_LAYOUT = { popX: popX, popY: popY, popW: popW, popH: popH, btns: btns };
        return QUIZ_LAYOUT;
    }

    /** 绘制答题弹窗 */
    function _drawQuizPopup(ctx, gs, w) {
        var layout = _calcQuizLayout(w, CONFIG.HEIGHT);
        var px = layout.popX, py = layout.popY, pw = layout.popW, ph = layout.popH;

        // 半透明遮罩
        ctx.fillStyle = 'rgba(10, 18, 30, 0.72)';
        ctx.fillRect(0, 0, w, CONFIG.HEIGHT);

        // 弹窗背景（白色圆角矩形 + 阴影）
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 4;
        _roundRect(ctx, px, py, pw, ph, 14);
        ctx.fillStyle = '#f8f9fc';
        ctx.fill();
        ctx.restore();

        // 标题栏渐变条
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

        // 题目
        ctx.fillStyle = '#2c3e50';
        ctx.font = 'bold 22px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(gs.quizQuestion, px + pw / 2, py + 75);

        // 输入显示框
        var inputBoxW = 150;
        var inputBoxH = 43;
        var inputBoxX = px + (pw - inputBoxW) / 2;
        var inputBoxY = py + 86;

        // 输入框背景
        ctx.strokeStyle = gs.quizFeedback === 'wrong' ? '#e74c3c' : '#b0bec5';
        ctx.lineWidth = gs.quizFeedback === 'wrong' ? 2.5 : 1.5;
        _roundRect(ctx, inputBoxX, inputBoxY, inputBoxW, inputBoxH, 8);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.stroke();

        // 输入框内的文字（带闪烁光标）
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

        // 错误反馈文字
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

        // 数字键盘按钮
        layout.btns.forEach(function(btn) {
            var isSpecial = btn.type === 'submit' || btn.type === 'negate' || btn.type === 'backspace' || btn.type === 'cancel';
            var isDigit = btn.type === 'digit';
            var isClose = btn.type === 'cancel';

            // 按钮背景
            if (isClose) {
                ctx.fillStyle = 'rgba(0,0,0,0.06)';
                ctx.beginPath();
                ctx.arc(btn.x + btn.w / 2, btn.y + btn.h / 2, btn.w / 2, 0, Math.PI * 2);
                ctx.fill();
            } else {
                _roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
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

            // 按钮文字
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

    /** 检测触摸是否命中答题弹窗的按钮，返回行动对象或 null */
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
        // 点击弹窗外部 → 取消
        if (tx < QUIZ_LAYOUT.popX || tx > QUIZ_LAYOUT.popX + QUIZ_LAYOUT.popW ||
            ty < QUIZ_LAYOUT.popY || ty > QUIZ_LAYOUT.popY + QUIZ_LAYOUT.popH) {
            return { type: 'cancel', value: '' };
        }
        return null;
    }

    /** 绘制"等待对手加入"画面 */
    function _drawWaitingRoom(ctx, w, gs) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2;

        ctx.fillStyle = 'rgba(20, 40, 70, 0.75)';
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 标题
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 32px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('🏠 房间已创建', gx, 160);

        // 房间号（大号显示）
        ctx.fillStyle = '#FFD700';
        ctx.font = 'bold 48px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(gs.roomId || '------', gx, 230);

        // 提示
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('等待对手加入中...', gx, 285);

        // 动画点
        var dots = Math.floor(Date.now() / 500) % 4;
        var dotStr = '';
        for (var d = 0; d < dots; d++) dotStr += '.';
        ctx.fillStyle = 'rgba(200,220,240,0.6)';
        ctx.font = '20px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText(dotStr, gx, 320);

        // 底部提示
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('分享房间号给好友即可开始对战', gx, 390);

        // 底部按钮：返回
        var btnW = 140, btnH = 40;
        var btnX = (w - btnW) / 2, btnY = 430;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        _roundRect(ctx, btnX, btnY, btnW, btnH, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = '15px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('← 返回', btnX + btnW / 2, btnY + btnH / 2);
    }

    /** 绘制"等待对手操作"提示 */
    function _drawWaitingOpponent(ctx, w) {
        var h = CONFIG.HEIGHT;
        var gx = w / 2, gy = h / 2 - 20;

        // 半透明遮罩
        ctx.fillStyle = 'rgba(10, 20, 40, 0.55)';
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 等待图标（旋转动画用简单的脉冲替代）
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

    /** 绘制房间号输入弹窗 */
    function _drawRoomInputPopup(ctx, gs, w) {
        var h = CONFIG.HEIGHT;
        var popW = 280, popH = 360;
        var popX = (w - popW) / 2, popY = (h - popH) / 2 - 30;

        // 半透明遮罩
        ctx.fillStyle = 'rgba(10, 18, 30, 0.72)';
        ctx.fillRect(0, 0, w, h);

        // 弹窗背景
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 4;
        _roundRect(ctx, popX, popY, popW, popH, 14);
        ctx.fillStyle = '#f8f9fc';
        ctx.fill();
        ctx.restore();

        // 标题栏渐变条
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

        // 提示文字
        ctx.fillStyle = '#2c3e50';
        ctx.font = '13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('输入好友分享的6位房间号', popX + popW / 2, popY + 70);

        // 房间号显示框
        var inputW = 180, inputH = 44;
        var inputX = popX + (popW - inputW) / 2, inputY = popY + 90;
        ctx.strokeStyle = '#b0bec5';
        ctx.lineWidth = 1.5;
        _roundRect(ctx, inputX, inputY, inputW, inputH, 8);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.stroke();

        var codeText = (gs.roomInput || '') + '|';
        ctx.fillStyle = '#2c3e50';
        ctx.font = 'bold 26px "Source Code Pro", "SF Mono", "Menlo", "HarmonyOS Sans SC", monospace';
        ctx.fillText(codeText, inputX + inputW / 2, inputY + inputH / 2);

        // 数字键盘：3行×3列 + 退格/0
        var btnW = 60, btnH = 44, gap = 8;
        var gridLeft = popX + (popW - (btnW * 3 + gap * 2)) / 2;
        var gridTop = popY + 148;

        var digits = [['1','2','3'],['4','5','6'],['7','8','9']];
        for (var r = 0; r < 3; r++) {
            for (var c = 0; c < 3; c++) {
                var bx = gridLeft + c * (btnW + gap);
                var by = gridTop + r * (btnH + gap);
                _roundRect(ctx, bx, by, btnW, btnH, 8);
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

        // 第四行：退格 | 0 | 加入
        var row4Y = gridTop + 3 * (btnH + gap);
        var btns4 = [
            { x: gridLeft, label: '←', color: '#e74c3c' },
            { x: gridLeft + btnW + gap, label: '0', color: '#2c3e50' },
            { x: gridLeft + (btnW + gap) * 2, label: '✓', color: '#27ae60' }
        ];
        btns4.forEach(function(b) {
            _roundRect(ctx, b.x, row4Y, btnW, btnH, 8);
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

        // 加入按钮（底部大按钮）
        var bigBtnW = 160, bigBtnH = 42;
        var bigBtnX = popX + (popW - bigBtnW) / 2, bigBtnY = popY + popH - 52;
        var bigGrad = ctx.createLinearGradient(bigBtnX, bigBtnY, bigBtnX, bigBtnY + bigBtnH);
        bigGrad.addColorStop(0, '#27ae60');
        bigGrad.addColorStop(1, '#2ecc71');
        ctx.fillStyle = bigGrad;
        _roundRect(ctx, bigBtnX, bigBtnY, bigBtnW, bigBtnH, 10);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('加入房间 🚪', bigBtnX + bigBtnW / 2, bigBtnY + bigBtnH / 2);

        // 关闭按钮（右上角 X）
        var closeX = popX + popW - 26, closeY = popY + 10, closeS = 24;
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.beginPath();
        ctx.arc(closeX + closeS / 2, closeY + closeS / 2, closeS / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#95a5a6';
        ctx.font = 'bold 13px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
        ctx.fillText('✕', closeX + closeS / 2, closeY + closeS / 2);
    }

    global.CurlingUI = { drawUI: drawUI, hitTestQuizButton: hitTestQuizButton };

})(typeof globalThis !== 'undefined' ? globalThis : window);
