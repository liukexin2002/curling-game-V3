/**
 * Ice Curling Battle - Game Main Logic
 * State management, input handling, turn management, game loop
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

    // ==================== Canvas Init ====================
    var canvas = (typeof globalThis !== 'undefined' && globalThis.__wxCanvas)
        ? globalThis.__wxCanvas
        : document.getElementById('game-canvas');
    var ctx = (typeof globalThis !== 'undefined' && globalThis.__wxCtx)
        ? globalThis.__wxCtx
        : canvas.getContext('2d');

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
    // 轨迹回放器（在线模式服务端权威物理）
    var trajectoryPlayer = {
        active: false,
        trajectory: null,       // trajectory array from server (normalized coords)
        currentFrame: 0,        // current keyframe index
        startTime: 0,           // Date.now() when replay started
        totalSteps: 0,          // total simulation steps
        shotTeam: null,         // the team that made this shot
        hogRemovedId: null      // id of stone removed by hog line (for effects)
    };

    // ==================== Input Handling ====================
    function onTouchStart(e) {
        // Quiz popup
        if (gameState.showQuiz) {
            var qTouch = e.touches[0];
            var action = UI.hitTestQuizButton(qTouch.clientX, qTouch.clientY);
            if (action) _handleQuizAction(action);
            return;
        }
        // Room input popup
        if (gameState.showRoomInput) {
            var t = e.touches[0];
            touchStart = { x: t.clientX, y: t.clientY };
            return;
        }
        // Menu phase
        if (gameState.phase === 'menu') {
            var t = e.touches[0];
            touchStart = { x: t.clientX, y: t.clientY };
            return;
        }
        // AI turn
        if (isAITurn) return;
        // Online: not my turn
        if (gameState.gameMode === 'online' && gameState.myTeam !== gameState.currentTeam) return;
        if (gameState.phase !== 'aiming' || isWaiting) return;
        var touch = e.touches[0];
        touchStart = { x: touch.clientX, y: touch.clientY };
    }

    function onTouchMove(e) {
        if (gameState.showQuiz || gameState.showRoomInput || gameState.phase === 'menu' || isAITurn) return;
        if (!touchStart || gameState.phase !== 'aiming') return;
        var touch = e.touches[0];

        var anchorX = CONFIG.WIDTH / 2;
        var anchorY = SLINGSHOT_ANCHOR_Y;

        if (touch.clientY <= anchorY) {
            aimData = null;
            return;
        }

        var dx = touch.clientX - anchorX;
        var dy = touch.clientY - anchorY;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (currentStone) {
            if (dist > SLINGSHOT_MAX_PULL) {
                currentStone.x = anchorX + dx / dist * SLINGSHOT_MAX_PULL;
                currentStone.y = anchorY + dy / dist * SLINGSHOT_MAX_PULL;
            } else {
                currentStone.x = touch.clientX;
                currentStone.y = touch.clientY;
            }
        }

        aimData = {
            startX: touchStart.x,
            startY: touchStart.y,
            currentX: touch.clientX,
            currentY: touch.clientY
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
        victoryPhase = false;
        victoryStartTime = 0;
        isAITurn = false;
        lastShotParams = null;
        pendingShot = null;
        // 重置轨迹回放器
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        currentStone = null;
        aimData = null;
        touchStart = null;
        // 重置轨迹回放器
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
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
        isAITurn = false;
        currentStone = null;
        aimData = null;
        touchStart = null;
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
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
        isAITurn = false;
        currentStone = null;
        aimData = null;
        touchStart = null;
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        _clearAITimer();
        startTurn();
    }

    // ==================== Online Room ====================

    function _startOnlineFlow(type) {
        if (!Room || !Room.isCloudReady()) {
            if (Room) {
                Room.initCloud(function(ok) {
                    if (ok) _startOnlineFlow(type);
                    else _showMessage('Cloud init failed. Check network.');
                });
            }
            return;
        }

        if (type === 'create') {
            _createOnlineRoom();
        } else if (type === 'join') {
            gameState.showRoomInput = true;
            gameState.roomInput = '';
            gameState.phase = 'menu';
            gameState.menuSubPhase = 'mode';
        }
    }

    function _createOnlineRoom() {
        Room.createRoom(function(err, roomData) {
            if (err) {
                console.error('[Online] Create room failed:', err);
                _showMessage('Failed to create room. Please retry.');
                return;
            }

            gameState.roomId = roomData.roomId;
            gameState.roomDocId = roomData._id;
            gameState.myTeam = 'red';
            gameState.onlinePhase = 'waiting';
            gameState.opponentJoined = false;
            lastSyncTimestamp = 0;

            Room.shareRoom(roomData.roomId);
            _startOnlinePoll();
        });
    }

    function _joinRoomWithId(roomId) {
        if (!roomId || roomId.length !== 6) {
            _showMessage('Please enter a 6-digit room code.');
            return;
        }

        Room.joinRoom(roomId, function(err, roomData) {
            if (err) {
                console.error('[Online] Join room failed:', err);
                _showMessage('Join failed: ' + (err.message || 'Room not found or full'));
                return;
            }

            gameState.roomId = roomData.roomId;
            gameState.roomDocId = roomData._id;
            gameState.onlinePhase = 'playing';
            gameState.opponentJoined = true;
            lastSyncTimestamp = 0;

            var pid = Room.getPlayerId();
            if (roomData.players.red && roomData.players.blue) {
                gameState.myTeam = roomData.players.red.id === pid ? 'red' : 'blue';
            } else {
                gameState.myTeam = 'blue';
            }

            _startOnlinePlay();
        });
    }

    function _startOnlinePlay() {
        gameState.gameMode = 'online';
        gameState.round = 1;
        gameState.currentTeam = 'red';
        gameState.phase = 'aiming';
        gameState.scores = { red: 0, blue: 0 };
        gameState.remaining = { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM };
        gameState.opponentJoined = true;
        gameState.onlinePhase = 'playing';
        gameState.menuSubPhase = null;
        gameState.showRoomInput = false;
        gameState.quizEnabled = false;
        world.clearAll();
        Effects.clearAll();
        victoryPhase = false;
        victoryStartTime = 0;
        slingshotRelease = null;
        isAITurn = false;
        currentStone = null;
        aimData = null;
        touchStart = null;
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        _clearAITimer();

        _startOnlinePoll();
        startTurn();
    }

    function _startOnlinePoll() {
        _stopOnlinePoll();

        function poll() {
            if (!gameState.roomDocId || (gameState.gameMode !== 'online' && gameState.onlinePhase !== 'waiting')) return;

            Room.pollRoomState(gameState.roomDocId, lastSyncTimestamp, function(err, result) {
                if (err) {
                    console.warn('[Online] Poll failed:', err);
                    onlinePollTimer = setTimeout(poll, CONFIG.ONLINE_POLL_INTERVAL);
                    return;
                }

                if (gameState.onlinePhase === 'waiting') {
                    if (result.newStatus === 'playing') {
                        gameState.opponentJoined = true;
                        gameState.onlinePhase = 'playing';
                        _startOnlinePlay();
                        return;
                    }
                }

                if (gameState.onlinePhase === 'playing' && result.newShot) {
                    var shot = result.newShot;
                    if (shot.team !== gameState.myTeam) {
                        _handleOpponentShot(shot);
                        lastSyncTimestamp = shot.timestamp;
                    }
                }

                if (gameState.gameMode === 'online' || gameState.onlinePhase === 'waiting') {
                    onlinePollTimer = setTimeout(poll, CONFIG.ONLINE_POLL_INTERVAL);
                }
            });
        }

        onlinePollTimer = setTimeout(poll, 500);
    }

    function _stopOnlinePoll() {
        if (onlinePollTimer) {
            clearTimeout(onlinePollTimer);
            onlinePollTimer = null;
        }
    }

    function _handleOpponentShot(shot) {
        if (!shot || !shot.shotData) return;

        console.log('[Online] Received opponent shot:', shot.team, 'round:', shot.round,
            'hasTrajectory:', !!shot.trajectory);

        if (currentStone && gameState.currentTeam === gameState.myTeam) {
            return;
        }

        gameState.currentTeam = shot.team;
        gameState.remaining[shot.team]--;

        var sd = shot.shotData;
        var sx = parseFloat(sd.stoneX) * CONFIG.WIDTH || CONFIG.WIDTH / 2;
        var sy = parseFloat(sd.stoneY) * CONFIG.HEIGHT || SLINGSHOT_ANCHOR_Y;

        // 优先使用服务端轨迹回放
        if (shot.trajectory && shot.trajectory.length > 0) {
            _startTrajectoryReplay(shot, CONFIG.WIDTH / 2, SLINGSHOT_ANCHOR_Y, sx, sy);
            return;
        }

        // 降级：旧版无轨迹数据，使用本地物理模拟
        console.warn('[Online] Shot has no trajectory, using local physics fallback');
        currentStone = world.createStone(sx, sy, shot.team);
        currentStone.applyImpulse(sd.dirX, sd.dirY, sd.power);
        slingshotRelease = {
            anchorX: CONFIG.WIDTH / 2,
            anchorY: SLINGSHOT_ANCHOR_Y,
            pullX: sx,
            pullY: sy,
            startTime: Date.now(),
            duration: 250
        };
        Effects.spawnLaunchParticles(sx, sy, sd.dirX, sd.dirY, sd.power, shot.team);
        gameState.phase = 'moving';
        isWaiting = true;
        checkStops();
    }

    function _uploadMyShot(shotData) {
        if (!gameState.roomDocId || gameState.gameMode !== 'online') return;

        Room.uploadShot(gameState.roomDocId, {
            team: gameState.myTeam,
            round: gameState.round,
            stoneIndex: CONFIG.STONES_PER_TEAM - gameState.remaining[gameState.myTeam],
            dirX: shotData.dirX,
            dirY: shotData.dirY,
            power: shotData.power,
            stoneX: (shotData.stoneX / CONFIG.WIDTH).toFixed(6),   // 归一化为比例，跨设备一致
            stoneY: (shotData.stoneY / CONFIG.HEIGHT).toFixed(6)
        }, function(err) {
            if (err) console.warn('[Online] Upload shot failed:', err);
            else lastSyncTimestamp = Date.now();
        });
    }

    function _handleRoomInputTap(touch) {
        if (!touch) return;
        var tx = touch.x, ty = touch.y;
        var w = CONFIG.WIDTH, h = CONFIG.HEIGHT;

        var popW = 280, popH = 360;
        var popX = (w - popW) / 2, popY = (h - popH) / 2 - 30;

        // Close button
        var closeX = popX + popW - 34, closeY = popY + 8, closeS = 26;
        if (tx >= closeX && tx <= closeX + closeS && ty >= closeY && ty <= closeY + closeS) {
            gameState.showRoomInput = false;
            gameState.roomInput = '';
            return;
        }

        var btnW = 60, btnH = 44, gap = 8;
        var gridLeft = popX + (popW - (btnW * 3 + gap * 2)) / 2;
        var gridTop = popY + 148;

        // Digit grid 3x3
        var digits = [['1','2','3'],['4','5','6'],['7','8','9']];
        for (var r = 0; r < 3; r++) {
            for (var c = 0; c < 3; c++) {
                var bx = gridLeft + c * (btnW + gap);
                var by = gridTop + r * (btnH + gap);
                if (tx >= bx && tx <= bx + btnW && ty >= by && ty <= by + btnH) {
                    if (gameState.roomInput.length < 6) {
                        gameState.roomInput += digits[r][c];
                    }
                    return;
                }
            }
        }

        var row4Y = gridTop + 3 * (btnH + gap);
        // Backspace
        if (tx >= gridLeft && tx <= gridLeft + btnW && ty >= row4Y && ty <= row4Y + btnH) {
            gameState.roomInput = gameState.roomInput.slice(0, -1);
            return;
        }
        // Zero
        var zeroX = gridLeft + btnW + gap;
        if (tx >= zeroX && tx <= zeroX + btnW && ty >= row4Y && ty <= row4Y + btnH) {
            if (gameState.roomInput.length < 6) {
                gameState.roomInput += '0';
            }
            return;
        }
        // Confirm
        var confX = gridLeft + (btnW + gap) * 2;
        if (tx >= confX && tx <= confX + btnW && ty >= row4Y && ty <= row4Y + btnH) {
            if (gameState.roomInput.length === 6) {
                gameState.showRoomInput = false;
                _joinRoomWithId(gameState.roomInput);
            }
            return;
        }

        // Big join button
        var bigBtnW = 160, bigBtnH = 42;
        var bigBtnX = popX + (popW - bigBtnW) / 2, bigBtnY = popY + popH - 52;
        if (tx >= bigBtnX && tx <= bigBtnX + bigBtnW &&
            ty >= bigBtnY && ty <= bigBtnY + bigBtnH) {
            if (gameState.roomInput.length === 6) {
                gameState.showRoomInput = false;
                _joinRoomWithId(gameState.roomInput);
            }
            return;
        }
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

        // 弹弓回弹动画
        slingshotRelease = {
            anchorX: anchorX, anchorY: anchorY,
            pullX: stoneX, pullY: stoneY,
            startTime: Date.now(), duration: 250
        };

        Effects.spawnLaunchParticles(stoneX, stoneY, dirX, dirY, power, gameState.currentTeam);

        if (gameState.gameMode === 'online') {
            // 在线模式：调用云端权威物理模拟
            _callCloudAndReplay(lastShotParams, anchorX, anchorY, stoneX, stoneY);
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
     * 在线模式：调用云函数 → 获取轨迹 → 回放
     */
    function _callCloudAndReplay(shotParams, anchorX, anchorY, stoneX, stoneY) {
        if (!Room || !gameState.roomDocId) return;

        gameState.phase = 'processing';
        console.log('[Online] Calling cloud simulateShot...');

        var normalizedStoneX = shotParams.stoneX / CONFIG.WIDTH;
        var normalizedStoneY = shotParams.stoneY / CONFIG.HEIGHT;

        Room.callSimulateShot(gameState.roomDocId, {
            dirX: shotParams.dirX,
            dirY: shotParams.dirY,
            power: shotParams.power,
            stoneX: parseFloat(normalizedStoneX.toFixed(6)),
            stoneY: parseFloat(normalizedStoneY.toFixed(6)),
            team: gameState.myTeam,
            round: gameState.round,
            stoneIndex: CONFIG.STONES_PER_TEAM - gameState.remaining[gameState.myTeam]
        }, Room.getPlayerId(), function(err, result) {
            if (err) {
                console.error('[Online] Cloud simulateShot failed:', err);
                // 降级：使用本地物理（兜底方案）
                currentStone.applyImpulse(shotParams.dirX, shotParams.dirY, shotParams.power);
                gameState.phase = 'moving';
                isWaiting = true;
                checkStops();
                // 同时尝试旧的 uploadShot 方式同步
                _uploadMyShotLegacy(shotParams);
                return;
            }

            console.log('[Online] Cloud simulation done, meta:', result.meta);
            lastSyncTimestamp = Date.now();

            // 启动轨迹回放
            var shotEntry = result.shotEntry;
            if (shotEntry && shotEntry.trajectory) {
                _startTrajectoryReplay(shotEntry, anchorX, anchorY, stoneX, stoneY);
            }
        });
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

    function _uploadMyShot(shotData) {
        // 在线模式已改为云函数处理，此函数保留兼容旧逻辑
        if (!gameState.roomDocId || gameState.gameMode !== 'online') return;
        _uploadMyShotLegacy(shotData);
    }

    function _uploadMyShotLegacy(shotData) {
        if (!gameState.roomDocId || gameState.gameMode !== 'online') return;

        Room.uploadShot(gameState.roomDocId, {
            team: gameState.myTeam,
            round: gameState.round,
            stoneIndex: CONFIG.STONES_PER_TEAM - gameState.remaining[gameState.myTeam],
            dirX: shotData.dirX,
            dirY: shotData.dirY,
            power: shotData.power,
            stoneX: (shotData.stoneX / CONFIG.WIDTH).toFixed(6),
            stoneY: (shotData.stoneY / CONFIG.HEIGHT).toFixed(6)
        }, function(err) {
            if (err) console.warn('[Online] Upload shot failed:', err);
            else lastSyncTimestamp = Date.now();
        });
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
     * 根据当前模拟步数，从轨迹关键帧中插值更新所有冰壶位置
     */
    function _updateStonesFromTrajectory(currentStep) {
        var traj = trajectoryPlayer.trajectory;
        if (!traj || traj.length === 0) return;

        // 找到 currentStep 所在的两个关键帧
        var frameA = traj[0];
        var frameB = traj[traj.length - 1];

        for (var i = 0; i < traj.length - 1; i++) {
            if (currentStep >= traj[i].t && currentStep <= traj[i + 1].t) {
                frameA = traj[i];
                frameB = traj[i + 1];
                break;
            }
        }

        // 插值因子
        var range = frameB.t - frameA.t;
        var factor = range > 0 ? (currentStep - frameA.t) / range : 0;
        factor = Math.max(0, Math.min(1, factor));

        // 更新 world.stones 中每个冰壶的位置
        _applyTrajectoryFrame(frameA, frameB, factor);

        trajectoryPlayer.currentFrame = currentStep;
    }

    /**
     * 在两帧之间线性插值并更新所有冰壶的显示位置
     */
    function _applyTrajectoryFrame(frameA, frameB, factor) {
        var stonesA = frameA.stones || [];
        var stonesB = frameB.stones || [];

        if (stonesA.length === 0) return;

        // 按 ID 做插值
        for (var i = 0; i < stonesA.length; i++) {
            var sa = stonesA[i];
            // 在 B 帧中找到相同 ID 的冰壶
            var sb = null;
            for (var j = 0; j < stonesB.length; j++) {
                if (stonesB[j].id === sa.id) { sb = stonesB[j]; break; }
            }
            if (!sb) sb = sa;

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
     * 轨迹回放完成回调
     */
    function _onTrajectoryReplayComplete() {
        isWaiting = false;

        // 应用最终帧确保位置精确
        var finalFrame = trajectoryPlayer.trajectory[trajectoryPlayer.trajectory.length - 1];
        if (finalFrame && finalFrame.stones) {
            _applyTrajectoryFrame(finalFrame, finalFrame, 0);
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
        victoryPhase = false;
        victoryStartTime = 0;
        isAITurn = false;
        lastShotParams = null;
        pendingShot = null;
        // 重置轨迹回放器
        trajectoryPlayer.active = false;
        trajectoryPlayer.trajectory = null;
        trajectoryPlayer._finalState = null;
        RoundResult.start('', 0, []);
        RoundResult.update();
    }

    // ==================== Game Loop ====================
    function gameLoop() {
        // 轨迹回放（在线模式服务端权威物理）
        if (trajectoryPlayer.active) {
            var tpElapsed = Date.now() - trajectoryPlayer.startTime;
            // 每步 = 16.67ms（固定 60fps 模拟步长）
            var currentStep = Math.floor(tpElapsed / 16.67);

            if (currentStep >= trajectoryPlayer.totalSteps) {
                // 回放完成
                trajectoryPlayer.active = false;
                _onTrajectoryReplayComplete();
            } else {
                _updateStonesFromTrajectory(currentStep);
            }
        } else {
            // 仅非回放模式运行本地物理
            world.step();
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
