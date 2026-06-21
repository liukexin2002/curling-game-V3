/**
 * 云函数：simulateShot
 * 权威物理模拟 —— 接收发射参数 + 当前场上状态，运行完整模拟，返回轨迹 + 最终状态 + 计分
 *
 * 调用方式：客户端 → wx.cloud.callFunction({ name: 'simulateShot', data: { ... } })
 */

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 加载共享物理引擎
const { simulateShot, calculateScore, toNormalized, fromNormalized } = require('./shared-physics');

/**
 * 云函数入口
 * @param {Object} event
 *   event.roomDocId  - 房间的 _id
 *   event.shotData   - { dirX, dirY, power, stoneX, stoneY, team, round, stoneIndex }
 *                     其中 stoneX/stoneY 为归一化坐标 (0~1)
 *   event.playerId   - 调用方玩家 ID
 */
exports.main = async (event, context) => {
    const { roomDocId, shotData, playerId } = event;

    if (!roomDocId || !shotData) {
        return { success: false, error: 'Missing required params: roomDocId, shotData' };
    }

    try {
        // 1. 读取当前房间状态
        const roomRes = await db.collection('rooms').doc(roomDocId).get();
        const room = roomRes.data;

        if (!room) {
            return { success: false, error: 'Room not found' };
        }

        // 2. 获取场上已有冰壶（从 gameStateSnapshot 中读取）
        var existingStones = [];
        if (room.gameStateSnapshot && room.gameStateSnapshot.stones) {
            existingStones = room.gameStateSnapshot.stones;
        }

        // 3. 执行权威物理模拟
        var result = simulateShot({
            shotData: shotData,
            existingStones: existingStones
        });

        // 4. 构建投壶记录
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
            trajectory: result.trajectory,
            finalState: result.finalState,
            scoring: result.scoring,
            timestamp: Date.now()
        };

        // 5. 更新游戏状态快照
        var currentSnapshot = room.gameStateSnapshot || {};
        var updatedRemaining = Object.assign({}, currentSnapshot.remaining || { red: 5, blue: 5 });
        updatedRemaining[shotData.team] = Math.max(0, (updatedRemaining[shotData.team] || 5) - 1);

        // 双方都用完了 → 完整计分
        var newScores = Object.assign({}, currentSnapshot.scores || { red: 0, blue: 0 });
        var isRoundEnd = (updatedRemaining.red === 0 && updatedRemaining.blue === 0);
        if (isRoundEnd) {
            newScores.red += result.scoring.red;
            newScores.blue += result.scoring.blue;
        }

        var nextTeam = shotData.team === 'red' ? 'blue' : 'red';

        var gameStateSnapshot = {
            stones: result.finalState,
            scores: newScores,
            round: currentSnapshot.round || 1,
            currentTeam: nextTeam,
            remaining: updatedRemaining,
            phase: isRoundEnd ? 'round_end' : 'aiming',
            lastUpdate: Date.now()
        };

        // 6. 原子写入数据库
        await db.collection('rooms').doc(roomDocId).update({
            data: {
                shotLog: db.command.push([shotEntry]),
                gameStateSnapshot: gameStateSnapshot
            }
        });

        // 7. 返回结果给调用方
        return {
            success: true,
            shotEntry: shotEntry,
            gameStateSnapshot: gameStateSnapshot,
            meta: result.meta
        };

    } catch (err) {
        console.error('[simulateShot] Error:', err);
        return {
            success: false,
            error: err.message || 'Unknown error'
        };
    }
};
