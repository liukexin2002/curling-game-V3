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

        // 2. 检查是否为新回合：如果客户端传入的 round 大于快照中的 round，说明上一回合已结束，应清空场地
        var currentSnapshot = room.gameStateSnapshot || {};
        var storedRound = currentSnapshot.round || 1;
        var isNewRound = shotData.round > storedRound;

        // 3. 获取场上已有冰壶（新回合则清空，否则从快照中读取）
        var existingStones = [];
        if (!isNewRound && currentSnapshot.stones) {
            existingStones = currentSnapshot.stones;
        }

        // 4. 执行权威物理模拟
        var result = simulateShot({
            shotData: shotData,
            existingStones: existingStones
        });

        // 5. 构建投壶记录（shotData 直接复用，避免冗余拷贝）
        var shotEntry = {
            team: shotData.team,
            round: shotData.round,
            stoneIndex: shotData.stoneIndex,
            shotData: shotData,
            trajectory: result.trajectory,
            collisionEvents: result.collisionEvents,
            finalState: result.finalState,
            scoring: result.scoring,
            timestamp: Date.now()
        };

        // 6. 更新游戏状态快照
        var curRemaining = currentSnapshot.remaining || { red: 5, blue: 5 };
        var updatedRemaining = { red: curRemaining.red, blue: curRemaining.blue };
        updatedRemaining[shotData.team] = Math.max(0, (updatedRemaining[shotData.team] || 5) - 1);

        // 双方都用完了 → 完整计分
        var curScores = currentSnapshot.scores || { red: 0, blue: 0 };
        var newScores = { red: curScores.red, blue: curScores.blue };
        var isRoundEnd = (updatedRemaining.red === 0 && updatedRemaining.blue === 0);
        if (isRoundEnd) {
            newScores.red += result.scoring.red;
            newScores.blue += result.scoring.blue;
        }

        var nextTeam = shotData.team === 'red' ? 'blue' : 'red';
        var newRound = shotData.round;

        var gameStateSnapshot = {
            stones: result.finalState,
            scores: newScores,
            round: newRound,
            currentTeam: nextTeam,
            remaining: updatedRemaining,
            phase: isRoundEnd ? 'round_end' : 'aiming',
            lastUpdate: Date.now()
        };

        // 回合结束时清空场地数据，确保下一回合从空白状态开始
        if (isRoundEnd) {
            gameStateSnapshot.stones = [];
            gameStateSnapshot.remaining = { red: 5, blue: 5 };
            gameStateSnapshot.round = newRound + 1;
        }

        // 6. 原子写入数据库（latestShot 只存最新一次，避免 shotLog 数组无限增长突破 1MB 限制）
        await db.collection('rooms').doc(roomDocId).update({
            data: {
                latestShot: shotEntry,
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
