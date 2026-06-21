/**
 * 计分系统模块
 * 基于冰壶到大本营中心距离的得分计算。
 * 依赖：CurlingConfig.CONFIG
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;

    /**
     * 冰壶计分算法
     * 遵循真实冰壶计分规则：
     *   1. 只计算在大本营内的冰壶
     *   2. 按照距离中心从近到远排序
     *   3. 距离中心最近的冰壶所属队伍为本局得分方
     *   4. 该队伍中所有比对方最近冰壶更靠近中心的冰壶都计分
     *   5. 一局中只有一支队伍能得分
     *
     * @param {Stone[]} stones - 场上所有冰壶的数组
     * @returns {{red: number, blue: number}} 本局得分对象
     */
    function calculateScore(stones) {
        var cx = CONFIG.HOUSE_CENTER_X;
        var cy = CONFIG.HOUSE_CENTER_Y;

        // 筛选大本营内的冰壶并计算距离
        var inHouse = stones.filter(function(s) { return !s.removed; }).map(function(s) {
            var dx = s.x - cx;
            var dy = s.y - cy;
            var dist = Math.sqrt(dx * dx + dy * dy);
            return { stone: s, distance: dist };
        })
        .filter(function(item) { return item.distance < CONFIG.HOUSE_RINGS[2]; })
        .sort(function(a, b) { return a.distance - b.distance; });

        if (inHouse.length === 0) return { red: 0, blue: 0, scoringStones: [] };

        var winner = inHouse[0].stone.team;
        var score = 0;
        var scoringStones = [];
        for (var i = 0; i < inHouse.length; i++) {
            if (inHouse[i].stone.team === winner) {
                score++;
                scoringStones.push(inHouse[i].stone);
            } else {
                break;
            }
        }

        var result = { red: 0, blue: 0, scoringStones: scoringStones };
        result[winner] = score;
        return result;
    }

    global.CurlingScoring = {
        calculateScore: calculateScore
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
