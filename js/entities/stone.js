/**
 * Stone - 冰壶实体类
 * 封装冰壶的物理状态（位置、速度、角度）和行为（更新、碰撞响应）。
 * 依赖：CurlingConfig.CONFIG
 */
(function(global) {
    'use strict';

    var CONFIG = global.CurlingConfig.CONFIG;

    class Stone {
        /**
         * 创建一个冰壶实例
         * @param {number} id - 冰壶唯一标识符
         * @param {number} x - 初始 X 坐标（像素）
         * @param {number} y - 初始 Y 坐标（像素）
         * @param {string} team - 所属队伍，'red'（红队）或 'blue'（蓝队）
         */
        constructor(id, x, y, team) {
            this.id = id;
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.radius = CONFIG.STONE_RADIUS;
            this.team = team;
            this.angle = 0;
            this.angularVelocity = 0;
            this.removed = false;
            this.trail = [];
        }

        /**
         * 物理更新 - 每帧调用
         */
        update() {
            if (this.removed) return;

            // 位置更新（欧拉积分）
            this.x += this.vx;
            this.y += this.vy;
            this.angle += this.angularVelocity;

            // 摩擦衰减
            this.vx *= CONFIG.FRICTION;
            this.vy *= CONFIG.FRICTION;
            this.angularVelocity *= 0.98;

            // 低速急刹：速度低于阈值时额外衰减，加快末尾停车
            let speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            if (speed < CONFIG.LOW_SPEED_THRESHOLD && speed > 0.01) {
                this.vx *= CONFIG.FRICTION_LOW;
                this.vy *= CONFIG.FRICTION_LOW;
                speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            }

            // 轨迹记录
            if (speed > 0.3) {
                this.trail.push({ x: this.x, y: this.y });
                if (this.trail.length > 40) this.trail.shift();
            }

            // 边界碰撞检测与响应
            const r = this.radius;
            if (this.x - r < 0) { this.x = r; this.vx = Math.abs(this.vx) * CONFIG.WALL_BOUNCE; }
            if (this.x + r > CONFIG.WIDTH) { this.x = CONFIG.WIDTH - r; this.vx = -Math.abs(this.vx) * CONFIG.WALL_BOUNCE; }
            if (this.y - r < 0) { this.y = r; this.vy = Math.abs(this.vy) * CONFIG.WALL_BOUNCE; }
            if (this.y + r > CONFIG.HEIGHT) { this.y = CONFIG.HEIGHT - r; this.vy = -Math.abs(this.vy) * CONFIG.WALL_BOUNCE; }
        }

        /**
         * 施加冲量 - 发射冰壶
         * @param {number} dirX - 方向向量 X 分量（归一化）
         * @param {number} dirY - 方向向量 Y 分量（归一化）
         * @param {number} power - 投掷力度
         */
        applyImpulse(dirX, dirY, power) {
            this.vx += dirX * power;
            this.vy += dirY * power;
            // 确定性角速度（基于投掷参数哈希，无随机数，保证跨设备一致）
            this.angularVelocity = ((this.id * 7 + dirX * 13 + dirY * 17 + power * 23) % 30 - 15) / 100 * 0.15;
        }

        /** 获取冰壶当前速度大小 */
        getSpeed() {
            return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        }

        /** 判断冰壶是否已静止 */
        isStopped() {
            return this.getSpeed() < CONFIG.STOP_THRESHOLD;
        }

        /** 获取冰壶当前位置 */
        getPosition() {
            return { x: this.x, y: this.y };
        }

        /** 将冰壶标记为已移除 */
        remove() {
            this.removed = true;
        }

        /** 清空轨迹数据（释放内存，用于回合/投壶结束后的清理） */
        clearTrail() {
            this.trail = [];
        }
    }

    global.CurlingStone = Stone;

})(typeof globalThis !== 'undefined' ? globalThis : window);
