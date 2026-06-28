/**
 * 在线对战管理器模块
 * 职责：管理在线对战的完整生命周期——房间创建/加入、状态轮询、对手投壶处理、
 *       投壶数据上传、云端物理模拟调用。所有函数通过传入的 state/environment
 *       对象访问游戏状态，与 main.js 解耦。
 *
 * 依赖：CurlingConfig.CONFIG, CurlingRoom（全局）, SharedPhysics（全局）
 * 导出：OnlineManager { create, join, startPoll, stopPoll, handleOpponentShot,
 *                       uploadShot, uploadShotLegacy, callCloudAndReplay,
 *                       handleRoomInputTap }
 *
 * 使用方式：main.js 通过 OnlineManager 调用各方法，传入 state 对象：
 *   state = { gs, world, currentStone, trajectoryPlayer, slingshotRelease,
 *             lastSyncTimestamp, onlinePollTimer, isWaiting, ... }
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var SLINGSHOT_ANCHOR_Y = global.CurlingConfig.SLINGSHOT_ANCHOR_Y;
    var SLINGSHOT_MAX_SPEED = global.CurlingConfig.SLINGSHOT_MAX_SPEED;

    // ==================== 房间创建与加入 ====================

    /** 验证云开发就绪后执行在线流程 */
    function _startOnlineFlow(state, type, showMessageFn) {
        var Room = global.CurlingRoom;
        if (!Room || !Room.isCloudReady()) {
            if (Room) {
                Room.initCloud(function(ok) {
                    if (ok) _startOnlineFlow(state, type, showMessageFn);
                    else showMessageFn('Cloud init failed. Check network.');
                });
            }
            return;
        }

        if (type === 'create') {
            createRoom(state, showMessageFn);
        } else if (type === 'join') {
            state.gs.showRoomInput = true;
            state.gs.roomInput = '';
            state.gs.phase = 'menu';
            state.gs.menuSubPhase = 'mode';
        }
    }

    /** 创建在线房间 */
    function createRoom(state, showMessageFn) {
        var Room = global.CurlingRoom;
        Room.createRoom(function(err, roomData) {
            if (err) {
                console.error('[Online] Create room failed:', err);
                showMessageFn('Failed to create room. Please retry.');
                return;
            }

            state.gs.roomId = roomData.roomId;
            state.gs.roomDocId = roomData._id;
            state.gs.myTeam = 'red';
            state.gs.onlinePhase = 'waiting';
            state.gs.opponentJoined = false;
            state.lastSyncTimestamp = 0;

            Room.shareRoom(roomData.roomId);
            startPoll(state);
        });
    }

    /** 加入已有房间 */
    function joinRoom(state, roomId, showMessageFn) {
        if (!roomId || roomId.length !== 6) {
            showMessageFn('Please enter a 6-digit room code.');
            return;
        }

        var Room = global.CurlingRoom;
        Room.joinRoom(roomId, function(err, roomData) {
            if (err) {
                console.error('[Online] Join room failed:', err);
                showMessageFn('Join failed: ' + (err.message || 'Room not found or full'));
                return;
            }

            state.gs.roomId = roomData.roomId;
            state.gs.roomDocId = roomData._id;
            state.gs.onlinePhase = 'playing';
            state.gs.opponentJoined = true;
            state.lastSyncTimestamp = 0;

            var pid = Room.getPlayerId();
            if (roomData.players.red && roomData.players.blue) {
                state.gs.myTeam = roomData.players.red.id === pid ? 'red' : 'blue';
            } else {
                state.gs.myTeam = 'blue';
            }

            _startOnlinePlay(state);
        });
    }

    /** 开始在线对战（初始化回合状态） */
    function _startOnlinePlay(state) {
        state.gs.gameMode = 'online';
        state.gs.round = 1;
        state.gs.currentTeam = 'red';
        state.gs.phase = 'aiming';
        state.gs.scores = { red: 0, blue: 0 };
        state.gs.remaining = { red: CONFIG.STONES_PER_TEAM, blue: CONFIG.STONES_PER_TEAM };
        state.gs.opponentJoined = true;
        state.gs.onlinePhase = 'playing';
        state.gs.menuSubPhase = null;
        state.gs.showRoomInput = false;
        state.gs.quizEnabled = false;

        var world = state.world;
        if (world) world.clearAll();

        // 通知 main.js 重置非 state 变量（由调用方处理）
        if (state.onStartPlay) state.onStartPlay();
        startPoll(state);
    }

    // ==================== 状态轮询 ====================

    /**
     * 根据当前游戏状态动态计算轮询间隔
     * 策略：
     *   - waiting_opponent / replaying 阶段：快速轮询 (200ms)，尽快获取对手动作
     *   - 超过 5 秒无事件：空闲轮询 (2000ms)，减少资源消耗
     *   - 其他情况：常规轮询 (500ms)
     */
    function _getPollInterval(state) {
        var gs = state.gs;
        var now = Date.now();
        var lastEvent = state.lastPollEventTime || 0;
        var idleTime = now - lastEvent;

        // 快速轮询：等待对手投壶 或 轨迹回放中（可能紧接着有新事件）
        if (gs.phase === 'waiting_opponent' || gs.phase === 'replaying') {
            return CONFIG.ONLINE_POLL_FAST_INTERVAL;
        }

        // 空闲轮询：超过 5 秒没有任何事件
        if (idleTime > 5000) {
            return CONFIG.ONLINE_POLL_IDLE_INTERVAL;
        }

        // 常规轮询
        return CONFIG.ONLINE_POLL_NORMAL_INTERVAL;
    }

    /** 开始轮询对手状态 */
    function startPoll(state) {
        stopPoll(state);
        state.lastPollEventTime = 0;  // 初始化事件时间戳

        function poll() {
            var gs = state.gs;
            if (!gs.roomDocId || (gs.gameMode !== 'online' && gs.onlinePhase !== 'waiting')) return;

            var Room = global.CurlingRoom;
            Room.pollRoomState(gs.roomDocId, state.lastSyncTimestamp, function(err, result) {
                if (err) {
                    console.warn('[Online] Poll failed:', err);
                    state.onlinePollTimer = setTimeout(poll, CONFIG.ONLINE_POLL_INTERVAL);
                    return;
                }

                var hasEvent = false;

                // 等待阶段：对手加入后自动开始游戏
                if (gs.onlinePhase === 'waiting') {
                    if (result.newStatus === 'playing') {
                        hasEvent = true;
                        gs.opponentJoined = true;
                        gs.onlinePhase = 'playing';
                        _startOnlinePlay(state);
                        return;
                    }
                }

                // 对战阶段：处理对手新投壶
                if (gs.onlinePhase === 'playing' && result.newShot) {
                    var shot = result.newShot;
                    if (shot.team !== gs.myTeam) {
                        hasEvent = true;
                        handleOpponentShot(state, shot);
                        state.lastSyncTimestamp = shot.timestamp;
                    }
                }

                if (hasEvent) {
                    state.lastPollEventTime = Date.now();
                }

                if (gs.gameMode === 'online' || gs.onlinePhase === 'waiting') {
                    var interval = _getPollInterval(state);
                    state.onlinePollTimer = setTimeout(poll, interval);
                }
            });
        }

        state.onlinePollTimer = setTimeout(poll, 200);  // 首次轮询 200ms，快速响应对手动作
    }

    /** 停止轮询 */
    function stopPoll(state) {
        if (state.onlinePollTimer) {
            clearTimeout(state.onlinePollTimer);
            state.onlinePollTimer = null;
        }
    }

    // ==================== 对手投壶处理 ====================

    /**
     * 处理对手的投壶数据
     * @param {object} state - 游戏状态容器
     * @param {object} shot - 对手投壶记录
     */
    function handleOpponentShot(state, shot) {
        if (!shot || !shot.shotData) return;

        console.log('[Online] Received opponent shot:', shot.team, 'round:', shot.round,
            'hasTrajectory:', !!shot.trajectory);

        var gs = state.gs;

        // 如果当前正在等待自己回合，忽略（防止重复处理）
        if (state.currentStone && gs.currentTeam === gs.myTeam) {
            return;
        }

        gs.currentTeam = shot.team;
        gs.remaining[shot.team]--;

        var sd = shot.shotData;
        var sx = sd.stoneX * CONFIG.WIDTH || CONFIG.WIDTH / 2;
        var sy = sd.stoneY * CONFIG.HEIGHT || SLINGSHOT_ANCHOR_Y;

        // 优先使用服务端轨迹回放
        if (shot.trajectory && shot.trajectory.length > 0) {
            if (state.startTrajectoryReplay) {
                state.startTrajectoryReplay(shot, CONFIG.WIDTH / 2, SLINGSHOT_ANCHOR_Y, sx, sy);
            }
            return;
        }

        // 降级：旧版无轨迹数据，使用本地物理模拟
        console.warn('[Online] Shot has no trajectory, using local physics fallback');
        var world = state.world;
        var currentStone = world.createStone(sx, sy, shot.team);
        state.currentStone = currentStone;
        currentStone.applyImpulse(sd.dirX, sd.dirY, sd.power);

        state.slingshotRelease = {
            anchorX: CONFIG.WIDTH / 2,
            anchorY: SLINGSHOT_ANCHOR_Y,
            pullX: sx,
            pullY: sy,
            startTime: Date.now(),
            duration: 250
        };

        // 发射粒子特效
        var Effects = global.CurlingEffects;
        if (Effects) Effects.spawnLaunchParticles(sx, sy, sd.dirX, sd.dirY, sd.power, shot.team);

        gs.phase = 'moving';
        state.isWaiting = true;
        // 通知 main.js 启动停止检测轮询
        if (state.onOpponentFallbackShot) state.onOpponentFallbackShot();
    }

    // ==================== 投壶上传 ====================

    /**
     * 上传我的投壶数据（旧版兼容接口）
     * 新版已改为云函数处理，此函数保留兼容旧逻辑
     */
    function uploadShot(state, shotData) {
        if (!state.gs.roomDocId || state.gs.gameMode !== 'online') return;
        uploadShotLegacy(state, shotData);
    }

    /** 旧版投壶上传（直接写数据库） */
    function uploadShotLegacy(state, shotData) {
        if (!state.gs.roomDocId || state.gs.gameMode !== 'online') return;

        var Room = global.CurlingRoom;
        Room.uploadShot(state.gs.roomDocId, {
            team: state.gs.myTeam,
            round: state.gs.round,
            stoneIndex: CONFIG.STONES_PER_TEAM - state.gs.remaining[state.gs.myTeam],
            dirX: shotData.dirX,
            dirY: shotData.dirY,
            power: shotData.power,
            stoneX: (shotData.stoneX / CONFIG.WIDTH).toFixed(6),
            stoneY: (shotData.stoneY / CONFIG.HEIGHT).toFixed(6)
        }, function(err) {
            if (err) console.warn('[Online] Upload shot failed:', err);
            else state.lastSyncTimestamp = Date.now();
        });
    }

    /**
     * 调用云端权威物理模拟（用于发射自己的冰壶）
     * @param {object} state - 游戏状态容器
     * @param {object} shotParams - { dirX, dirY, power, stoneX, stoneY }
     * @param {number} anchorX - 弹弓锚点 X
     * @param {number} anchorY - 弹弓锚点 Y
     * @param {number} stoneX - 发射位置 X
     * @param {number} stoneY - 发射位置 Y
     */
    function callCloudAndReplay(state, shotParams, anchorX, anchorY, stoneX, stoneY) {
        var Room = global.CurlingRoom;
        if (!Room || !state.gs.roomDocId) return;

        var gs = state.gs;
        gs.phase = 'processing';
        console.log('[Online] Calling cloud simulateShot...');

        // 归一化坐标直接计算，省去 parseFloat(toFixed(6)) 的冗余转换
        var stoneXN = shotParams.stoneX / CONFIG.WIDTH;
        var stoneYN = shotParams.stoneY / CONFIG.HEIGHT;

        Room.callSimulateShot(gs.roomDocId, {
            dirX: shotParams.dirX,
            dirY: shotParams.dirY,
            power: shotParams.power,
            stoneX: stoneXN,
            stoneY: stoneYN,
            team: gs.myTeam,
            round: gs.round,
            stoneIndex: CONFIG.STONES_PER_TEAM - gs.remaining[gs.myTeam]
        }, Room.getPlayerId(), function(err, result) {
            // 清除蓄力状态（无论成功/失败，都需要结束蓄力动画）
            state.shotCharging = null;

            if (err) {
                console.error('[Online] Cloud simulateShot failed:', err);
                // 降级：触发橡皮筋回弹 + 本地物理
                state.slingshotRelease = {
                    anchorX: anchorX, anchorY: anchorY,
                    pullX: stoneX, pullY: stoneY,
                    startTime: Date.now(), duration: 250
                };
                var currentStone = state.currentStone;
                if (currentStone) {
                    currentStone.applyImpulse(shotParams.dirX, shotParams.dirY, shotParams.power);
                }
                gs.phase = 'moving';
                state.isWaiting = true;
                uploadShotLegacy(state, shotParams);
                return;
            }

            console.log('[Online] Cloud simulation done, meta:', result.meta);
            state.lastSyncTimestamp = Date.now();

            var shotEntry = result.shotEntry;
            if (shotEntry && shotEntry.trajectory && state.startTrajectoryReplay) {
                state.startTrajectoryReplay(shotEntry, anchorX, anchorY, stoneX, stoneY);
            }
        });
    }

    // ==================== 房间号输入面板触摸处理 ====================

    /**
     * 处理房间号输入弹窗的触摸点击
     * @param {object} state - 游戏状态容器
     * @param {{x: number, y: number}} touch - 触摸坐标
     * @param {function} joinFn - 加入房间的回调函数 joinRoomWithId(roomId)
     */
    function handleRoomInputTap(state, touch, joinFn) {
        if (!touch) return;
        var tx = touch.x, ty = touch.y;
        var w = CONFIG.WIDTH, h = CONFIG.HEIGHT;
        var gs = state.gs;

        var popW = 280, popH = 360;
        var popX = (w - popW) / 2, popY = (h - popH) / 2 - 30;

        // Close button
        var closeX = popX + popW - 34, closeY = popY + 8, closeS = 26;
        if (tx >= closeX && tx <= closeX + closeS && ty >= closeY && ty <= closeY + closeS) {
            gs.showRoomInput = false;
            gs.roomInput = '';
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
                    if (gs.roomInput.length < 6) {
                        gs.roomInput += digits[r][c];
                    }
                    return;
                }
            }
        }

        var row4Y = gridTop + 3 * (btnH + gap);
        // Backspace
        if (tx >= gridLeft && tx <= gridLeft + btnW && ty >= row4Y && ty <= row4Y + btnH) {
            gs.roomInput = gs.roomInput.slice(0, -1);
            return;
        }
        // Zero
        var zeroX = gridLeft + btnW + gap;
        if (tx >= zeroX && tx <= zeroX + btnW && ty >= row4Y && ty <= row4Y + btnH) {
            if (gs.roomInput.length < 6) {
                gs.roomInput += '0';
            }
            return;
        }
        // Confirm
        var confX = gridLeft + (btnW + gap) * 2;
        if (tx >= confX && tx <= confX + btnW && ty >= row4Y && ty <= row4Y + btnH) {
            if (gs.roomInput.length === 6) {
                gs.showRoomInput = false;
                if (joinFn) joinFn(gs.roomInput);
            }
            return;
        }

        // Big join button
        var bigBtnW = 160, bigBtnH = 42;
        var bigBtnX = popX + (popW - bigBtnW) / 2, bigBtnY = popY + popH - 52;
        if (tx >= bigBtnX && tx <= bigBtnX + bigBtnW &&
            ty >= bigBtnY && ty <= bigBtnY + bigBtnH) {
            if (gs.roomInput.length === 6) {
                gs.showRoomInput = false;
                if (joinFn) joinFn(gs.roomInput);
            }
            return;
        }
    }

    // ==================== 导出 ====================

    global.OnlineManager = {
        /** 启动在线流程入口，自动判断 create/join */
        startOnlineFlow: _startOnlineFlow,
        /** 创建房间 */
        createRoom: createRoom,
        /** 加入房间 */
        joinRoom: joinRoom,
        /** 开始状态轮询 */
        startPoll: startPoll,
        /** 停止状态轮询 */
        stopPoll: stopPoll,
        /** 处理对手投壶 */
        handleOpponentShot: handleOpponentShot,
        /** 上传投壶（兼容旧版接口） */
        uploadShot: uploadShot,
        /** 旧版投壶上传 */
        uploadShotLegacy: uploadShotLegacy,
        /** 调用云端物理模拟 */
        callCloudAndReplay: callCloudAndReplay,
        /** 处理房间号输入面板触摸 */
        handleRoomInputTap: handleRoomInputTap,
        /** 开始在线对战（初始化回合） */
        startOnlinePlay: _startOnlinePlay
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
