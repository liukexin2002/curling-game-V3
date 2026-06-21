/**
 * 游戏全局配置模块
 * 集中管理所有可调参数，方便统一调优。
 * 依赖：无
 */
(function(global) {
    'use strict';

    // 动态获取屏幕尺寸（微信小游戏通过 game.js 传入全局变量）
    var _screenW = (typeof globalThis !== 'undefined' && globalThis.__wxScreenWidth) ? globalThis.__wxScreenWidth : 375;
    var _screenH = (typeof globalThis !== 'undefined' && globalThis.__wxScreenHeight) ? globalThis.__wxScreenHeight : 667;
    // 状态栏高度（微信小游戏传入，浏览器默认为 0）
    var _statusBarH = (typeof globalThis !== 'undefined' && globalThis.__wxStatusBarHeight) ? globalThis.__wxStatusBarHeight : 0;

    // 根据屏幕高度动态计算场地纵坐标，确保发球位置始终在手机底部中央
    const _houseCenterY = Math.round(_screenH * 0.22);
    const _startLineY  = _screenH - 90;
    const _backLineY    = _houseCenterY - 60;
    // 外圈半径 72，调整圆心使外圈顶部与底线相切
    const _realHouseCenterY = _backLineY + 72;
    const _hogLineY     = Math.round(_houseCenterY + (_startLineY - _houseCenterY) * 0.45);

    const CONFIG = {
        WIDTH: _screenW,
        HEIGHT: _screenH,
        TOP_OFFSET: _statusBarH,
        UI_BAR_HEIGHT: 56,
        STONE_RADIUS: 15,
        HOUSE_CENTER_X: Math.round(_screenW / 2),
        HOUSE_CENTER_Y: _realHouseCenterY,
        HOUSE_RINGS: [24, 48, 72],
        START_LINE_Y: _startLineY,
        BACK_LINE_Y: _backLineY,
        HOG_LINE_Y: _hogLineY,
        FRICTION: 0.985,
        FRICTION_LOW: 0.93,
        LOW_SPEED_THRESHOLD: 1.5,
        WALL_BOUNCE: 0.3,
        STONE_BOUNCE: 0.5,
        STOP_THRESHOLD: 0.08,
        MAX_POWER: 20,
        MIN_POWER: 2,
        STONES_PER_TEAM: 5,
        TOTAL_ROUNDS: 4,
        QUIZ_ENABLED: true,  // 发射前算术答题开关：true=启用，false=跳过
        CLOUD_ENV_ID: 'cloud1-d6gueyu3bf5b062ba',  // 微信云开发环境ID
        ONLINE_POLL_INTERVAL: 800,   // 在线对战轮询间隔（毫秒）
        ROOM_CODE_LENGTH: 6           // 房间号位数
    };

    // 弹弓装置固定锚点（上移60px，为底部信息栏腾空间）
    const SLINGSHOT_ANCHOR_Y = CONFIG.START_LINE_Y - 190;
    const SLINGSHOT_PRONG_OFFSET = 72;
    const SLINGSHOT_MAX_PULL = 150;
    const SLINGSHOT_MAX_SPEED = 12;

    global.CurlingConfig = {
        CONFIG: CONFIG,
        SLINGSHOT_ANCHOR_Y: SLINGSHOT_ANCHOR_Y,
        SLINGSHOT_PRONG_OFFSET: SLINGSHOT_PRONG_OFFSET,
        SLINGSHOT_MAX_PULL: SLINGSHOT_MAX_PULL,
        SLINGSHOT_MAX_SPEED: SLINGSHOT_MAX_SPEED,
        /**
         * 平台安全的 Canvas 工厂
         * 微信小游戏使用 wx.createCanvas()，浏览器/HarmonyOS 使用 document.createElement
         * @param {number} w - 宽度
         * @param {number} h - 高度
         * @returns {HTMLCanvasElement}
         */
        createCanvas: function(w, h) {
            var c;
            if (typeof wx !== 'undefined' && typeof wx.createCanvas === 'function') {
                c = wx.createCanvas();
            } else {
                c = document.createElement('canvas');
            }
            c.width = w;
            c.height = h;
            return c;
        }
    };

})(typeof globalThis !== 'undefined' ? globalThis : window);
