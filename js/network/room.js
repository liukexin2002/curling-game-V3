/**
 * 冰壶对战 - 房间网络模块
 * 负责房间创建、加入、状态同步，基于微信云开发数据库
 * 依赖：wx.cloud
 */
(function(global) {
    'use strict';

    /** Safely get cloud env ID (lazy, in case CONFIG not yet available) */
    function _getEnvId() {
        try {
            if (global.CurlingConfig && global.CurlingConfig.CONFIG) {
                return global.CurlingConfig.CONFIG.CLOUD_ENV_ID;
            }
        } catch(e) {}
        return 'cloud1-d6gueyu3bf5b062ba'; // fallback
    }

    /** 是否云开发可用 */
    var _cloudReady = false;

    /** 当前玩家唯一ID */
    var _playerId = '';

    /**
     * 生成玩家唯一ID（基于时间戳+随机数）
     */
    function _genPlayerId() {
        return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6);
    }

    /**
     * 生成6位房间号
     */
    function _genRoomId() {
        var code = '';
        for (var i = 0; i < 6; i++) {
            code += Math.floor(Math.random() * 10);
        }
        return code;
    }

    /**
     * 获取或生成玩家ID
     */
    function getPlayerId() {
        if (!_playerId) {
            // 尝试从本地缓存读取
            try {
                if (typeof wx !== 'undefined' && wx.getStorageSync) {
                    _playerId = wx.getStorageSync('curling_player_id') || '';
                }
            } catch(e) {}
            if (!_playerId) {
                _playerId = _genPlayerId();
                try {
                    if (typeof wx !== 'undefined' && wx.setStorageSync) {
                        wx.setStorageSync('curling_player_id', _playerId);
                    }
                } catch(e) {}
            }
        }
        return _playerId;
    }

    /**
     * 初始化云开发
     */
    function initCloud(callback) {
        if (_cloudReady) {
            if (callback) callback(true);
            return;
        }

        if (typeof wx === 'undefined' || !wx.cloud) {
            console.warn('[Room] wx.cloud 不可用，在线模式已禁用');
            if (callback) callback(false);
            return;
        }

        try {
            var envId = _getEnvId();
            wx.cloud.init({ env: envId });
            _cloudReady = true;
            console.log('[Room] Cloud init OK, env:', envId);
            if (callback) callback(true);
        } catch(e) {
            console.error('[Room] 云开发初始化失败:', e);
            if (callback) callback(false);
        }
    }

    /** 云开发是否就绪 */
    function isCloudReady() { return _cloudReady; }

    // ==================== 房间操作 ====================

    /**
     * 创建房间
     * @param {Function} callback - function(err, roomData)
     */
    function createRoom(callback) {
        if (!_cloudReady) {
            callback(new Error('云开发未就绪'));
            return;
        }

        var pid = getPlayerId();
        var roomId = _genRoomId();
        var db = wx.cloud.database();
        var roomData = {
            roomId: roomId,
            status: 'waiting',
            createdAt: Date.now(),
            players: {
                red: { id: pid, joinedAt: Date.now() },
                blue: {}
            },
            gameState: {
                round: 1,
                currentTeam: 'red',
                scores: { red: 0, blue: 0 },
                remaining: { red: 5, blue: 5 },
                phase: 'aiming',
                pendingShot: null,
                lastUpdate: Date.now()
            },
            shotLog: []
        };

        db.collection('rooms').add({ data: roomData })
            .then(function(res) {
                console.log('[Room] 房间创建成功:', roomId);
                callback(null, { _id: res._id, roomId: roomId, players: roomData.players });
            })
            .catch(function(err) {
                console.error('[Room] 创建房间失败:', err);
                callback(err);
            });
    }

    /**
     * 通过房间号加入房间
     * @param {string} roomId - 6位房间号
     * @param {Function} callback - function(err, roomData)
     */
    function joinRoom(roomId, callback) {
        if (!_cloudReady) {
            callback(new Error('云开发未就绪'));
            return;
        }

        var pid = getPlayerId();
        var db = wx.cloud.database();

        // 1. 查找房间
        db.collection('rooms').where({ roomId: roomId, status: 'waiting' }).get()
            .then(function(res) {
                if (res.data.length === 0) {
                    callback(new Error('房间不存在或已满'));
                    return;
                }

                var room = res.data[0];

                // 2. 检查是否是自己创建的房间
                if (room.players.red && room.players.red.id === pid) {
                    callback(null, { _id: room._id, roomId: room.roomId, players: room.players });
                    return;
                }

                // 3. 如果蓝队未分配，则加入为蓝队
                var updateData = {};
                if (!room.players.blue || !room.players.blue.id) {
                    updateData['players.blue'] = { id: pid, joinedAt: Date.now() };
                } else if (room.players.blue.id !== pid) {
                    callback(new Error('房间已满员'));
                    return;
                }

                // 4. 加入或重连
                if (Object.keys(updateData).length > 0) {
                    updateData.status = 'playing';
                    updateData['gameState.lastUpdate'] = Date.now();

                    db.collection('rooms').doc(room._id).update({ data: updateData })
                        .then(function() {
                            console.log('[Room] 加入房间成功:', roomId);
                            var finalPlayers = {
                                red: room.players.red,
                                blue: updateData['players.blue'] || room.players.blue
                            };
                            callback(null, { _id: room._id, roomId: room.roomId, players: finalPlayers });
                        })
                        .catch(function(err) {
                            console.error('[Room] 更新房间失败:', err);
                            callback(err);
                        });
                } else {
                    callback(null, { _id: room._id, roomId: room.roomId, players: room.players });
                }
            })
            .catch(function(err) {
                console.error('[Room] 查找房间失败:', err);
                callback(err);
            });
    }

    /**
     * 轮询房间状态变化
     * @param {string} roomDocId - 房间的 _id
     * @param {number} lastKnownUpdate - 上次已知更新时间
     * @param {Function} callback - function(err, changes)
     *   changes: { statusChanged, newStatus, newShot, roomData }
     */
    function pollRoomState(roomDocId, lastKnownUpdate, callback) {
        if (!_cloudReady) {
            callback(new Error('云开发未就绪'));
            return;
        }

        var db = wx.cloud.database();
        db.collection('rooms').doc(roomDocId).get()
            .then(function(res) {
                var room = res.data;
                var result = {
                    statusChanged: false,
                    newStatus: room.status,
                    newShot: null,
                    gameState: room.gameState
                };

                // 检测是否有新的投壶
                if (room.shotLog && room.shotLog.length > 0) {
                    var lastShot = room.shotLog[room.shotLog.length - 1];
                    if (lastShot.timestamp > lastKnownUpdate) {
                        result.newShot = lastShot;
                    }
                }

                // 检测状态是否变化
                if (room.gameState.lastUpdate !== lastKnownUpdate) {
                    result.statusChanged = true;
                }

                // 检测对手是否加入
                if (room.status === 'playing' && room.players.blue && room.players.red) {
                    result.statusChanged = true;
                    result.newStatus = 'playing';
                }

                callback(null, result);
            })
            .catch(function(err) {
                console.error('[Room] 轮询失败:', err);
                callback(err);
            });
    }

    /**
     * 上传投壶数据
     * @param {string} roomDocId - 房间的 _id
     * @param {object} shotData - { team, round, stoneIndex, dirX, dirY, power, stoneX, stoneY }
     * @param {Function} callback - function(err)
     */
    function uploadShot(roomDocId, shotData, callback) {
        if (!_cloudReady) {
            callback(new Error('云开发未就绪'));
            return;
        }

        var db = wx.cloud.database();
        var shotEntry = {
            team: shotData.team,
            round: shotData.round,
            stoneIndex: shotData.stoneIndex,
            shotData: {
                dirX: shotData.dirX,
                dirY: shotData.dirY,
                power: shotData.power,
                stoneX: shotData.stoneX,
                stoneY: shotData.stoneY
            },
            timestamp: Date.now()
        };

        // 使用 push 追加到 shotLog 数组
        db.collection('rooms').doc(roomDocId).update({
            data: {
                shotLog: db.command.push([shotEntry]),
                'gameState.lastUpdate': Date.now()
            }
        }).then(function() {
            console.log('[Room] 投壶数据已上传');
            if (callback) callback(null);
        }).catch(function(err) {
            console.error('[Room] 上传投壶失败:', err);
            if (callback) callback(err);
        });
    }

    /**
     * 更新完整游戏状态到云端
     */
    function updateGameState(roomDocId, gsUpdate, callback) {
        if (!_cloudReady) return;

        var db = wx.cloud.database();
        db.collection('rooms').doc(roomDocId).update({
            data: {
                gameState: gsUpdate,
                'gameState.lastUpdate': Date.now()
            }
        }).then(function() {
            if (callback) callback(null);
        }).catch(function(err) {
            console.error('[Room] 更新游戏状态失败:', err);
            if (callback) callback(err);
        });
    }

    /**
     * 调用云端权威物理模拟（在线对战核心同步接口）
     * @param {string} roomDocId - 房间的 _id
     * @param {object} shotData - { dirX, dirY, power, stoneX, stoneY, team, round, stoneIndex }
     * @param {string} playerId - 调用方玩家 ID
     * @param {Function} callback - function(err, result)
     *   result: { trajectory, finalState, scoring, meta }
     */
    function callSimulateShot(roomDocId, shotData, playerId, callback) {
        if (!_cloudReady) {
            callback(new Error('云开发未就绪'));
            return;
        }

        wx.cloud.callFunction({
            name: 'simulateShot',
            data: {
                roomDocId: roomDocId,
                shotData: shotData,
                playerId: playerId
            },
            success: function(res) {
                if (res.result && res.result.success) {
                    callback(null, res.result);
                } else {
                    callback(new Error((res.result && res.result.error) || '云函数返回失败'));
                }
            },
            fail: function(err) {
                console.error('[Room] callSimulateShot 失败:', err);
                callback(err);
            }
        });
    }

    /**
     * 清理房间（游戏结束或离开时）
     */
    function finishRoom(roomDocId, callback) {
        if (!_cloudReady) {
            if (callback) callback(null);
            return;
        }

        var db = wx.cloud.database();
        db.collection('rooms').doc(roomDocId).update({
            data: { status: 'finished' }
        }).then(function() {
            console.log('[Room] 房间已标记为结束');
            if (callback) callback(null);
        }).catch(function(err) {
            console.error('[Room] 标记房间结束失败:', err);
            if (callback) callback(err);
        });
    }

    // ==================== 分享 ====================

    /**
     * 分享房间给好友
     * @param {string} roomId - 6位房间号
     */
    function shareRoom(roomId) {
        if (typeof wx === 'undefined' || !wx.shareAppMessage) {
            console.warn('[Room] 分享功能不可用（非微信环境）');
            return;
        }

        wx.shareAppMessage({
            title: '冰壶对战 - 快来和我一起玩！🏒',
            imageUrl: '',
            query: 'roomId=' + roomId
        });
    }

    /**
     * 从启动参数中解析房间号
     */
    function parseRoomIdFromLaunch() {
        if (typeof wx === 'undefined' || !wx.getLaunchOptionsSync) {
            return null;
        }

        try {
            var launchOptions = wx.getLaunchOptionsSync();
            if (launchOptions.query && launchOptions.query.roomId) {
                return launchOptions.query.roomId;
            }
        } catch(e) {
            console.warn('[Room] 解析启动参数失败:', e);
        }
        return null;
    }

    // ==================== 导出 ====================

    global.CurlingRoom = {
        initCloud: initCloud,
        isCloudReady: isCloudReady,
        getPlayerId: getPlayerId,
        createRoom: createRoom,
        joinRoom: joinRoom,
        pollRoomState: pollRoomState,
        uploadShot: uploadShot,
        updateGameState: updateGameState,
        callSimulateShot: callSimulateShot,
        finishRoom: finishRoom,
        shareRoom: shareRoom,
        parseRoomIdFromLaunch: parseRoomIdFromLaunch
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
