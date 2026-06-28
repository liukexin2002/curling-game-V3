/**
 * UI 渲染模块（编排层）
 * 职责：作为 UI 渲染的统一入口，将各子模块（菜单、HUD、弹窗、结果画面）组装
 *       为完整的游戏界面渲染流程。不包含具体绘制代码。
 * 依赖：CurlingConfig.CONFIG, CurlingUIMenu, CurlingUIHUD, CurlingUIQuiz,
 *       CurlingUIRoomInput, CurlingUIResult, CurlingUIBase
 * 导出：CurlingUI { drawUI, hitTestQuizButton }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var UIMenu = global.CurlingUIMenu;
    var UIHUD = global.CurlingUIHUD;
    var UIQuiz = global.CurlingUIQuiz;
    var UIRoomInput = global.CurlingUIRoomInput;
    var UIResult = global.CurlingUIResult;
    var UIBase = global.CurlingUIBase;

    /**
     * 统一渲染入口：根据游戏状态分发到各子模块
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} gs - 游戏状态对象 gameState
     * @param {number} victoryStartTime - 胜利开始时间戳
     */
    function drawUI(ctx, gs, victoryStartTime) {
        var w = CONFIG.WIDTH;
        var teamColors = { red: '#c0392b', blue: '#1f6da8' };

        // 房间号输入弹窗（覆盖在菜单之上）
        if (gs.showRoomInput) {
            if (gs.phase === 'menu') {
                UIMenu.drawMenu(ctx, w, gs);
            }
            UIRoomInput.drawRoomInputPopup(ctx, gs, w);
            return;
        }

        // 菜单阶段
        if (gs.phase === 'menu') {
            UIMenu.drawMenu(ctx, w, gs);
            return;
        }

        // ---- 游戏内 HUD ----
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
        UIHUD.drawRow(ctx, X, y, blueLabel, UIBase.pad(gs.scores.blue), teamColors.blue);
        y += 22;
        UIHUD.drawRow(ctx, X, y, redLabel, UIBase.pad(gs.scores.red), teamColors.red);

        // 在线模式房间号
        if (gs.gameMode === 'online' && gs.roomId) {
            y += 26;
            ctx.fillStyle = 'rgba(100,180,255,0.9)';
            ctx.font = '12px "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillText('房间: ' + gs.roomId, X, y);
        }

        // 在线等待对手回合提示
        if (gs.phase === 'waiting_opponent') {
            UIHUD.drawWaitingOpponent(ctx, w);
        }

        // 底部剩余冰壶
        if (gs.phase !== 'game_over' && gs.phase !== 'victory' && gs.phase !== 'waiting_opponent') {
            UIHUD.drawRemainingStones(ctx, gs);
        }

        // Victory 庆祝阶段
        if (gs.phase === 'victory') {
            UIResult.drawVictoryCelebration(ctx, gs, w, victoryStartTime);
        }

        // Game Over
        if (gs.phase === 'game_over') {
            UIResult.drawGameOver(ctx, gs, w, teamColors);
        }

        // 退出按钮
        if (gs.phase === 'aiming' || gs.phase === 'moving' || gs.phase === 'post_round' ||
            gs.phase === 'scoring' || gs.phase === 'waiting_opponent') {
            UIHUD.drawExitButton(ctx, w);
        }

        // 答题弹窗（最上层）
        if (gs.showQuiz) {
            UIQuiz.drawQuizPopup(ctx, gs, w);
        }

        // 房间号输入弹窗（最上层）
        if (gs.showRoomInput) {
            UIRoomInput.drawRoomInputPopup(ctx, gs, w);
        }
    }

    /**
     * 答题弹窗触摸命中检测（代理到 CurlingUIQuiz）
     */
    function hitTestQuizButton(tx, ty) {
        return global.CurlingUIQuiz.hitTestQuizButton(tx, ty);
    }

    global.CurlingUI = { drawUI: drawUI, hitTestQuizButton: hitTestQuizButton };

})(typeof globalThis !== 'undefined' ? globalThis : window);
