# 冰壶对战 - 微信小游戏开发指导文档

---

## 一、项目概述

### 1.1 基本信息

| 项目 | 说明 |
|------|------|
| **项目名称** | 冰壶对战（Curling Battle） |
| **目标平台** | 微信小游戏（当前为浏览器 Canvas 版本，可直接在桌面端调试） |
| **技术栈** | HTML5 Canvas 2D + 原生 JavaScript（ES6 Class + IIFE 模块化） |
| **画布尺寸** | 375 x 667 像素（适配移动端竖屏） |
| **帧率** | ~60fps（requestAnimationFrame 驱动） |

### 1.2 当前完成状态

项目当前处于**可玩原型阶段**，核心功能已全部实现：

- [x] 完整的简化物理引擎（欧拉积分 + 圆形碰撞检测）
- [x] 触摸/鼠标双端输入支持（弹弓式滑动发射）
- [x] 冰壶碰撞与摩擦模拟
- [x] 大本营计分系统（符合真实冰壶规则）
- [x] 10 局制完整比赛流程
- [x] 碰撞粒子特效与得分飘字动画
- [x] 冰壶运动轨迹拖尾
- [x] 瞄准辅助线与力度指示条
- [x] 游戏结束判定与重新开始

项目同时包含一套**模块化拆分版本**（`js/` 子目录下的各模块文件），为后续微信小游戏适配和功能扩展预留了架构基础。

---

## 二、项目结构

### 2.1 目录树

```
curling-game/
├── index.html                        # 入口页面（HTML + CSS + 脚本引用）
├── js/
│   ├── planck.min.js                  # Planck.js 物理引擎库（模块化版本预留，当前未启用）
│   ├── entities/
│   │   └── stone.js                   # 冰壶实体类（模块化版本，基于 Planck.js）
│   ├── physics/
│   │   ├── simple-physics.js         # 简化物理引擎（IIFE 模块，独立可用）
│   │   └── world.js                  # Planck.js 物理世界封装（模块化版本预留）
│   ├── input/
│   │   ├── swipe.js                  # 滑动输入处理模块
│   │   └── launcher.js               # 发射控制器模块
│   ├── game/
│   │   ├── main.js                   # ★ 核心游戏文件（完整版，含所有模块）
│   │   ├── scoring.js                # 大本营计分逻辑模块
│   │   └── turn.js                  # 回合管理模块
│   └── render/
│       ├── renderer.js               # 冰场背景与场景绘制
│       ├── stone-render.js           # 冰壶渲染模块
│       ├── effects.js                # 特效系统（粒子、飘字、轨迹、震动）
│       └── ui.js                     # UI 渲染模块（信息栏、计分板、结束画面）
```

### 2.2 文件职责说明

| 文件 | 职责 | 状态 |
|------|------|------|
| `index.html` | 页面入口，定义 Canvas 元素和基础样式，引用脚本文件 | 已完成 |
| `js/game/main.js` | **核心游戏文件**，包含完整的物理引擎、输入系统、渲染系统、计分系统和游戏主循环。采用 IIFE 封装，约 1400 行，含详尽中文注释 | 已完成（主力运行版本） |
| `js/physics/simple-physics.js` | 简化物理引擎的独立模块版本，导出 `SimplePhysics.PhysicsWorld` 和 `SimplePhysics.Stone` | 已完成（备用） |
| `js/physics/world.js` | Planck.js 物理世界封装，含像素-米缩放（30px = 1m）、边界创建、刚体管理 | 预留（需 planck.min.js） |
| `js/entities/stone.js` | 冰壶实体类模块化版本，基于 Planck.js 物理体 | 预留（需 planck.min.js） |
| `js/input/swipe.js` | 滑动输入处理，统一触摸/鼠标事件，提供回调接口 | 已完成（备用） |
| `js/input/launcher.js` | 发射控制器，管理冰壶创建、力度计算、发射和静止检测 | 已完成（备用） |
| `js/game/scoring.js` | 大本营计分逻辑，含距离计算、环区判定、连续计分 | 已完成（备用） |
| `js/game/turn.js` | 回合管理，跟踪当前队伍、剩余冰壶、游戏结束判定 | 已完成（备用） |
| `js/render/renderer.js` | 冰场背景渲染，含冰面纹理、大本营同心圆、标记线 | 已完成（备用） |
| `js/render/stone-render.js` | 冰壶渲染，含径向渐变、运动模糊、选中高亮、脉冲发光 | 已完成（备用） |
| `js/render/effects.js` | 特效系统，含碰撞粒子、摩擦粒子、力度条、飘字、轨迹拖尾、屏幕震动 | 已完成（备用） |
| `js/render/ui.js` | UI 渲染，含顶部信息栏、得分面板、剩余冰壶指示、游戏结束画面、回合过渡 | 已完成（备用） |

> **说明**：当前实际运行的是 `js/game/main.js` 单文件版本，它内含了所有功能模块。`js/` 子目录下的各模块文件是拆分后的版本，可作为后续重构和扩展的基础。

