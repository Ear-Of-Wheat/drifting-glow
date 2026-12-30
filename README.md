# 微光拾遗 · Drifting Glow

> *A five-act watercolor narrative exploration & keepsake journal game.*
> 一款 2D 手绘水彩风绘本解谜短篇游戏，五幕云海旅程，推荐横屏体验。

![微光拾遗 · Drifting Glow 游戏预览](./docs/preview.jpg)

提着麦苞风灯的小旅人「麦穗」从清晨的草坡启程，走过雨后的书屋、暮色云轨车站与深夜观星旧台，最终在破晓时分抵达微光归屿。放慢脚步，在没有催促的云海浮岛间收集风物素描、记忆残页、声音标本与旅途明信片。

---

## ✦ 在线试玩与下载

- **itch.io 在线试玩（Web）**：`https://your-username.itch.io/drifting-glow` *(发布后替换为实际链接)*
- **桌面端 & 安卓端下载**：前往本仓库 [Releases](../../releases) 页面获取最新版本：
  - `game-web-v1.0.0.zip` — Web 正式版（可直接上传 itch.io HTML5 或静态托管）
  - `微光拾遗-v1.0.0-win-portable.exe` — Windows 便携桌面版（免安装，支持 `F11` 全屏）
  - `微光拾遗-v1.0.2-android.apk` — Android 横屏沉浸版（手机 / 平板自适应）

---

## ✦ 核心特性

- **五幕手绘水彩绘本世界**
  - **第一幕 · 青草旧驿**（横向水彩长卷漫步、风灯显影与路牌云桥）
  - **第二幕 · 雨檐书屋**（雨巷漫步、风灯拭窗与旧书归位）
  - **第三幕 · 暮云车站**（16:9 电影分镜、时刻表翻牌、黄铜挂钟与道岔拉杆）
  - **第四幕 · 观星旧台**（双层同图几何遮罩、360° 绕桌动线、二维向量反射天文星盘、望远镜寻星与浑天仪校准）
  - **终幕 · 微光归屿**（五场景破晓花海中枢、五音风铃、四季彩窗、时光日晷、全屏尾声独白与五幕明信片画廊）
- **正式版按顺序逐幕解锁**
  - 默认开放「序 · 启程」与「第一幕 · 青草旧驿」，通关后自动顺次解锁下一幕并持久化本地存档；
  - 保留未解锁章节的封面预览与诗意磨砂胶囊提示（支持测试/录屏参数 `?unlockAll=1`，不污染正常存档）。
- **《浮屿风物手账》与旅途明信片**
  - 跨幕共享全游戏图鉴（风物素描、记忆残页、可回放的 Web Audio 声音标本）；
  - 每幕通关可获 3D 双面水彩明信片，支持自定义寄语、真实完成时间戳邮戳及高清导出 / 安卓原生分享保存。
- **Web / Windows / Android 三端支持**
  - 采用“定高 1080px 动态变宽”跨端适配，零黑边兼容 21:9、16:9 与 4:3；
  - 移动端专属矮横屏无底框绘本页眉 HUD、安全区避让、竖屏横置引导、切后台自动静音与系统返回键适配。

---

## ✦ 技术栈

- **渲染与交互**：PixiJS v8 + TypeScript + HTML/CSS 双层分离架构
- **构建与测试**：Vite 6 + Vitest（纯 TypeScript 核心算法与状态机单元测试）
- **音频系统**：Web Audio API 实时程序化氛围混音与拟音合成
- **桌面端打包**：Electron + electron-builder（Windows 免安装便携版）
- **移动端打包**：Capacitor 6（Android `sensorLandscape` 沉浸全屏 + 原生保存/分享）

---

## ✦ 本地开发与打包命令

```bash
# 安装依赖
npm install

# 启动本地开发服务器 (http://localhost:5173/)
npm run dev

# 运行类型检查与全部单元测试
npx tsc --noEmit
npx vitest run

# 构建 Web 正式版产物 (输出至 dist/)
npm run build

# 局域网真机预览正式版 (http://localhost:4173/)
npm run preview -- --host

# 打包 Windows 便携版 (.exe)
npm run build:win

# 同步并构建 Android 端 (需本机配置 JDK 17 与 Android SDK 34)
npx cap sync android
cd android && ./gradlew assembleDebug
```

---

## ✦ 特别鸣谢

> **特别鸣谢 · 首批同行旅人**
> tomato · 桂苑秋 · 执笔绘山河 · Rx · 麦芽糖加菲 · 库拉拉拉拉 · 。 · 寒烟 · 宋瑾

---

## ✦ 版权说明

> **代码仅供学习交流，游戏内水彩美术与音频素材版权归作者所有，禁止商用。**
