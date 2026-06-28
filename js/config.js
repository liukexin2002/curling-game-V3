/**
 * 游戏全局配置模块
 * 集中管理所有可调参数，方便统一调优。
 * 依赖：无
 */
(function(global) {
    'use strict';

    // ==================== 坐标系锁定（与云端物理引擎一致，基准：iPhone 16 Pro 402×874） ====================
    // CONFIG.WIDTH/HEIGHT 固定为 402×874，所有游戏逻辑与云端在同一坐标系运行
    // 渲染时通过离屏 Canvas → drawImage 缩放到物理屏幕，不污染游戏逻辑
    var LOGICAL_W = 402;
    var LOGICAL_H = 874;

    // 物理屏幕尺寸（仅用于缩放显示，不参与游戏逻辑）
    var _screenW = (typeof globalThis !== 'undefined' && globalThis.__wxScreenWidth)  ? globalThis.__wxScreenWidth  : 402;
    var _screenH = (typeof globalThis !== 'undefined' && globalThis.__wxScreenHeight) ? globalThis.__wxScreenHeight : 874;
    var _statusBarH = (typeof globalThis !== 'undefined' && globalThis.__wxStatusBarHeight) ? globalThis.__wxStatusBarHeight : 0;

    // 等比缩放：取宽高比中较小的缩放因子，保证完整可见不裁切
    var _scale = Math.min(_screenW / LOGICAL_W, _screenH / LOGICAL_H);
    if (_scale < 0.5) _scale = 0.5;
    if (_scale > 3.0) _scale = 3.0;
    // 居中偏移（letterbox 黑边）
    var _offsetX = Math.round((_screenW - LOGICAL_W * _scale) / 2);
    var _offsetY = Math.round((_screenH - LOGICAL_H * _scale) / 2);

    // 场地坐标基于逻辑坐标系 402×874
    var _houseCenterY = Math.round(LOGICAL_H * 0.22);
    var _startLineY   = LOGICAL_H - 90;
    var _backLineY    = _houseCenterY - 60;
    var _realHouseCenterY = _backLineY + 72;
    var _hogLineY     = Math.round(_houseCenterY + (_startLineY - _houseCenterY) * 0.45);

    var CONFIG = {
        WIDTH: LOGICAL_W,
        HEIGHT: LOGICAL_H,
        TOP_OFFSET: 0,
        UI_BAR_HEIGHT: 56,
        STONE_RADIUS: 15,
        HOUSE_CENTER_X: Math.round(LOGICAL_W / 2),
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
        ONLINE_POLL_FAST_INTERVAL: 200,    // 在线对战快速轮询（等待对手投壶时，毫秒）
        ONLINE_POLL_NORMAL_INTERVAL: 500,  // 在线对战常规轮询（毫秒）
        ONLINE_POLL_IDLE_INTERVAL: 2000,   // 在线对战空闲轮询（长期无事件时，毫秒）
        ONLINE_POLL_INTERVAL: 800,         // 在线对战轮询间隔（兜底值，毫秒）
        ROOM_CODE_LENGTH: 6                // 房间号位数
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

        // ========== 多设备适配 ==========
        LOGICAL_W: LOGICAL_W,
        LOGICAL_H: LOGICAL_H,
        SCREEN_WIDTH: _screenW,
        SCREEN_HEIGHT: _screenH,
        SCALE: _scale,
        OFFSET_X: _offsetX,
        OFFSET_Y: _offsetY,

        /** 物理屏幕触摸 → 逻辑坐标（402×874） */
        screenToLogical: function(sx, sy) {
            return {
                x: (sx - _offsetX) / _scale,
                y: (sy - _offsetY) / _scale
            };
        },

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