---

## 三、系统架构

### 3.1 模块划分

核心游戏文件 `js/game/main.js` 内部划分为以下五大模块：

#### 3.1.1 物理引擎模块

**Stone 类**（第 138~268 行）

冰壶实体，封装物理状态和行为：

```
属性：
  - id: number          唯一标识符
  - x, y: number        位置坐标（像素）
  - vx, vy: number      速度分量（像素/帧）
  - radius: number      半径（从 CONFIG.STONE_RADIUS 读取，15px）
  - team: string        所属队伍（'red' | 'blue'）
  - angle: number        旋转角度（弧度，纯视觉）
  - angularVelocity: number  角速度（弧度/帧，纯视觉）
  - removed: boolean     是否已移除
  - trail: Array        运动轨迹点数组

方法：
  - update()            每帧物理更新（位置积分、摩擦衰减、边界碰撞）
  - applyImpulse(dx, dy, power)  施加冲量（发射冰壶）
  - getSpeed()          获取速度标量
  - isStopped()         判断是否静止（速度 < STOP_THRESHOLD）
  - getPosition()       获取当前位置
  - remove()            标记为已移除
```

**PhysicsWorld 类**（第 300~433 行）

物理世界管理器：

```
属性：
  - stones: Stone[]      场上所有冰壶
  - nextId: number       ID 自增计数器

方法：
  - createStone(x, y, team)  创建冰壶
  - clearAll()               清除所有冰壶
  - step()                   物理步进（更新 + 碰撞检测）
  - checkCollisions()        碰撞检测与响应
  - allStopped()             判断全局静止
```

#### 3.1.2 输入系统

**触摸事件处理**（第 1056~1126 行）

```
touchstart  → 记录起始触摸位置（touchStart）
touchmove   → 更新 aimData（瞄准数据，用于绘制瞄准线）
touchend    → 计算方向和力度 → applyImpulse() → 切换到 moving 阶段
```

**鼠标事件处理**（第 1136~1187 行）

逻辑与触摸事件完全一致，用于桌面浏览器调试。

**输入处理流程**：
1. 按下时记录起始坐标 `touchStart`
2. 移动时更新 `aimData = { startX, startY, currentX, currentY }`
3. 松开时计算投掷向量并发射

#### 3.1.3 渲染系统

| 函数 | 行号 | 职责 |
|------|------|------|
| `drawIceSurface(ctx)` | 586~600 | 冰面背景（深蓝底色 + 竖向纹理线） |
| `drawRink(ctx)` | 615~669 | 赛道标记（大本营同心圆、Hog线、起掷线、中心线） |
| `drawStone(ctx, stone, isCurrent)` | 686~742 | 冰壶渲染（5层：阴影、渐变主体、边框、手柄、高光） |
| `drawTrail(ctx, stone)` | 757~767 | 运动轨迹拖尾 |
| `drawAimLine(ctx, startX, startY, currentX, currentY)` | 793~834 | 瞄准辅助线 + 力度指示条 |
| `drawUI(ctx, gameState)` | 848~926 | 游戏UI（信息栏、比分、提示、结束画面） |

#### 3.1.4 游戏逻辑

| 函数 | 行号 | 职责 |
|------|------|------|
| `startTurn()` | 1299~1303 | 创建新冰壶，进入瞄准阶段 |
| `endTurn()` | 1224~1239 | 回合结束：减剩余、切换队伍、判断本局是否结束 |
| `endRound()` | 1252~1276 | 本局结束：计分、累加、判断游戏是否结束 |
| `resetRound()` | 1284~1291 | 重置场地，交替先手，开始新局 |
| `restartGame()` | 1314~1327 | 完全重置所有状态 |
| `checkStops()` | 1200~1212 | 递归检测冰壶静止状态 |
| `calculateScore(stones)` | 949~983 | 大本营计分算法 |

#### 3.1.5 特效系统

| 函数 | 行号 | 职责 |
|------|------|------|
| `createCollisionParticles(x, y, team)` | 465~477 | 碰撞时生成 8 个彩色粒子 |
| `createFloatingText(x, y, text, color)` | 492~494 | 创建得分飘字（如 "+2"） |
| `updateEffects()` | 508~523 | 更新粒子位置/生命值，过滤已消亡特效 |
| `drawEffects(ctx)` | 536~556 | 渲染粒子和飘字（含透明度衰减） |

### 3.2 数据流向图

