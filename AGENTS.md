# 双 Agent 协同开发协议（AGENTS）

本项目由 **Antigravity** 与 **Codex** 协同开发，通过清晰的目录边界与类型契约保证高效并行、零冲突集成。

## 1. 目录职责划分

### Codex 独占目录（纯逻辑、数据、工具与测试）

- `src/core/`（`src/core/types.ts` 的结构变更需双方协商）
- `src/data/`
- `tools/`
- `tests/`

**核心约束**：
- `src/core/` 下的所有代码 **严禁引入 `pixi.js` 或任何浏览器 DOM / Window API**（如 `window`、`document`、`HTMLElement`、`requestAnimationFrame` 等）。
- 必须保持 **100% 纯 TypeScript**，无副作用依赖，可在 Vitest（Node 环境）中直接进行确定性单元测试。

### Antigravity 独占目录（渲染、UI、音频与工程集成）

- `src/scenes/`
- `src/ui/`
- `src/audio/`
- `src/main.ts`
- `index.html`

**核心约束**：
- 负责 PixiJS v8 场景渲染、资源加载、上层 HTML/CSS UI、Web Audio 音频控制以及输入事件绑定。
- 通过调用 `src/core/` 暴露的纯逻辑模块与状态更新函数驱动画面，不在渲染层重复编写核心物理或解谜状态机逻辑。

## 2. 共享类型契约约定

- 任何跨模块传递的核心状态结构、枚举、配置数据结构，**必须先定义在 `src/core/types.ts` 中**。
- 双方严格遵守 `src/core/types.ts` 定义的类型契约；如需新增字段或修改接口签名，应先同步更新 `types.ts` 并确认兼容性。
- 提交变更前需确保 `npm run build`（含 `tsc` 类型检查）与 `npm test` 均通过。
