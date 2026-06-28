/**
 * Ice Curling Battle - Game Main Logic (编排层)
 *
 * 职责：游戏中央控制器，负责状态机驱动、输入处理、回合管理、物理/渲染调度。
 *
 * 架构（v3 重构）：
 *   本模块已拆分为高内聚子模块，main.js 仅保留编排逻辑：
 *   - 在线对战 → 委托 OnlineManager（online-manager.js）
 *   - UI 渲染  → 委托 CurlingUI + 6 个子模块（js/render/ui/*.js）
 *   - 轨迹回放 → 本文件内的 trajectoryPlayer + 辅助函数（与 gameLoop 耦合紧密）
 *   - 答题系统 → 本文件内（轻量，归属主逻辑）
 *   - AI 调度  → 本文件内 _executeAIShot + AI timer
 *
 * 依赖（按加载顺序）：
 *   CurlingConfig, CurlingPhysicsWorld, CurlingEffects, CurlingRink,
 *   CurlingStoneRender, CurlingSlingshot, CurlingUI, CurlingScoring,
 *   CurlingRoundResult, CurlingAI, CurlingRoom, SharedPhysics,
 *   OnlineManager, CurlingUIBase, CurlingUIMenu, CurlingUIHUD,
 *   CurlingUIQuiz, CurlingUIRoomInput, CurlingUIResult
 *
 * 导出：无（本模块是游戏入口，消费所有模块，内部函数均为闭包私有）
 */