```
用户触摸/鼠标输入
       │
       ▼
  touchstart/mousedown ──→ touchStart = {x, y}
       │
  touchmove/mousemove ──→ aimData = {startX, startY, currentX, currentY}
       │                         │
       │                         ▼
       │                  drawAimLine() ──→ 实时绘制瞄准线 + 力度条
       │
  touchend/mouseup
       │
       ▼
  计算 dx = startX - currentX
  计算 dy = startY - currentY
  计算 length = sqrt(dx^2 + dy^2)
  归一化 dirX = dx/length, dirY = -dy/length
  映射力度 power = min(length/200 * MAX_POWER, MAX_POWER)
       │
       ▼
  currentStone.applyImpulse(dirX, dirY, power)
       │
       ▼
  Stone.vx += dirX * power
  Stone.vy += dirY * power
       │
       ▼
  ┌─── gameLoop() 每帧循环 ───┐
  │                            │
  │  world.step()              │
  │    ├── Stone.update()       │  ← 位置更新（欧拉积分）
  │    │     x += vx            │
  │    │     y += vy            │
  │    │     vx *= FRICTION     │  ← 摩擦衰减
  │    │     vy *= FRICTION     │
  │    │     边界碰撞检测        │
  │    │                        │
  │    └── checkCollisions()    │  ← 碰撞检测与响应
  │          遍历所有冰壶对      │
  │          距离 < 半径之和?    │
  │          ├── 位置修正        │
  │          ├── 冲量计算        │
  │          └── 速度更新        │
  │               │
  │               ▼
  │          createCollisionParticles()  ← 碰撞特效
  │                            │
  │  updateEffects()           │  ← 粒子/飘字更新
  │                            │
  │  渲染管线                   │
  │    drawIceSurface()         │
  │    drawRink()               │
  │    drawAimLine()            │
  │    drawTrail()              │
  │    drawStone()              │
  │    drawEffects()            │
  │    drawUI()                 │
  │                            │
  └── requestAnimationFrame ──┘
       │
       ▼
  checkStops() ──→ allStopped()?
       │                │
       │ 是             │ 否
       ▼                ▼
  endTurn()         继续等待
       │
       ├── 减少当前队剩余冰壶
       ├── 切换队伍
       ├── 双方都用完? → endRound()
       │                    │
       │                    ├── calculateScore() → 累加得分
       │                    ├── createFloatingText() → 显示得分
       │                    ├── 最后一局? → phase = 'game_over'
       │                    └── 否则 → setTimeout → resetRound()
       │
       └── 否则 → startTurn() → 创建新冰壶 → phase = 'aiming'
```

### 3.3 游戏状态机

游戏通过 `gameState.phase` 管理当前阶段，共有 3 个有效状态：

```
                    ┌─────────────────────────────────────────────┐
                    │                                             │
                    ▼                                             │
  ┌─────────┐   touchend   ┌─────────┐   allStopped()   ┌──────────────┐
  │ aiming  │─────────────→│ moving  │────────────────→│ round_end    │
  │         │  (发射冰壶)   │         │  (所有冰壶静止)   │ (内部过渡)   │
  └─────────┘              └─────────┘                 └──────┬───────┘
       ▲                                                    │
       │                                                    │
       │  startTurn()                                        │
       │  (创建新冰壶)                                       │
       │                                                    │
       │                                          ┌──────────┴──────────┐
       │                                          │                     │
       │                                          ▼                     ▼
       │                                   还有剩余冰壶            最后一局结束
       │                                        │                     │
       │                                   startTurn()          ┌──────────┐
       │                                        │               │ game_over │
       └────────────────────────────────────────┘               └─────┬────┘
                                                                  │
                                                             click 事件
                                                                  │
                                                                  ▼
                                                            restartGame()
                                                                  │
                                                                  ▼
                                                             startTurn()
                                                             (回到 aiming)
```

**状态详细说明**：

| 状态 | 触发条件 | 行为描述 | 转换条件 |
|------|----------|----------|----------|
| `aiming` | 游戏初始化、`startTurn()` 调用 | 等待玩家滑动输入，显示瞄准线 | 玩家松开手指且满足发射条件 |
| `moving` | `touchend`/`mouseup` 发射成功 | 冰壶滑行中，物理引擎持续更新 | `world.allStopped()` 返回 true |
| `game_over` | `endRound()` 中 `round >= TOTAL_ROUNDS` | 显示结束画面，等待点击重新开始 | 玩家点击 Canvas |

> **注意**：`round_end` 不是显式的 phase 值，而是 `endTurn()` → `endRound()` → `resetRound()` → `startTurn()` 的内部过渡流程。

---

## 四、核心算法详解

### 4.1 物理运动模型

#### 4.1.1 欧拉积分法

游戏采用最简单的**显式欧拉积分**（Explicit Euler Integration）进行运动模拟。

**位置更新公式**（`Stone.update()`，第 181~183 行）：

```
x(t+1) = x(t) + vx(t) * dt
y(t+1) = y(t) + vy(t) * dt
```

其中 `dt = 1`（每帧为一步），因此简化为：

```javascript
this.x += this.vx;   // 第 181 行
this.y += this.vy;   // 第 182 行
```

**角度更新**（第 183 行）：

```javascript
this.angle += this.angularVelocity;  // 纯视觉效果，不影响运动轨迹
```

