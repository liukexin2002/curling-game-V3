/**
 * 冰壶对战 - 微信小游戏入口文件
 *
 * 微信小游戏中没有 HTML 和 DOM，所以需要：
 *   1. 使用 wx.createCanvas() 创建画布
 *   2. 使用 wx.getSystemInfoSync() 获取屏幕尺寸
 *   3. 将 canvas 对象传入游戏主逻辑
 *
 * 小游戏启动流程：
 *   game.js（本文件）→ 初始化 Canvas → 加载各模块 → 启动游戏循环
 */

// 获取系统信息（屏幕尺寸、像素比等）
const systemInfo = wx.getSystemInfoSync();

// 开启 vConsole 调试面板（真机上也能看日志和报错）
try { wx.setEnableDebug({ enableDebug: true }); } catch(e) {}

// 创建全屏 Canvas
const canvas = wx.createCanvas();
canvas.width = systemInfo.windowWidth;
canvas.height = systemInfo.windowHeight;

// 获取 2D 渲染上下文
const ctx = canvas.getContext('2d');

/**
 * 将游戏需要的外部依赖注入到全局作用域，供各模块使用。
 */
globalThis.__wxCanvas = canvas;
globalThis.__wxCtx = ctx;
globalThis.__wxScreenWidth = systemInfo.windowWidth;
globalThis.__wxScreenHeight = systemInfo.windowHeight;
globalThis.__wxStatusBarHeight = systemInfo.statusBarHeight || 0;

// 初始化云开发（微信小游戏环境下）
if (typeof wx !== 'undefined' && wx.cloud) {
    try {
        wx.cloud.init({ env: 'cloud1-d6gueyu3bf5b062ba' });
        console.log('[Game] 云开发已初始化');
    } catch(e) {
        console.warn('[Game] 云开发初始化失败:', e);
    }
}

// 按依赖顺序加载各模块（错误隔离，一个挂不影响其他）
var _modules = [
    './js/config.js',
    './js/entities/stone.js',
    './js/game/scoring.js',
    './js/effects/particles.js',
    './js/effects/round-result.js',
    './js/physics/world.js',
    './js/physics/shared-physics.js',
    './js/render/ice.js',
    './js/render/stone-render.js',
    './js/render/slingshot.js',
    './js/ai/ai-player.js',
    './js/network/room.js',
    './js/render/ui/base.js',
    './js/render/ui/menu.js',
    './js/render/ui/quiz-popup.js',
    './js/render/ui/room-popup.js',
    './js/render/ui/game-hud.js',
    './js/render/ui/result.js',
    './js/render/ui.js',
    './js/game/online-manager.js',
    './js/game/main.js'
];
_modules.forEach(function(m) {
    try {
        require(m);
        console.log('[Load] OK:', m);
    } catch(e) {
        console.error('[Load] FAIL:', m, e.message);
    }
});
