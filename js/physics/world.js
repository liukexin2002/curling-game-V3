/**
 * PhysicsWorld - 物理世界管理类
 * 管理所有冰壶实体，负责物理模拟步进和碰撞检测。
 * 依赖：CurlingConfig.CONFIG, CurlingStone, CurlingEffects
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;
    var Stone = global.CurlingStone;
    var Effects = global.CurlingEffects;

    class PhysicsWorld {
        constructor() {
            /** @type {Stone[]} 场景中所有冰壶的数组 */
            this.stones = [];
            /** @type {number} 下一个冰壶的 ID 计数器 */
            this.nextId = 0;
        }

        /**
         * 创建一个新的冰壶并添加到物理世界
         * @param {number} x - 初始 X 坐标
         * @param {number} y - 初始 Y 坐标
         * @param {string} team - 所属队伍
         * @returns {Stone} 新创建的冰壶实例
         */
        createStone(x, y, team) {
            var stone = new Stone(this.nextId++, x, y, team);
            this.stones.push(stone);
            return stone;
        }

        /** 清除物理世界中所有冰壶 */
        clearAll() {
            this.stones = [];
        }

        /**
         * 物理模拟步进 - 每帧调用一次
         * 先更新所有冰壶位置，再检测碰撞
         */
        step() {
            this.stones.forEach(function(s) { s.update(); });
            this.checkCollisions();
        }

        /**
         * 碰撞检测与响应（圆形-圆形碰撞，O(n²)）
         */
        checkCollisions() {
            for (var i = 0; i < this.stones.length; i++) {
                for (var j = i + 1; j < this.stones.length; j++) {
                    var s1 = this.stones[i];
                    var s2 = this.stones[j];
                    if (s1.removed || s2.removed) continue;

                    var dx = s2.x - s1.x;
                    var dy = s2.y - s1.y;
                    var dist = Math.sqrt(dx * dx + dy * dy);
                    var minDist = s1.radius + s2.radius;

                    if (dist < minDist && dist > 0) {
                        // 位置修正 - 分离重叠
                        var overlap = minDist - dist;
                        var nx = dx / dist;
                        var ny = dy / dist;

                        s1.x -= nx * overlap * 0.5;
                        s1.y -= ny * overlap * 0.5;
                        s2.x += nx * overlap * 0.5;
                        s2.y += ny * overlap * 0.5;

                        // 相对速度沿法线的分量
                        var dvx = s2.vx - s1.vx;
                        var dvy = s2.vy - s1.vy;
                        var velAlongNormal = dvx * nx + dvy * ny;

                        if (velAlongNormal > 0) continue;

                        // 冲量计算
                        var impulse = -(1 + CONFIG.STONE_BOUNCE) * velAlongNormal / 2;

                        s1.vx -= impulse * nx;
                        s1.vy -= impulse * ny;
                        s2.vx += impulse * nx;
                        s2.vy += impulse * ny;

                        // 碰撞粒子特效
                        Effects.createCollisionParticles((s1.x + s2.x) / 2, (s1.y + s2.y) / 2, s1.team);
                    }
                }
            }
        }

        /**
         * 判断物理世界中所有冰壶是否都已静止
         * @returns {boolean}
         */
        allStopped() {
            return this.stones.length > 0 && this.stones.every(function(s) { return s.isStopped(); });
        }
    }

    global.CurlingPhysicsWorld = PhysicsWorld;

})(typeof globalThis !== 'undefined' ? globalThis : window);