> **设计说明**：真实冰壶中旋转会产生"弧线"效果（由于冰壶底部的不对称摩擦），此处做了简化，旋转仅用于视觉表现。

#### 4.1.2 冰面摩擦衰减

摩擦力通过**每帧乘以衰减系数**实现（第 190~192 行）：

```javascript
this.vx *= CONFIG.FRICTION;          // 0.985
this.vy *= CONFIG.FRICTION;          // 0.985
this.angularVelocity *= 0.98;        // 角速度衰减略快
```

**物理含义**：

这等价于**指数衰减模型**：

```
v(t) = v0 * FRICTION^t
```

其中 `FRICTION = 0.985`，表示每帧速度衰减 1.5%。

**衰减示例**（初速 18 像素/帧）：

| 帧数 t | 速度 v(t) | 说明 |
|--------|-----------|------|
| 0 | 18.00 | 刚发射 |
| 50 | 18 * 0.985^50 = 10.04 | 滑行中 |
| 100 | 18 * 0.985^100 = 5.60 | 速度减半 |
| 150 | 18 * 0.985^150 = 3.12 | 接近停止 |
| 200 | 18 * 0.985^200 = 1.74 | 即将停止 |
| 300 | 18 * 0.985^300 = 0.54 | 仍在滑动 |
| 400 | 18 * 0.985^400 = 0.17 | 接近阈值 |
| ~450 | ~0.08 | 达到 STOP_THRESHOLD，判定静止 |

> 从发射到静止约需 450 帧（约 7.5 秒 @ 60fps）。

#### 4.1.3 边界碰撞反弹

当冰壶超出画布边界时，执行**位置修正 + 速度反射**（第 207~213 行）：

```javascript
// 左边界
if (this.x - r < 0) {
    this.x = r;                              // 位置修正到边界上
    this.vx = Math.abs(this.vx) * CONFIG.WALL_BOUNCE;  // 速度取反 + 恢复系数
}
// 右边界、上边界、下边界同理...
```

**反弹公式**：

```
v_normal_after = -v_normal_before * WALL_BOUNCE
```

其中 `WALL_BOUNCE = 0.3`，表示碰墙后保留 30% 的法向速度分量。

### 4.2 碰撞检测与响应

碰撞检测在 `PhysicsWorld.checkCollisions()` 中实现（第 364~422 行）。

#### 4.2.1 圆形-圆形碰撞判定

```javascript
const dx = s2.x - s1.x;                              // X 方向距离差
const dy = s2.y - s1.y;                              // Y 方向距离差
const dist = Math.sqrt(dx * dx + dy * dy);           // 欧几里得距离
const minDist = s1.radius + s2.radius;               // 碰撞触发距离

if (dist < minDist && dist > 0) {                    // 碰撞条件
    // 发生碰撞，进入响应流程
}
```

**碰撞条件**：两圆心距离 < 两半径之和，且距离 > 0（防止完全重合时除零）。

#### 4.2.2 碰撞法线计算

```javascript
const nx = dx / dist;   // 法线 X 分量（归一化）
const ny = dy / dist;   // 法线 Y 分量（归一化）
```

法线方向从 `s1` 指向 `s2`。

#### 4.2.3 重叠分离算法

当检测到碰撞时，两冰壶可能已经互相穿透（重叠）。需要将它们沿法线方向推开：

```javascript
const overlap = minDist - dist;       // 重叠深度

s1.x -= nx * overlap * 0.5;           // s1 沿法线反方向推 overlap/2
s1.y -= ny * overlap * 0.5;
s2.x += nx * overlap * 0.5;           // s2 沿法线正方向推 overlap/2
s2.y += ny * overlap * 0.5;
```

等质量情况下，各推一半，确保两冰壶对称分离。

#### 4.2.4 冲量计算公式

基于**动量守恒定律**和**恢复系数**（Coefficient of Restitution）：

**步骤 1：计算相对速度沿法线的分量**

```javascript
const dvx = s2.vx - s1.vx;            // 相对速度 X 分量
const dvy = s2.vy - s1.vy;            // 相对速度 Y 分量
const velAlongNormal = dvx * nx + dvy * ny;  // 点积投影到法线
```

**步骤 2：分离判定**

```javascript
if (velAlongNormal > 0) continue;     // 正在分离，跳过
```

若 `velAlongNormal > 0`，说明两冰壶正在远离，无需处理（避免重复响应）。

**步骤 3：计算冲量标量**

通用公式（`main.js` 第 406 行）：

```
impulse = -(1 + e) * velAlongNormal / (1/m1 + 1/m2)
```

其中：
- `e` = `CONFIG.STONE_BOUNCE` = 0.5（恢复系数）
- `m1` = `m2` = 1（等质量冰壶）

等质量简化后：

```
impulse = -(1 + e) * velAlongNormal / 2
```

```javascript
const impulse = -(1 + CONFIG.STONE_BOUNCE) * velAlongNormal / 2;  // 第 406 行
```