(function() {
    'use strict';

    // ==================== Module References ====================
    var CONFIG = CurlingConfig.CONFIG;
    var SLINGSHOT_ANCHOR_Y = CurlingConfig.SLINGSHOT_ANCHOR_Y;
    var SLINGSHOT_MAX_PULL = CurlingConfig.SLINGSHOT_MAX_PULL;
    var SLINGSHOT_MAX_SPEED = CurlingConfig.SLINGSHOT_MAX_SPEED;
    var PhysicsWorld = CurlingPhysicsWorld;
    var Effects = CurlingEffects;
    var Rink = CurlingRink;
    var StoneRender = CurlingStoneRender;
    var Slingshot = CurlingSlingshot;
    var UI = CurlingUI;
    var Scoring = CurlingScoring;
    var RoundResult = CurlingRoundResult;
    var AI = (typeof CurlingAI !== 'undefined') ? CurlingAI : null;
    var Room = (typeof CurlingRoom !== 'undefined') ? CurlingRoom : null;
    var SharedPhysics = (typeof SharedPhysics !== 'undefined') ? SharedPhysics : null;
    var OnlineMgr = (typeof OnlineManager !== 'undefined') ? OnlineManager : null;

    // ==================== Canvas Init ====================
    var canvas = (typeof globalThis !== 'undefined' && globalThis.__wxCanvas)
        ? globalThis.__wxCanvas
        : document.getElementById('game-canvas');
    // screenCtx：物理屏幕的 2D 上下文（仅用于末尾 blit）
    var screenCtx = (typeof globalThis !== 'undefined' && globalThis.__wxCtx)
        ? globalThis.__wxCtx
        : canvas.getContext('2d');

    // 创建离屏游戏画布（375×667，与云端坐标系完全一致）
    var gameCanvas = CurlingConfig.createCanvas(CONFIG.WIDTH, CONFIG.HEIGHT); // 375×667
    var ctx = gameCanvas.getContext('2d');
    // 此后所有 ctx.xxx 调用都画在离屏 Canvas 上，坐标体系 = 375×667

    // 预存 blit 参数（每帧直接从 CurlingConfig 读取最新值）
    function _blitToScreen() {
        var s = CurlingConfig.SCALE;
        var ox = CurlingConfig.OFFSET_X;
        var oy = CurlingConfig.OFFSET_Y;
        var sw = CurlingConfig.SCREEN_WIDTH;
        var sh = CurlingConfig.SCREEN_HEIGHT;
        // 填黑背景（letterbox 区域）
        screenCtx.fillStyle = '#1a1a2e';
        screenCtx.fillRect(0, 0, sw, sh);
        // 缩放居中绘制游戏画面
        screenCtx.drawImage(gameCanvas,
            0, 0, CONFIG.WIDTH, CONFIG.HEIGHT,
            ox, oy, CONFIG.WIDTH * s, CONFIG.HEIGHT * s
        );
    }

    // ==================== Game State ====================
    var world = new PhysicsWorld();
    var gameState = {
        round: 1,
        currentTeam: 'red',
        phase: 'menu',
        scores: { red: 0, blue: 0 },
        remaining: { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM },
        gameMode: 'pve',
        aiDifficulty: 'medium',
        menuSubPhase: 'mode',
        quizEnabled: CONFIG.QUIZ_ENABLED,
        showQuiz: false,
        quizQuestion: '',
        quizAnswer: 0,
        quizInput: '',
        quizFeedback: '',
        quizFeedbackTime: 0,
        onlinePhase: null,
        roomId: null,
        roomDocId: null,
        myTeam: null,
        opponentJoined: false,
        roomInput: '',
        showRoomInput: false
    };
    var pendingShot = null;
    var currentStone = null;
    var aimData = null;
    var isWaiting = false;
    var slingshotRelease = null;
    var touchStart = null;
    var victoryStartTime = 0;
    var victoryPhase = false;
    var aiTimerId = null;
    var isAITurn = false;
    var onlinePollTimer = null;
    var lastSyncTimestamp = 0;
    var lastShotParams = null;     // { dirX, dirY, power, stoneX, stoneY } 用于在线同步
    var shotCharging = null;       // 在线模式蓄力动画状态 { anchorX, anchorY, stoneX, stoneY, startTime, dirX, dirY, team }
    // 轨迹回放器（在线模式服务端权威物理）
    var trajectoryPlayer = {
        active: false,
        trajectory: null,       // trajectory array from server (normalized coords)
        currentFrame: 0,        // current keyframe index
        startTime: 0,           // Date.now() when replay started
        totalSteps: 0,          // total simulation steps
        shotTeam: null,         // the team that made this shot
        hogRemovedId: null,     // id of stone removed by hog line (for effects)
        effectiveElapsed: 0,    // accumulated effective replay time (ms)
        _lastFrameTime: 0,      // Date.now() of last replay frame (for delta calc)
        collisionEvents: null,  // collision events array [{ step, x, y, team }], normalized coords
        collisionEventIdx: 0,   // index of next collision event to emit
        _frameScanIdx: 0,       // cached frame scan start for O(1) monotonic frame search
        _stoneLookup: null      // cached id→stone map for O(1) _applyTrajectoryFrame lookups
    };

    // ==================== Input Handling ====================
    function onTouchStart(e) {
        // Quiz popup
        if (gameState.showQuiz) {
            var qTouch = e.touches[0];
            var qp = CurlingConfig.screenToLogical(qTouch.clientX, qTouch.clientY);
            var action = UI.hitTestQuizButton(qp.x, qp.y);
            if (action) _handleQuizAction(action);
            return;
        }
        // Room input popup
        if (gameState.showRoomInput) {
            var t = e.touches[0];
            var rp = CurlingConfig.screenToLogical(t.clientX, t.clientY);
            touchStart = { x: rp.x, y: rp.y };
            return;
        }
        // Menu phase
        if (gameState.phase === 'menu') {
            var mt = e.touches[0];
            var mp = CurlingConfig.screenToLogical(mt.clientX, mt.clientY);
            touchStart = { x: mp.x, y: mp.y };
            return;
        }
        // AI turn
        if (isAITurn) return;
        // Online: not my turn
        if (gameState.gameMode === 'online' && gameState.myTeam !== gameState.currentTeam) return;
        if (gameState.phase !== 'aiming' || isWaiting) return;
        var touch = e.touches[0];
        var sp = CurlingConfig.screenToLogical(touch.clientX, touch.clientY);
        touchStart = { x: sp.x, y: sp.y };
    }

    function onTouchMove(e) {
        if (gameState.showQuiz || gameState.showRoomInput || gameState.phase === 'menu' || isAITurn) return;
        if (!touchStart || gameState.phase !== 'aiming') return;
        var touch = e.touches[0];
        var tp = CurlingConfig.screenToLogical(touch.clientX, touch.clientY);

        var anchorX = CONFIG.WIDTH / 2;
        var anchorY = SLINGSHOT_ANCHOR_Y;

        if (tp.y <= anchorY) {
            aimData = null;
            return;
        }

        var dx = tp.x - anchorX;
        var dy = tp.y - anchorY;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (currentStone) {
            if (dist > SLINGSHOT_MAX_PULL) {
                currentStone.x = anchorX + dx / dist * SLINGSHOT_MAX_PULL;
                currentStone.y = anchorY + dy / dist * SLINGSHOT_MAX_PULL;
            } else {
                currentStone.x = tp.x;
                currentStone.y = tp.y;
            }
        }

        aimData = {
            startX: touchStart.x, startY: touchStart.y,
            currentX: tp.x, currentY: tp.y
        };
    }

    function onTouchEnd(_e) {
        if (gameState.showQuiz) return;

        if (gameState.showRoomInput) {
            _handleRoomInputTap(touchStart);
            touchStart = null;
            return;
        }

        if (touchStart && _isGameplayPhase()) {
            if (_hitExitButton(touchStart.x, touchStart.y)) {
                _quitToMenu();
                touchStart = null;
                aimData = null;
                return;
            }
        }

        if (gameState.phase === 'menu') {
            _handleMenuTap(touchStart);
            touchStart = null;
            return;
        }

        if (gameState.phase === 'game_over') {
            restartGame();
            touchStart = null;
            aimData = null;
            return;
        }

        if (isAITurn) {
            touchStart = null;
            aimData = null;
            return;
        }

        if (!currentStone || gameState.phase !== 'aiming') {
            touchStart = null;
            aimData = null;
            return;
        }

        var anchorX = CONFIG.WIDTH / 2;
        var anchorY = SLINGSHOT_ANCHOR_Y;
        var stoneX = currentStone.x;
        var stoneY = currentStone.y;

        var dx = anchorX - stoneX;
        var dy = anchorY - stoneY;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 10) {
            touchStart = null;
            aimData = null;
            return;
        }

        var dirX = dx / dist;
        var dirY = dy / dist;

        var maxTan = Math.tan(60 * Math.PI / 180);
        if (Math.abs(dirX) > maxTan * Math.abs(dirY)) {
            dirX = Math.sign(dirX) * maxTan * Math.abs(dirY);
            var norm = Math.sqrt(dirX * dirX + dirY * dirY);
            dirX /= norm;
            dirY /= norm;
        }

        var power = Math.min(dist / SLINGSHOT_MAX_PULL * SLINGSHOT_MAX_SPEED, SLINGSHOT_MAX_SPEED);
        var finalPower = Math.max(power, CONFIG.MIN_POWER);

        var needQuiz = gameState.quizEnabled && ((gameState.gameMode === 'pvp')
            ? (gameState.currentTeam === 'red')
            : true);

        if (needQuiz) {
            pendingShot = {
                anchorX: anchorX, anchorY: anchorY,
                dirX: dirX, dirY: dirY,
                power: finalPower,
                stoneX: stoneX, stoneY: stoneY
            };
            _showQuiz();
        } else {
            _executeShot(anchorX, anchorY, dirX, dirY, finalPower, stoneX, stoneY);
        }

        touchStart = null;
        aimData = null;
    }

    // ==================== Helpers ====================

    function _showMessage(msg) {
        if (typeof wx !== 'undefined' && wx.showModal) {
            wx.showModal({ title: 'Notice', content: msg, showCancel: false });
        } else {
            console.warn(msg);
        }
    }

    function _isGameplayPhase() {
        var p = gameState.phase;
        return p === 'aiming' || p === 'moving' || p === 'replaying' || p === 'processing' ||
            p === 'post_round' || p === 'scoring' || p === 'waiting_opponent';
    }

    function _hitExitButton(x, y) {
        var bx = CONFIG.WIDTH - 60, by = CONFIG.TOP_OFFSET + 16;
        var bw = 56, bh = 56;
        return x >= bx && x <= bx + bw && y >= by && y <= by + bh;
    }

    function _quitToMenu() {
        world.clearAll();
        _clearAITimer();
        _stopOnlinePoll();
        Effects.clearAll();
        slingshotRelease = null;
        shotCharging = null;
        victoryPhase = false;
        victoryStartTime = 0;
        isAITurn = false;
        lastShotParams = null;
        pendingShot = null;
        // 重置轨迹回放器
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        trajectoryPlayer.effectiveElapsed = 0;
        trajectoryPlayer._lastFrameTime = 0;
        trajectoryPlayer.collisionEvents = null;
        trajectoryPlayer.collisionEventIdx = 0;
        trajectoryPlayer._frameScanIdx = 0;
        trajectoryPlayer._stoneLookup = null;
        currentStone = null;
        aimData = null;
        touchStart = null;
        gameState.showQuiz = false;
        gameState.showRoomInput = false;
        gameState.quizFeedback = '';
        gameState.phase = 'menu';
        gameState.menuSubPhase = 'mode';
        gameState.round = 1;
        gameState.scores = { red: 0, blue: 0 };
        gameState.remaining = { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM };
        gameState.currentTeam = 'red';
        gameState.gameMode = 'pve';
        gameState.onlinePhase = null;
        gameState.roomId = null;
        gameState.roomDocId = null;
        gameState.myTeam = null;
        gameState.opponentJoined = false;
        lastSyncTimestamp = 0;
        RoundResult.start('', 0, []);
        RoundResult.update();
    }

    // ==================== Menu Handling ====================

    function _handleMenuTap(touch) {
        if (!touch) return;
        var tx = touch.x;
        var ty = touch.y;
        var w = CONFIG.WIDTH;

        // Waiting room: only handle back button
        if (gameState.onlinePhase === 'waiting') {
            var backBtnW = 140, backBtnH = 40;
            var backBtnX = (w - backBtnW) / 2, backBtnY = 430;
            if (tx >= backBtnX && tx <= backBtnX + backBtnW &&
                ty >= backBtnY && ty <= backBtnY + backBtnH) {
                _quitToMenu();
            }
            return;
        }

        if (gameState.menuSubPhase === 'mode') {
            var modes = [
                { name: 'AI Battle', y: 215, action: function() { gameState.menuSubPhase = 'difficulty'; } },
                { name: 'Local PvP', y: 285, action: function() { _startPvPGame(); } },
                { name: 'Create Room', y: 355, action: function() { _startOnlineFlow('create'); } },
                { name: 'Join Room',  y: 425, action: function() { _startOnlineFlow('join'); } }
            ];
            var btnW = 220, btnH = 50;
            var btnX = (w - btnW) / 2;

            for (var i = 0; i < modes.length; i++) {
                if (tx >= btnX && tx <= btnX + btnW &&
                    ty >= modes[i].y && ty <= modes[i].y + btnH) {
                    modes[i].action();
                    return;
                }
            }

            var tgX = w / 2 + 15, tgW = 52, tgY = 495, tgH = 26;
            if (tx >= tgX && tx <= tgX + tgW && ty >= tgY && ty <= tgY + tgH) {
                gameState.quizEnabled = !gameState.quizEnabled;
                return;
            }
        } else if (gameState.menuSubPhase === 'difficulty') {
            var backW = 66, backH = 30;
            if (tx >= 14 && tx <= 14 + backW && ty >= 14 && ty <= 14 + backH) {
                gameState.menuSubPhase = 'mode';
                return;
            }

            var dBtnW = 200, dBtnH = 44;
            var dBtnX = (w - dBtnW) / 2;
            var dBtnY = [260, 320, 380];

            for (var j = 0; j < 3; j++) {
                if (tx >= dBtnX && tx <= dBtnX + dBtnW &&
                    ty >= dBtnY[j] && ty <= dBtnY[j] + dBtnH) {
                    var levels = ['easy', 'medium', 'hard'];
                    _startPvEGame(levels[j]);
                    return;
                }
            }
        }
    }

    function _startPvEGame(level) {
        gameState.gameMode = 'pve';
        gameState.menuSubPhase = null;
        gameState.aiDifficulty = level || 'medium';
        gameState.round = 1;
        gameState.currentTeam = 'red';
        gameState.phase = 'aiming';
        gameState.scores = { red: 0, blue: 0 };
        gameState.remaining = { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM };
        if (AI) {
            AI.setDifficulty(level || 'medium');
            AI.setTeam('blue');
        }
        world.clearAll();
        Effects.clearAll();
        victoryPhase = false;
        victoryStartTime = 0;
        slingshotRelease = null;
        shotCharging = null;
        isAITurn = false;
        currentStone = null;
        aimData = null;
        touchStart = null;
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        trajectoryPlayer.effectiveElapsed = 0;
        trajectoryPlayer._lastFrameTime = 0;
        trajectoryPlayer.collisionEvents = null;
        trajectoryPlayer.collisionEventIdx = 0;
        trajectoryPlayer._frameScanIdx = 0;
        trajectoryPlayer._stoneLookup = null;
        _clearAITimer();
        startTurn();
    }

    function _startPvPGame() {
        gameState.gameMode = 'pvp';
        gameState.menuSubPhase = null;
        gameState.aiDifficulty = 'medium';
        gameState.round = 1;
        gameState.currentTeam = 'red';
        gameState.phase = 'aiming';
        gameState.scores = { red: 0, blue: 0 };
        gameState.remaining = { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM };
        world.clearAll();
        Effects.clearAll();
        victoryPhase = false;
        victoryStartTime = 0;
        slingshotRelease = null;
        shotCharging = null;
        isAITurn = false;
        currentStone = null;
        aimData = null;
        touchStart = null;
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        trajectoryPlayer.effectiveElapsed = 0;
        trajectoryPlayer._lastFrameTime = 0;
        trajectoryPlayer.collisionEvents = null;
        trajectoryPlayer.collisionEventIdx = 0;
        trajectoryPlayer._frameScanIdx = 0;
        trajectoryPlayer._stoneLookup = null;
        _clearAITimer();
        startTurn();
    }

    // ==================== Online Room (delegated to OnlineManager) ====================

    /** 构建传递给 OnlineManager 的状态适配器（单例缓存，避免每次调用重建闭包） */
    var _cachedOnlineState = null;
    function _onlineState() {
        if (_cachedOnlineState) return _cachedOnlineState;
        _cachedOnlineState = {
            gs: gameState,
            world: world,
            get currentStone() { return currentStone; },
            set currentStone(v) { currentStone = v; },
            trajectoryPlayer: trajectoryPlayer,
            get slingshotRelease() { return slingshotRelease; },
            set slingshotRelease(v) { slingshotRelease = v; },
            get lastSyncTimestamp() { return lastSyncTimestamp; },
            set lastSyncTimestamp(v) { lastSyncTimestamp = v; },
            get onlinePollTimer() { return onlinePollTimer; },
            set onlinePollTimer(v) { onlinePollTimer = v; },
            get isWaiting() { return isWaiting; },
            set isWaiting(v) { isWaiting = v; },
            get isAITurn() { return isAITurn; },
            set isAITurn(v) { isAITurn = v; },
            get shotCharging() { return shotCharging; },
            set shotCharging(v) { shotCharging = v; },
            // 回调：启动轨迹回放
            startTrajectoryReplay: function(shotEntry, anchorX, anchorY, launchStoneX, launchStoneY) {
                _startTrajectoryReplay(shotEntry, anchorX, anchorY, launchStoneX, launchStoneY);
            },
            // 回调：对手投壶降级到本地物理后，启动停止检测
            onOpponentFallbackShot: function() {
                checkStops();
            },
            // 回调：开始在线对战时重置 main.js 中的非 state 变量
            onStartPlay: function() {
                Effects.clearAll();
                victoryPhase = false;
                victoryStartTime = 0;
                slingshotRelease = null;
                shotCharging = null;
                isAITurn = false;
                currentStone = null;
                aimData = null;
                touchStart = null;
                trajectoryPlayer.active = false;
                trajectoryPlayer.trajectory = null;
                trajectoryPlayer._finalState = null;
                trajectoryPlayer._frameScanIdx = 0;
                trajectoryPlayer._stoneLookup = null;
                trajectoryPlayer.effectiveElapsed = 0;
                trajectoryPlayer._lastFrameTime = 0;
                trajectoryPlayer.collisionEvents = null;
                trajectoryPlayer.collisionEventIdx = 0;
                _clearAITimer();
                startTurn();
            }
        };
        return _cachedOnlineState;
    }

    function _startOnlineFlow(type) {
        if (!OnlineMgr) return;
        OnlineMgr.startOnlineFlow(_onlineState(), type, _showMessage);
    }

    function _joinRoomWithId(roomId) {
        if (!OnlineMgr) return;
        OnlineMgr.joinRoom(_onlineState(), roomId, _showMessage);
    }

    function _stopOnlinePoll() {
        if (!OnlineMgr) return;
        OnlineMgr.stopPoll(_onlineState());
    }

    function _handleRoomInputTap(touch) {
        if (!OnlineMgr || !touch) return;
        OnlineMgr.handleRoomInputTap(_onlineState(), touch, function(roomId) {
            _joinRoomWithId(roomId);
        });
    }

    // ==================== Quiz ====================

    function _showQuiz() {
        var q = _generateQuiz();
        gameState.showQuiz = true;
        gameState.quizQuestion = q.question;
        gameState.quizAnswer = q.answer;
        gameState.quizInput = '';
        gameState.quizFeedback = '';
        gameState.quizFeedbackTime = 0;
    }

    function _generateQuiz() {
        var isAddition = Math.random() < 0.5;
        var a, b, answer;
        if (isAddition) {
            a = _randInt(100, 999);
            b = _randInt(100, 999);
            answer = a + b;
            return { question: a + ' + ' + b + ' = ?', answer: answer };
        } else {
            a = _randInt(200, 999);
            b = _randInt(100, a - 1);
            answer = a - b;
            return { question: a + ' - ' + b + ' = ?', answer: answer };
        }
    }

    function _randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function _handleQuizAction(action) {
        if (action.type === 'digit') {
            if (gameState.quizInput.length < 6) {
                gameState.quizInput += action.value;
            }
        } else if (action.type === 'backspace') {
            gameState.quizInput = gameState.quizInput.slice(0, -1);
        } else if (action.type === 'negate') {
            if (gameState.quizInput.length > 0 && gameState.quizInput !== '-') {
                if (gameState.quizInput[0] === '-') {
                    gameState.quizInput = gameState.quizInput.slice(1);
                } else {
                    gameState.quizInput = '-' + gameState.quizInput;
                }
            }
        } else if (action.type === 'clear') {
            gameState.quizInput = '';
        } else if (action.type === 'submit') {
            _checkQuizAnswer();
        } else if (action.type === 'cancel') {
            _cancelQuiz();
            return;
        }
        gameState.quizFeedback = '';
    }

    function _checkQuizAnswer() {
        var input = gameState.quizInput.trim();
        if (input === '' || input === '-') {
            gameState.quizFeedback = 'wrong';
            gameState.quizFeedbackTime = Date.now();
            return;
        }
        var userAnswer = parseInt(input, 10);
        if (isNaN(userAnswer)) {
            gameState.quizFeedback = 'wrong';
            gameState.quizFeedbackTime = Date.now();
            return;
        }
        if (userAnswer === gameState.quizAnswer) {
            gameState.showQuiz = false;
            gameState.quizFeedback = '';
            _executePendingShot();
        } else {
            gameState.quizFeedback = 'wrong';
            gameState.quizFeedbackTime = Date.now();
            gameState.quizInput = '';
        }
    }

    function _cancelQuiz() {
        gameState.showQuiz = false;
        gameState.quizFeedback = '';
        pendingShot = null;
        if (currentStone) {
            currentStone.x = CONFIG.WIDTH / 2;
            currentStone.y = SLINGSHOT_ANCHOR_Y;
        }
    }

    /**
     * 统一发射入口（在线模式走云函数，本地模式走本地物理）
     */
    function _executeShot(anchorX, anchorY, dirX, dirY, power, stoneX, stoneY) {
        lastShotParams = { dirX: dirX, dirY: dirY, power: power, stoneX: stoneX, stoneY: stoneY };

        if (gameState.gameMode === 'online') {
            // 在线模式：橡皮筋延迟回弹——不立即创建 slingshotRelease，
            // 而是进入蓄力动画，待服务端返回后再触发回弹。
            shotCharging = {
                anchorX: anchorX, anchorY: anchorY,
                stoneX: stoneX, stoneY: stoneY,
                startTime: Date.now(),
                dirX: dirX, dirY: dirY,
                team: gameState.currentTeam
            };
        } else {
            // 本地模式：弹弓立即回弹
            slingshotRelease = {
                anchorX: anchorX, anchorY: anchorY,
                pullX: stoneX, pullY: stoneY,
                startTime: Date.now(), duration: 250
            };
        }

        Effects.spawnLaunchParticles(stoneX, stoneY, dirX, dirY, power, gameState.currentTeam);

        if (gameState.gameMode === 'online') {
            // 在线模式：委托 OnlineManager 调用云端权威物理模拟
            if (OnlineMgr) {
                OnlineMgr.callCloudAndReplay(_onlineState(), lastShotParams, anchorX, anchorY, stoneX, stoneY);
            }
        } else {
            // 本地模式：直接在客户端运行物理
            currentStone.applyImpulse(dirX, dirY, power);
            gameState.phase = 'moving';
            isWaiting = true;
            checkStops();
        }
    }

    function _executePendingShot() {
        if (!pendingShot || !currentStone) return;
        var p = pendingShot;
        pendingShot = null;
        _executeShot(p.anchorX, p.anchorY, p.dirX, p.dirY, p.power, p.stoneX, p.stoneY);
    }

    /**
     * 启动轨迹回放
     */
    function _startTrajectoryReplay(shotEntry, anchorX, anchorY, launchStoneX, launchStoneY) {
        var trajectory = shotEntry.trajectory;
        var finalState = shotEntry.finalState;
        var totalSteps = trajectory.length > 0 ? trajectory[trajectory.length - 1].t : 0;

        // 1. 清除本地物理世界的冰壶，用轨迹初始帧重建
        world.clearAll();

        var initialFrame = trajectory[0];
        if (initialFrame && initialFrame.stones) {
            for (var i = 0; i < initialFrame.stones.length; i++) {
                var ns = initialFrame.stones[i];
                var sx = ns.x * CONFIG.WIDTH;
                var sy = ns.y * CONFIG.HEIGHT;
                var stone = world.createStone(sx, sy, ns.team);
                stone.id = ns.id;
                stone.removed = ns.removed || false;
                // 找到本次发射的冰壶（最新的那个）
                if (ns.team === shotEntry.team) {
                    currentStone = stone;
                }
            }
        }

        // 2. 存储最终状态（用于回合结束时校验）
        trajectoryPlayer._finalState = finalState;

        // 3. 初始化回放器
        trajectoryPlayer.active = true;
        trajectoryPlayer.trajectory = trajectory;
        trajectoryPlayer.currentFrame = 0;
        trajectoryPlayer.startTime = Date.now();
        trajectoryPlayer.totalSteps = totalSteps;
        trajectoryPlayer.shotTeam = shotEntry.team;
        trajectoryPlayer.hogRemovedId = null;
        trajectoryPlayer.effectiveElapsed = 0;
        trajectoryPlayer._lastFrameTime = 0;
        trajectoryPlayer.collisionEvents = shotEntry.collisionEvents || null;
        trajectoryPlayer.collisionEventIdx = 0;
        trajectoryPlayer._frameScanIdx = 0;
        trajectoryPlayer._stoneLookup = null;

        // 4. 弹弓释放效果
        slingshotRelease = {
            anchorX: anchorX, anchorY: anchorY,
            pullX: launchStoneX, pullY: launchStoneY,
            startTime: Date.now(), duration: 250
        };

        // 5. 切换到回放阶段
        gameState.phase = 'replaying';
        isWaiting = true;
    }


    // ==================== AI Turn ====================

    function _executeAIShot() {
        if (!currentStone || isWaiting || !AI) return;

        var decision = AI.makeDecision(world.stones, gameState);

        currentStone.x = decision.stoneX;
        currentStone.y = decision.stoneY;

        var anchorX = CONFIG.WIDTH / 2;
        var anchorY = SLINGSHOT_ANCHOR_Y;
        var dx = anchorX - currentStone.x;
        var dy = anchorY - currentStone.y;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 10) dist = 50;

        var dirX = dx / dist;
        var dirY = dy / dist;

        var maxTan = Math.tan(60 * Math.PI / 180);
        if (Math.abs(dirX) > maxTan * Math.abs(dirY)) {
            dirX = Math.sign(dirX) * maxTan * Math.abs(dirY);
            var norm = Math.sqrt(dirX * dirX + dirY * dirY);
            dirX /= norm;
            dirY /= norm;
        }

        var power = Math.min(dist / SLINGSHOT_MAX_PULL * SLINGSHOT_MAX_SPEED, SLINGSHOT_MAX_SPEED);
        currentStone.applyImpulse(dirX, dirY, Math.max(power, CONFIG.MIN_POWER));

        slingshotRelease = {
            anchorX: anchorX,
            anchorY: anchorY,
            pullX: currentStone.x,
            pullY: currentStone.y,
            startTime: Date.now(),
            duration: 250
        };

        Effects.spawnLaunchParticles(currentStone.x, currentStone.y, dirX, dirY, power, gameState.currentTeam);

        gameState.phase = 'moving';
        isWaiting = true;
        isAITurn = false;
        checkStops();
    }

    function _clearAITimer() {
        if (aiTimerId) {
            clearTimeout(aiTimerId);
            aiTimerId = null;
        }
    }

    // Bind touch events
    if (typeof wx !== 'undefined') {
        wx.onTouchStart(onTouchStart);
        wx.onTouchMove(onTouchMove);
        wx.onTouchEnd(onTouchEnd);
    } else {
        canvas.addEventListener('touchstart', onTouchStart, { passive: false });
        canvas.addEventListener('touchmove', onTouchMove, { passive: false });
        canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    }

    // ==================== Trajectory Replay Helpers ====================

    /**
     * 根据精确模拟步数（浮点），从轨迹关键帧中插值更新所有冰壶位置
     * 使用缓存的帧索引实现 O(1) 单调前向搜索；
     * exactStep 为浮点数，确保插值因子连续滑动，消除帧率抖动导致的跳变
     */
    function _updateStonesFromTrajectory(exactStep) {
        var traj = trajectoryPlayer.trajectory;
        if (!traj || traj.length === 0) return;

        // 缓存帧索引单调递增扫描（替代每帧 O(n) 线性搜索）
        var flooredStep = Math.floor(exactStep);
        var idx = trajectoryPlayer._frameScanIdx;
        while (idx < traj.length - 1 && traj[idx + 1].t <= flooredStep) {
            idx++;
        }
        trajectoryPlayer._frameScanIdx = idx;

        var frameA = traj[idx];
        var frameB = traj[Math.min(idx + 1, traj.length - 1)];

        // ★ 关键修复：使用 exactStep（浮点）计算插值因子，而非整数步数
        //   范围 [0, 1]，连续滑动，产生亚像素级平滑过渡
        var range = frameB.t - frameA.t;
        var factor = range > 0 ? (exactStep - frameA.t) / range : 0;
        factor = Math.max(0, Math.min(1, factor));

        // 更新 world.stones 中每个冰壶的位置
        _applyTrajectoryFrame(frameA, frameB, factor);

        trajectoryPlayer.currentFrame = exactStep;
    }

    /**
     * 在两帧之间线性插值并更新所有冰壶的显示位置
     * 使用缓存的 stoneId→index 映射避免每帧 O(n²) ID 扫描
     */
    function _applyTrajectoryFrame(frameA, frameB, factor) {
        var stonesA = frameA.stones || [];
        var stonesB = frameB.stones || [];

        if (stonesA.length === 0) return;

        // 惰性构建 frameB 的 ID → index 查找表（首帧构建，后续帧复用）
        var lookup = trajectoryPlayer._stoneLookup;
        if (!lookup) {
            lookup = {};
            for (var k = 0; k < stonesB.length; k++) {
                lookup[stonesB[k].id] = k;
            }
            trajectoryPlayer._stoneLookup = lookup;
        } else {
            // 增量更新：frameB 可能新增石头（新增发射的那颗）
            for (var k = 0; k < stonesB.length; k++) {
                if (!(stonesB[k].id in lookup)) {
                    lookup[stonesB[k].id] = k;
                }
            }
        }

        // 按 ID 做插值（O(n) 总量，替代原来 O(n²)）
        for (var i = 0; i < stonesA.length; i++) {
            var sa = stonesA[i];
            var sbIdx = lookup[sa.id];
            var sb = (sbIdx !== undefined) ? stonesB[sbIdx] : sa;

            // 插值（归一化坐标 → 设备像素坐标）
            var nx = sa.x + (sb.x - sa.x) * factor;
            var ny = sa.y + (sb.y - sa.y) * factor;
            var px = nx * CONFIG.WIDTH;
            var py = ny * CONFIG.HEIGHT;

            // 更新 world.stones 中对应冰壶的位置
            var localStone = _findStoneById(sa.id);
            if (localStone) {
                localStone.x = px;
                localStone.y = py;
                localStone.removed = sa.removed;
                // 记录拖尾点
                if (!localStone.removed) {
                    var spd = Math.abs((sb.x - sa.x) + (sb.y - sa.y));
                    if (spd > 0.0003) {
                        localStone.trail.push({ x: px, y: py });
                        if (localStone.trail.length > 40) localStone.trail.shift();
                    }
                }
            }
        }
    }

    function _findStoneById(id) {
        for (var i = 0; i < world.stones.length; i++) {
            if (world.stones[i].id === id) return world.stones[i];
        }
        return null;
    }

    /**
     * 轨迹回放中按步数触发碰撞粒子（轻量、O(1) 按序消费事件）
     */
    function _emitCollisionParticles(currentStep) {
        var events = trajectoryPlayer.collisionEvents;
        var idx = trajectoryPlayer.collisionEventIdx;
        if (!events || idx >= events.length) return;

        // 批量发射所有 step <= currentStep 的碰撞事件
        var count = 0;
        while (idx < events.length && events[idx].step <= currentStep) {
            var evt = events[idx];
            var px = evt.x * CONFIG.WIDTH;
            var py = evt.y * CONFIG.HEIGHT;
            Effects.createCollisionParticles(px, py, evt.team);
            idx++;
            count++;
            // 防止同一帧发射过多粒子导致卡顿
            if (count >= 3) break;
        }
        trajectoryPlayer.collisionEventIdx = idx;
    }

    /**
     * 轨迹回放完成回调
     */
    function _onTrajectoryReplayComplete() {
        isWaiting = false;

        // 应用最终帧确保位置精确
        var finalFrame = trajectoryPlayer.trajectory[trajectoryPlayer.trajectory.length - 1];
        if (finalFrame && finalFrame.stones) {
            _applyTrajectoryFrame(finalFrame, finalFrame, 0);
        }

        // ★ 轨迹回放完成：清理所有冰壶的 trail 数据
        //   _applyTrajectoryFrame 在回放期间持续写入 trail，回放结束后
        //   冰壶已静止，trail 不再有视觉价值但会累积占满内存
        for (var ti = 0; ti < world.stones.length; ti++) {
            world.stones[ti].clearTrail();
        }

        // Hog 线移除的冰壶：触发特效并从 world 移除
        if (trajectoryPlayer._finalState) {
            for (var i = 0; i < trajectoryPlayer._finalState.length; i++) {
                var fs = trajectoryPlayer._finalState[i];
                if (fs.removed) {
                    var stone = _findStoneById(fs.id);
                    if (stone) {
                        Effects.spawnDeadStoneParticles(stone.x, stone.y);
                        var idx = world.stones.indexOf(stone);
                        if (idx !== -1) world.stones.splice(idx, 1);
                    }
                }
            }
        }

        // 切换到下一队伍
        gameState.currentTeam = gameState.currentTeam === 'red' ? 'blue' : 'red';

        if (gameState.remaining.red === 0 && gameState.remaining.blue === 0) {
            // 使用服务端最终状态快照中的冰壶做计分
            _endRoundWithServerState(trajectoryPlayer._finalState);
        } else {
            startTurn();
        }

        // 重置回放器
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        trajectoryPlayer._frameScanIdx = 0;
        trajectoryPlayer._stoneLookup = null;
    }

    /**
     * 使用服务端权威状态做计分（替代本地 Scoring.calculateScore）
     */
    function _endRoundWithServerState(finalState) {
        if (!finalState || finalState.length === 0) {
            endRound();
            return;
        }

        // 用 SharedPhysics 在虚拟坐标系下计分，保证与云端一致
        var result;
        if (SharedPhysics) {
            result = SharedPhysics.calculateScore(
                finalState.map(function(fs) {
                    return {
                        x: fs.x * SharedPhysics.CONFIG.WIDTH,
                        y: fs.y * SharedPhysics.CONFIG.HEIGHT,
                        team: fs.team,
                        removed: fs.removed
                    };
                })
            );
        } else {
            result = Scoring.calculateScore(world.stones);
        }

        gameState.scores.red += result.red;
        gameState.scores.blue += result.blue;

        if (result.red > 0 || result.blue > 0) {
            gameState.phase = 'post_round';

            // 找到得分冰壶的本地引用传给 RoundResult
            var scoringLocalStones = [];
            if (result.scoringStones) {
                for (var i = 0; i < result.scoringStones.length; i++) {
                    var ss = result.scoringStones[i];
                    var local = _findStoneById(ss.id);
                    if (local) scoringLocalStones.push(local);
                }
            }
            // 如果找不到本地引用，使用 world.stones 中匹配 team 的
            if (scoringLocalStones.length === 0 && (result.red > 0 || result.blue > 0)) {
                var winnerTeam = result.red > 0 ? 'red' : 'blue';
                for (var j = 0; j < world.stones.length; j++) {
                    if (world.stones[j].team === winnerTeam && !world.stones[j].removed) {
                        scoringLocalStones.push(world.stones[j]);
                    }
                }
            }

            if (result.red > 0) {
                RoundResult.start('red', result.red, scoringLocalStones);
            } else {
                RoundResult.start('blue', result.blue, scoringLocalStones);
            }
            gameState.phase = 'scoring';
        } else {
            _checkGameEnd();
        }
    }

    // ==================== Turn Management ====================
    function checkStops() {
        if (!isWaiting) return;

        // 轨迹回放模式由 trajectoryPlayer 管理，不走此函数
        if (trajectoryPlayer.active) return;

        if (world.allStopped()) {
            setTimeout(function() {
                endTurn();
            }, 500);
        } else {
            requestAnimationFrame(checkStops);
        }
    }

    function endTurn() {
        isWaiting = false;

        if (currentStone && currentStone.y >= CONFIG.HOG_LINE_Y) {
            Effects.spawnDeadStoneParticles(currentStone.x, currentStone.y);
            var idx = world.stones.indexOf(currentStone);
            if (idx !== -1) world.stones.splice(idx, 1);
        }

        // ★ 回合结束：清理已静止冰壶的 trail（update() 期间累积的轨迹已无视觉价值）
        for (var eti = 0; eti < world.stones.length; eti++) {
            if (world.stones[eti].isStopped()) {
                world.stones[eti].clearTrail();
            }
        }

        gameState.currentTeam = gameState.currentTeam === 'red' ? 'blue' : 'red';

        if (gameState.remaining.red === 0 && gameState.remaining.blue === 0) {
            endRound();
        } else {
            startTurn();
        }
    }

    function endRound() {
        var result = Scoring.calculateScore(world.stones);
        gameState.scores.red += result.red;
        gameState.scores.blue += result.blue;

        if (result.red > 0 || result.blue > 0) {
            gameState.phase = 'post_round';
            setTimeout(function() {
                if (result.red > 0) {
                    RoundResult.start('red', result.red, result.scoringStones);
                } else {
                    RoundResult.start('blue', result.blue, result.scoringStones);
                }
                gameState.phase = 'scoring';
            }, 2000);
        } else {
            _checkGameEnd();
        }
    }

    function _checkGameEnd() {
        if (gameState.round >= CONFIG.TOTAL_ROUNDS) {
            if (gameState.scores.red !== gameState.scores.blue) {
                _startVictory();
            } else {
                gameState.phase = 'game_over';
            }
        } else {
            gameState.round++;
            setTimeout(function() {
                resetRound();
            }, 1200);
        }
    }

    function _startVictory() {
        victoryPhase = true;
        victoryStartTime = Date.now();
        gameState.phase = 'victory';
    }

    function resetRound() {
        world.clearAll();
        gameState.remaining = { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM };
        gameState.currentTeam = gameState.round % 2 === 1 ? 'red' : 'blue';
        gameState.phase = 'aiming';
        startTurn();
    }

    function startTurn() {
        // Online: wait for opponent
        if (gameState.gameMode === 'online' && gameState.currentTeam !== gameState.myTeam) {
            gameState.phase = 'waiting_opponent';
            isAITurn = true;
            _clearAITimer();
            currentStone = null;
            return;
        }

        gameState.remaining[gameState.currentTeam]--;
        currentStone = world.createStone(CONFIG.WIDTH / 2, SLINGSHOT_ANCHOR_Y, gameState.currentTeam);
        gameState.phase = 'aiming';
        isAITurn = false;
        _clearAITimer();

        if (AI && gameState.gameMode === 'pve' && gameState.currentTeam === AI.getTeam()) {
            isAITurn = true;
            var decision = AI.makeDecision(world.stones, gameState);
            aiTimerId = setTimeout(function() {
                _executeAIShot();
            }, decision.delayMs);
        }
    }

    function restartGame() {
        world.clearAll();
        _clearAITimer();
        _stopOnlinePoll();
        gameState = {
            round: 1,
            currentTeam: 'red',
            phase: 'menu',
            menuSubPhase: 'mode',
            scores: { red: 0, blue: 0 },
            remaining: { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM },
            gameMode: 'pve',
            aiDifficulty: gameState.aiDifficulty || 'medium',
            quizEnabled: gameState.quizEnabled !== undefined ? gameState.quizEnabled : CONFIG.QUIZ_ENABLED,
            showQuiz: false,
            showRoomInput: false,
            quizQuestion: '',
            quizAnswer: 0,
            quizInput: '',
            quizFeedback: '',
            quizFeedbackTime: 0,
            onlinePhase: null,
            roomId: null,
            roomDocId: null,
            myTeam: null,
            opponentJoined: false,
            roomInput: '',
            showRoomInput: false
        };
        Effects.clearAll();
        slingshotRelease = null;
        shotCharging = null;
        victoryPhase = false;
        victoryStartTime = 0;
        isAITurn = false;
        lastShotParams = null;
        pendingShot = null;
        // 重置轨迹回放器
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        trajectoryPlayer.effectiveElapsed = 0;
        trajectoryPlayer._lastFrameTime = 0;
        trajectoryPlayer.collisionEvents = null;
        trajectoryPlayer.collisionEventIdx = 0;
        trajectoryPlayer._frameScanIdx = 0;
        trajectoryPlayer._stoneLookup = null;
        RoundResult.start('', 0, []);
        RoundResult.update();
    }

    // ==================== Game Loop ====================
    function gameLoop() {
        // 轨迹回放（在线模式服务端权威物理）
        if (trajectoryPlayer.active) {
            var now = Date.now();
            var frameDelta = Math.max(now - (trajectoryPlayer._lastFrameTime || trajectoryPlayer.startTime), 1);
            // 封顶 100ms，防止切后台回来后巨幅跳变
            if (frameDelta > 100) frameDelta = 16.67;
            trajectoryPlayer._lastFrameTime = now;

            trajectoryPlayer.effectiveElapsed += frameDelta;
            // ★ 关键修复：使用精确浮点步数 (exactStep) 替代 floor() 取整，
            //    消除帧率抖动导致的步数跳变和位置"瞬移"
            var exactStep = trajectoryPlayer.effectiveElapsed / 16.67;
            var flooredStep = Math.floor(exactStep);

            if (exactStep >= trajectoryPlayer.totalSteps) {
                // 回放完成
                trajectoryPlayer.active = false;
                _onTrajectoryReplayComplete();
            } else {
                _updateStonesFromTrajectory(exactStep);
                // 碰撞粒子使用整步数触发（碰撞事件记录在整数步）
                _emitCollisionParticles(flooredStep);
            }
        } else {
            // 非回放模式：processing 阶段不运行物理（等待服务端返回）
            if (gameState.phase !== 'processing') {
                world.step();
            }
        }

        Effects.updateEffects();
        Effects.updateLaunchParticles();

        if (victoryPhase) {
            var elapsed = Date.now() - victoryStartTime;
            var includeFireworks = elapsed < 2200;
            var includeConfetti = elapsed < 5000;
            Effects.updateVictoryCelebration(includeFireworks, includeConfetti);

            if (elapsed > 3500 && gameState.phase === 'victory') {
                gameState.phase = 'game_over';
            }

            if (elapsed > 5000) {
                victoryPhase = false;
            }
        }

        if (gameState.phase === 'scoring' && RoundResult.isActive()) {
            if (RoundResult.update()) {
                if (gameState.round >= CONFIG.TOTAL_ROUNDS) {
                    _checkGameEnd();
                } else {
                    gameState.round++;
                    resetRound();
                }
            }
        }

        // Render
        ctx.clearRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
        Rink.drawCachedIceSurface(ctx);

        // ---- Slingshot ----
        // 木柱：游戏阶段始终可见；皮筋：按阶段独立控制末端坐标
        var hideSlingshotPhases = ['menu','game_over','scoring','post_round','victory'];
        var anchorX = CONFIG.WIDTH / 2;
        var anchorY = SLINGSHOT_ANCHOR_Y;
        var isReleaseActive = slingshotRelease && ((Date.now() - slingshotRelease.startTime) / slingshotRelease.duration < 1);

        if (hideSlingshotPhases.indexOf(gameState.phase) === -1) {
            // 固定木柱 — 全程常驻
            Slingshot.drawProngs(ctx, 1);

            // 橡皮筋 — 末端坐标按阶段分支
            if (gameState.phase === 'aiming') {
                var sx = currentStone ? currentStone.x : anchorX;
                var sy = currentStone ? currentStone.y : anchorY;
                Slingshot.drawBands(ctx, sx, sy, 1, true, gameState.currentTeam);
            } else if (gameState.phase === 'processing' && shotCharging) {
                // 在线蓄力阶段：皮筋保持拉伸在发射位置，不立即回弹
                Slingshot.drawBands(ctx, shotCharging.stoneX, shotCharging.stoneY, 1, false, gameState.currentTeam);
            } else if (isReleaseActive) {
                // 释放回弹动画：皮筋末端从发射点缓动退回锚点（弹性收缩）
                var srElapsed = Date.now() - slingshotRelease.startTime;
                var srProgress = Math.min(srElapsed / slingshotRelease.duration, 1);
                var easeOut = 1 - Math.pow(1 - srProgress, 3);
                var animX = slingshotRelease.pullX + (slingshotRelease.anchorX - slingshotRelease.pullX) * easeOut;
                var animY = slingshotRelease.pullY + (slingshotRelease.anchorY - slingshotRelease.pullY) * easeOut;
                var fadeAlpha = 1 - srProgress;
                Slingshot.drawBands(ctx, animX, animY, fadeAlpha, false, gameState.currentTeam);
            } else {
                // 静止态：皮筋自然松弛，末端位于锚点
                Slingshot.drawBands(ctx, anchorX, anchorY, 1, false, gameState.currentTeam);
            }
        }

        // 释放动画结束后清除
        if (slingshotRelease && !isReleaseActive) {
            slingshotRelease = null;
        }

        // ---- 在线蓄力动画：能量环 + 石头颤动 (仅 processing 阶段) ----
        if (gameState.phase === 'processing' && shotCharging) {
            var chargeElapsed = Date.now() - shotCharging.startTime;
            var cx = shotCharging.stoneX;
            var cy = shotCharging.stoneY;
            var teamColor = shotCharging.team === 'red' ? 'rgba(255,68,68,' : 'rgba(68,136,255,';

            // 能量环：3 个同心圆环分别以不同速度旋转，制造"充能"视觉
            ctx.save();
            var ringRadii = [28, 38, 48];
            var ringSpeeds = [0.12, -0.08, 0.06];
            var ringWidths = [2.5, 2.0, 1.5];
            var ringAlphas = [0.7, 0.5, 0.3];
            for (var ri = 0; ri < 3; ri++) {
                var angle = chargeElapsed * ringSpeeds[ri] * 0.001;
                // 旋转：用 clip 模拟部分圆弧（不完整圆环更显动感）
                var gapAngle = 0.8; // 圆环缺口弧度
                ctx.beginPath();
                ctx.arc(cx, cy, ringRadii[ri], angle, angle + Math.PI * 2 - gapAngle);
                ctx.strokeStyle = teamColor + ringAlphas[ri] + ')';
                ctx.lineWidth = ringWidths[ri];
                ctx.shadowColor = shotCharging.team === 'red' ? 'rgba(255,100,100,0.6)' : 'rgba(100,180,255,0.6)';
                ctx.shadowBlur = 10;
                ctx.stroke();
            }
            ctx.restore();

            // 石头颤动：非累积偏移，基于时间正/余弦，每帧效果一致
            if (currentStone) {
                currentStone.x = shotCharging.stoneX + Math.sin(chargeElapsed / 25) * 1.5;
                currentStone.y = shotCharging.stoneY + Math.cos(chargeElapsed / 31) * 1.5;
            }
        }

        world.stones.forEach(function(s) { StoneRender.drawTrail(ctx, s); });

        world.stones.forEach(function(s) {
            var isAiming = s === currentStone && gameState.phase === 'aiming';
            StoneRender.drawStone(ctx, s, isAiming);
        });

        if (gameState.phase === 'scoring' && RoundResult.isActive()) {
            world.stones.forEach(function(s) {
                if (!RoundResult.isScoringStone(s)) {
                    ctx.save();
                    ctx.globalAlpha = 0.55;
                    ctx.fillStyle = '#1a1a2e';
                    ctx.beginPath();
                    ctx.arc(s.x, s.y, s.radius + 1, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
            });
        }

        Effects.drawEffects(ctx);
        Effects.drawLaunchParticles(ctx);

        if (gameState.phase === 'victory' || (gameState.phase === 'game_over' && victoryPhase)) {
            Effects.drawVictoryCelebration(ctx);
        }

        if (gameState.phase === 'scoring' && RoundResult.isActive()) {
            RoundResult.draw(ctx);
        }

        UI.drawUI(ctx, gameState, victoryStartTime);

        // 将离屏游戏画布一次性缩放到物理屏幕（letterbox 居中）
        _blitToScreen();

        requestAnimationFrame(gameLoop);
    }

    // ==================== Startup ====================
    try {
        Rink.getCachedIceSurface();
    } catch(e) {
        console.warn('[Startup] Ice cache failed:', e);
    }

    // Auto-join from share link (safe wrapper)
    try {
        if (Room && Room.isCloudReady()) {
            var sharedRoomId = Room.parseRoomIdFromLaunch();
            if (sharedRoomId) {
                console.log('[Online] From share link, roomId:', sharedRoomId);
                setTimeout(function() {
                    _joinRoomWithId(sharedRoomId);
                }, 800);
            }
        }
    } catch(e) {
        console.warn('[Startup] Share link check failed:', e);
    }

    gameLoop();

})();