**步骤 4：更新速度**

```javascript
s1.vx -= impulse * nx;   // s1 受到反方向冲量
s1.vy -= impulse * ny;
s2.vx += impulse * nx;   // s2 受到正方向冲量
s2.vy += impulse * ny;
```

**物理含义**：
- `impulse < 0`（因为 `velAlongNormal < 0` 且 `-(1+e)` 为负）
- `s1` 减去一个负值 = 加速（被撞后退）
- `s2` 加上一个负值 = 减速（撞击者减速）

**时间复杂度**：O(n^2)，其中 n 为冰壶数量。由于每队最多 4 个冰壶，场上最多 8 个，n^2 = 64 次比较，性能无忧。

### 4.3 滑动发射机制

发射逻辑在 `touchend` 事件处理中（第 1092~1126 行）。

#### 4.3.1 触摸向量计算

```javascript
const dx = touchStart.x - aimData.currentX;   // X 方向偏移
const dy = touchStart.y - aimData.currentY;   // Y 方向偏移
const length = Math.sqrt(dx * dx + dy * dy);  // 拖动距离
```

这是"弹弓"式操作：手指向后拖，冰壶向前飞。

#### 4.3.2 方向归一化

```javascript
const dirX = dx / length;       // X 方向单位向量
const dirY = -dy / length;      // Y 方向取反（Canvas Y 轴向下，投掷方向向上）
```

> **关键点**：`dirY = -dy / length` 中的负号是因为 Canvas 坐标系 Y 轴向下，而玩家期望向上滑动时冰壶向上飞。

#### 4.3.3 力度映射

```javascript
const power = Math.min(length / 200 * CONFIG.MAX_POWER, CONFIG.MAX_POWER);
```

- 拖动距离 200 像素对应最大力度 `MAX_POWER = 18`
- 力度线性映射，上限为 `MAX_POWER`
- 最终力度还受最小力度保护：`Math.max(power, CONFIG.MIN_POWER)`

#### 4.3.4 发射条件

```javascript
if (length > 20 && dy > 10) {   // 第 1106 行
    // 满足发射条件
}
```

- `length > 20`：排除误触（拖动距离太短）
- `dy > 10`：确保是向上滑动（Y 方向偏移 > 10 像素），而非水平滑动

#### 4.3.5 冲量施加

```javascript
currentStone.applyImpulse(dirX, dirY, Math.max(power, CONFIG.MIN_POWER));  // 第 1116 行
```

在 `Stone.applyImpulse()` 中（第 231~235 行）：

```javascript
applyImpulse(dirX, dirY, power) {
    this.vx += dirX * power;     // 沿投掷方向增加速度
    this.vy += dirY * power;
    this.angularVelocity = (Math.random() - 0.5) * 0.15;  // 随机旋转
}
```

### 4.4 大本营计分算法

计分逻辑在 `calculateScore()` 函数中（第 949~983 行），遵循真实冰壶计分规则。

#### 4.4.1 算法步骤

**步骤 1：筛选大本营内的冰壶**

```javascript
const inHouse = stones.filter(s => !s.removed).map(s => {
    const dx = s.x - cx;
    const dy = s.y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    return { stone: s, distance: dist };
})
```

**步骤 2：只保留最外圈内的冰壶**

```javascript
.filter(item => item.distance < CONFIG.HOUSE_RINGS[2])  // < 80px
```

**步骤 3：按距离从近到远排序**

```javascript
.sort((a, b) => a.distance - b.distance);
```

**步骤 4：确定得分方**

```javascript
const winner = inHouse[0].stone.team;  // 距离中心最近的冰壶所属队伍
```

**步骤 5：连续计分**

```javascript
let score = 0;
for (const item of inHouse) {
    if (item.stone.team === winner) {
        score++;       // 该冰壶属于得分方，计分 +1
    } else {
        break;         // 遇到对方冰壶，停止计分
    }
}
```

#### 4.4.2 计分示例

```
大本营内有 3 个红壶（距中心 10, 40, 60）和 2 个蓝壶（距中心 20, 70）

排序后：红10, 蓝20, 红40, 红60, 蓝70

红队最近 → 红队为得分方

遍历：
  红10 → 红队，score = 1
  蓝20 → 蓝队，遇到对方冰壶，break

结果：红队得 1 分，蓝队得 0 分
```

> **注意**：一局中只有一支队伍能得分。如果大本营内没有任何冰壶，双方都不得分。

---

## 五、关键参数调优指南

### 5.1 物理参数表

所有可调参数集中在 `CONFIG` 对象中（`main.js` 第 32~113 行）。

| 参数 | 当前值 | 范围 | 说明 | 调优效果 |
|------|--------|------|------|----------|
| `WIDTH` | 375 | 固定 | 画布宽度（像素） | 改变需同步修改 CSS 和边界检测 |
| `HEIGHT` | 667 | 固定 | 画布高度（像素） | 改变需同步修改 CSS 和边界检测 |
| `STONE_RADIUS` | 15 | 10~25 | 冰壶半径（像素） | 增大后冰壶更容易碰撞，视觉更大 |
| `HOUSE_CENTER_X` | 187.5 | - | 大本营中心 X | 通常为 WIDTH/2 |
| `HOUSE_CENTER_Y` | 150 | 100~250 | 大本营中心 Y | 越大越靠近发射区，越容易得分 |
| `HOUSE_RINGS` | [30,50,80] | - | 同心圆半径数组 | 改变计分区域大小 |
| `START_LINE_Y` | 550 | 400~600 | 起掷线 Y 坐标 | 越大冰壶初始位置越低 |
| `HOG_LINE_Y` | 200 | 150~300 | 前掷线 Y 坐标 | 当前仅作视觉标记 |
| `FRICTION` | 0.985 | 0.97~0.999 | 冰面摩擦衰减系数 | 越大滑行越远，越小停止越快 |
| `WALL_BOUNCE` | 0.3 | 0~1 | 墙壁反弹恢复系数 | 越大碰墙后反弹越强 |
| `STONE_BOUNCE` | 0.5 | 0.1~0.9 | 冰壶间碰撞恢复系数 | 越大碰撞后弹开越远 |
| `STOP_THRESHOLD` | 0.08 | 0.01~0.2 | 静止判定速度阈值 | 越小判定越精确，但等待时间越长 |
| `MAX_POWER` | 18 | 10~30 | 最大发射力度 | 越大冰壶越快，越难控制 |
| `MIN_POWER` | 2 | 1~5 | 最小发射力度 | 防止误投出几乎不动的冰壶 |
| `STONES_PER_TEAM` | 4 | 2~8 | 每队每局冰壶数 | 影响游戏时长和策略深度 |
| `TOTAL_ROUNDS` | 10 | 4~20 | 总局数 | 影响整场比赛时长 |

### 5.2 调优建议

#### 冰壶滑行太远/太近

- **太远**：降低 `FRICTION`（如 0.98），冰壶更快减速
- **太近**：提高 `FRICTION`（如 0.99），冰壶滑行更远
- **同时调整** `MAX_POWER`，控制最大速度

#### 碰撞效果不自然

- **碰撞后弹太远**：降低 `STONE_BOUNCE`（如 0.3）
- **碰撞后几乎不动**：提高 `STONE_BOUNCE`（如 0.7）
- **碰墙后反弹太强**：降低 `WALL_BOUNCE`（如 0.1）

#### 发射手感不好

- **力度太大难以控制**：降低 `MAX_POWER`（如 14）
- **力度太小无法到达大本营**：提高 `MAX_POWER`（如 22）
- **滑动距离映射不合适**：修改力度计算公式中的除数（当前为 200，增大则需要拖更远才能达到最大力度）
- **冰壶停止太慢**：提高 `STOP_THRESHOLD`（如 0.15），但可能产生"还在滑就被判定停止"的不自然感

#### 游戏节奏调整

- **加快节奏**：提高 `STOP_THRESHOLD` + 降低 `FRICTION` + 减少 `STONES_PER_TEAM`
- **增加策略深度**：增加 `STONES_PER_TEAM`（如 6）+ 增大 `HOUSE_RINGS[2]`

---

## 六、游戏规则说明

### 6.1 基本规则

| 规则项 | 说明 |
|--------|------|
| **队伍** | 红蓝两队，红队先手 |
| **每局冰壶数** | 每队 4 个，共 8 个（`STONES_PER_TEAM = 4`） |
| **投掷顺序** | 红蓝交替投掷 |
| **总局数** | 10 局（`TOTAL_ROUNDS = 10`） |
| **先手交替** | 奇数局红队先手，偶数局蓝队先手（`resetRound()` 第 1288 行） |

### 6.2 投掷操作

1. 在瞄准阶段（`phase = 'aiming'`），触摸/点击画布
2. 向上滑动（弹弓式操作：向后拖，冰壶向前飞）
3. 滑动距离决定力度，方向决定冰壶飞行方向
4. 松开手指发射冰壶

### 6.3 大本营计分规则

1. 每局所有冰壶投完后，计算得分
2. 只有在大本营最外圈（半径 80px）内的冰壶参与计分
3. 距离大本营中心最近的冰壶所属队伍为得分方
4. 该队伍中所有比对方最近冰壶更靠近中心的冰壶各得 1 分
5. **一局中只有一支队伍能得分**，另一方得 0 分
6. 如果大本营内没有任何冰壶，双方都不得分

### 6.4 胜负判定

- 10 局结束后，累计得分高的队伍获胜
- 如果双方得分相同，则为平局
- 游戏结束后点击画布可重新开始

---

## 七、渲染层次说明

游戏主循环 `gameLoop()`（第 1367~1403 行）按以下从底到顶的顺序渲染：

| 层次 | 渲染函数 | 行号 | 职责 |
|------|----------|------|------|
| **第 0 层** | `ctx.clearRect()` | 1375 | 清空画布（透明） |
| **第 1 层** | `drawIceSurface(ctx)` | 1378 | 冰面背景：深蓝色底色 + 竖向纹理线 |
| **第 2 层** | `drawRink(ctx)` | 1380 | 赛道标记：大本营同心圆、Hog线、起掷线、中心线 |
| **第 3 层** | `drawAimLine(ctx, ...)` | 1383~1385 | 瞄准辅助线 + 力度条（仅瞄准阶段显示） |
| **第 4 层** | `drawTrail(ctx, s)` | 1388 | 冰壶运动轨迹拖尾（半透明折线） |
| **第 5 层** | `drawStone(ctx, s, ...)` | 1391~1393 | 冰壶本体（阴影→渐变→边框→手柄→高光） |
| **第 6 层** | `drawEffects(ctx)` | 1396 | 粒子特效 + 飘字动画 |
| **第 7 层** | `drawUI(ctx, gameState)` | 1399 | UI 界面（信息栏、比分、提示、结束画面） |

**渲染顺序的设计原则**：
- UI 始终在最上层（第 7 层），确保信息不被遮挡
- 冰壶在赛道之上（第 5 层 > 第 2 层），视觉层次清晰
- 特效在冰壶之上（第 6 层 > 第 5 层），碰撞粒子可见
- 瞄准线在赛道之上、冰壶之下（第 3 层），不遮挡冰壶但可见

---

## 八、已知限制与待改进项

### 8.1 物理引擎限制

- **无旋转物理**：冰壶的旋转仅用于视觉效果，不影响运动轨迹。真实冰壶中旋转会产生弧线效果（"curl"），这是冰壶运动的核心特征
- **无连续碰撞检测（CCD）**：采用离散碰撞检测（每帧检测一次），高速冰壶可能"穿透"其他冰壶。对于当前帧率和冰壶速度，离散检测已足够
- **无旋转碰撞响应**：碰撞时不考虑角动量传递，冰壶不会因碰撞而改变旋转状态
- **简化摩擦模型**：摩擦力为固定衰减系数，不考虑冰壶速度、冰面温度等因素

### 8.2 功能缺失

- **无音效系统**：碰撞、发射、得分等事件没有音效反馈
- **无微信 API 适配**：当前为纯浏览器 Canvas 版本，未接入微信小游戏 SDK
- **无 AI 对手**：仅支持双人对战（同一设备轮流操作），没有单人 AI 模式
- **无网络对战**：不支持远程多人对战
- **无回放系统**：无法回看比赛过程
- **无数据持久化**：游戏状态不保存，刷新页面后丢失

### 8.3 UI/UX 限制

- **无动画过渡**：回合切换、得分显示等没有平滑过渡动画
- **无教程/引导**：新玩家不知道如何操作
- **无设置界面**：无法在游戏中调整参数
- **字体依赖**：使用 "Microsoft YaHei" 字体，在非 Windows 设备上可能回退到系统默认字体

---

## 九、后续开发路线图

### Phase 1：微信小游戏适配（优先级：高）

**目标**：将当前浏览器版本适配为微信小游戏

| 任务 | 说明 |
|------|------|
| `game.json` 配置 | 创建微信小游戏配置文件，设置设备方向、屏幕方向等 |
| Canvas 适配 | 将 `document.getElementById('game-canvas')` 替换为 `wx.createCanvas()` |
| 触摸事件适配 | 将 DOM 触摸事件替换为 `wx.onTouchStart/Move/End` |
| 分享功能 | 接入 `wx.onShareAppMessage()`，实现分享到好友/群 |
| 排行榜 | 接入微信开放数据域，实现好友排行 |
| 性能优化 | 适配低端设备的 Canvas 渲染性能 |
| 代码分包 | 按微信小游戏要求进行代码分包 |

**关键适配点**：

```javascript
// 浏览器版本
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// 微信小游戏版本
const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');

// 浏览器触摸事件
canvas.addEventListener('touchstart', handler);

// 微信小游戏触摸事件
wx.onTouchStart(handler);
```

### Phase 2：体验优化（优先级：中）

| 任务 | 说明 |
|------|------|
| 音效系统 | 使用 `wx.createInnerAudioContext()` 添加碰撞、发射、得分音效 |
| 粒子特效增强 | 增加冰屑飞溅、摩擦火花等更多粒子效果 |
| 冰壶皮肤 | 支持自定义冰壶外观（颜色、图案） |
| 动画过渡 | 回合切换、得分显示添加平滑过渡动画 |
| 教程引导 | 首次进入时显示操作引导 |
| 设置界面 | 支持调整音量、振动等设置 |

### Phase 3：功能扩展（优先级：中低）

| 任务 | 说明 |
|------|------|
| AI 对手 | 实现简单策略 AI（随机策略 → 贪心策略 → 评估函数策略） |
| 网络对战 | 基于 WebSocket 实现远程多人对战 |
| 回放系统 | 记录每帧状态，支持回放比赛过程 |
| 赛事模式 | 锦标赛、淘汰赛等赛制 |
| 观战模式 | 支持观看其他玩家的比赛 |

### Phase 4：商业化（优先级：低）

| 任务 | 说明 |
|------|------|
| 广告接入 | 接入微信广告（激励视频广告、Banner 广告） |
| 内购系统 | 冰壶皮肤、特效等虚拟物品购买 |
| 数据分析 | 接入微信数据分析 SDK，追踪用户行为 |
| 社交功能 | 好友对战、排行榜、成就系统 |

---

## 十、微信小游戏发布清单

### 10.1 前置准备

1. **注册小程序账号**
   - 访问 [mp.weixin.qq.com](https://mp.weixin.qq.com)
   - 选择"小游戏"类目进行注册
   - 完成主体认证（个人或企业）

2. **下载微信开发者工具**
   - 访问 [developers.weixin.qq.com/minigame/dev/devtools/download.html](https://developers.weixin.qq.com/minigame/dev/devtools/download.html)
   - 选择稳定版下载安装

### 10.2 项目配置文件

需要创建 `game.json`：

```json
{
  "deviceOrientation": "portrait",
  "showStatusBar": false,
  "networkTimeout": {
    "request": 5000,
    "connectSocket": 5000,
    "uploadFile": 5000,
    "downloadFile": 5000
  },
  "subpackages": []
}
```

需要创建 `project.config.json`：

```json
{
  "setting": {
    "urlCheck": false,
    "es6": true,
    "enhance": true,
    "compileHotReLoad": true
  },
  "miniprogramRoot": "./",
  "appid": "你的小游戏AppID"
}
```

### 10.3 代码适配要点

| 适配项 | 浏览器 API | 微信小游戏 API |
|--------|-----------|---------------|
| Canvas 获取 | `document.getElementById('canvas')` | `wx.createCanvas()` |
| 触摸事件 | `canvas.addEventListener('touchstart', fn)` | `wx.onTouchStart(fn)` |
| 图片加载 | `new Image(); img.src = url` | `wx.createImage()` |
| 本地存储 | `localStorage` | `wx.setStorageSync()` / `wx.getStorageSync()` |
| 网络请求 | `fetch()` / `XMLHttpRequest` | `wx.request()` |
| 音频播放 | `new Audio()` | `wx.createInnerAudioContext()` |
| 屏幕适配 | CSS `viewport` | `wx.getSystemInfoSync()` |
| 振动反馈 | `navigator.vibrate()` | `wx.vibrateShort()` / `wx.vibrateLong()` |

### 10.4 提审流程

1. 在微信开发者工具中打开项目
2. 确保所有页面和功能正常
3. 点击"上传"按钮，填写版本号和描述
4. 登录小程序后台 → 版本管理 → 提交审核
5. 审核通过后点击"发布"即可上线

**审核注意事项**：
- 确保游戏内容合规，不包含违规内容
- 测试所有功能路径，避免崩溃
- 准备好隐私政策和用户协议
- 如有内购，需配置相应的支付能力

---

## 附录：代码行号索引

以下是 `js/game/main.js` 中关键代码的行号索引，方便快速定位：

| 内容 | 行号范围 |
|------|----------|
| CONFIG 配置对象 | 32~113 |
| Stone 类定义 | 138~268 |
| Stone.update() 物理更新 | 176~214 |
| Stone.applyImpulse() 施加冲量 | 231~235 |
| PhysicsWorld 类定义 | 300~433 |
| PhysicsWorld.step() 物理步进 | 340~343 |
| PhysicsWorld.checkCollisions() 碰撞检测 | 364~422 |
| 粒子特效系统 | 435~556 |
| createCollisionParticles() | 465~477 |
| createFloatingText() | 492~494 |
| updateEffects() | 508~523 |
| drawEffects() | 536~556 |
| 渲染系统 | 558~926 |
| drawIceSurface() | 586~600 |
| drawRink() | 615~669 |
| drawStone() | 686~742 |
| drawTrail() | 757~767 |
| drawAimLine() | 793~834 |
| drawUI() | 848~926 |
| calculateScore() 计分算法 | 949~983 |
| 游戏状态初始化 | 1008~1025 |
| 触摸事件处理 | 1056~1126 |
| 鼠标事件处理 | 1136~1187 |
| checkStops() 静止检测 | 1200~1212 |
| endTurn() 回合结束 | 1224~1239 |
| endRound() 本局结束 | 1252~1276 |
| resetRound() 重置场地 | 1284~1291 |
| startTurn() 开始回合 | 1299~1303 |
| restartGame() 重新开始 | 1314~1327 |
| gameLoop() 游戏主循环 | 1367~1403 |
| 游戏启动 | 1406~1407 |
