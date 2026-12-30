/**
 * 《微光拾遗（Drifting Glow）》共享核心类型契约
 *
 * 注意：本文件由 Antigravity 与 Codex 共同维护，严禁引入 pixi.js 或任何 DOM/Window API。
 */

/** 二维向量 / 坐标 */
export interface Vec2 {
  x: number;
  y: number;
}

/** 视口适配状态（定高 1080px，动态计算逻辑宽度与缩放比） */
export interface ViewportState {
  /** 逻辑高度（恒定为 1080） */
  readonly logicalHeight: 1080;
  /** 动态逻辑宽度（依据屏幕宽高比计算，零黑边） */
  logicalWidth: number;
  /** 物理/CSS 像素到逻辑像素的缩放比（viewportHeight / 1080） */
  scale: number;
}

/** 镜头模式：柔和跟随主角 或 按住空白处自由拖动预览 */
export type CameraMode = 'follow' | 'free_drag';

/** 镜头状态 */
export interface CameraState {
  /** 当前镜头模式 */
  mode: CameraMode;
  /** 当前镜头中心或左边缘的逻辑 X 坐标 */
  x: number;
  /** 镜头期望缓动逼近的目标 X 坐标 */
  targetX: number;
  /** 当前场景世界总宽度（如主长卷约 4800） */
  worldWidth: number;
  /** 跟随死区半宽（主角在此范围内微动不触发镜头移动） */
  deadzone: number;
  /** 视线前瞻偏移量（根据朝向展示前方风景） */
  lookAheadOffset: number;
}

/** 主角麦穗的动作状态 */
export type MaisuiActionState =
  | 'idle'
  | 'walk'
  | 'inspect'
  | 'sit'
  | 'raise_lantern'
  | 'read';

/** 主角朝向：-1 向左，1 向右 */
export type FacingDirection = -1 | 1;

/** 主角麦穗状态 */
export interface PlayerState {
  /** 当前逻辑世界坐标 */
  position: Vec2;
  /** 面朝方向（-1 左，1 右） */
  facing: FacingDirection;
  /** 当前动作状态 */
  action: MaisuiActionState;
  /** 点击或引导移动的目标点（为空表示无移动目标） */
  targetPosition: Vec2 | null;
}

/** 围巾物理链单个节点 */
export interface ScarfNode {
  /** 当前节点位置 */
  position: Vec2;
  /** 上一帧位置（用于 Verlet 积分或速度阻尼计算） */
  prevPosition: Vec2;
  /** 节点宽度（用于手绘水彩笔触渐变渲染） */
  width?: number;
}

/** 麦苞风灯状态（阻尼跟随与暖光光晕） */
export interface LanternState {
  /** 风灯当前逻辑坐标 */
  position: Vec2;
  /** 风灯当前速度（用于弹簧阻尼跟随） */
  velocity: Vec2;
  /** 暖光光晕当前半径（逻辑像素） */
  glowRadius: number;
  /** 是否处于高举显影状态 */
  isRaised: boolean;
}

/** 场景交互点类型 */
export type InteractableType = 'healing' | 'puzzle' | 'door' | 'collectible';

/** 场景交互点定义与运行时状态 */
export interface InteractableItem {
  /** 唯一交互点 ID */
  id: string;
  /** 交互类型：治愈交互 / 解谜机关 / 场景门 / 手账收集品 */
  type: InteractableType;
  /** 交互点逻辑坐标 */
  position: Vec2;
  /** 允许触发交互的距离半径（逻辑像素） */
  triggerRadius: number;
  /** 是否已经触发或完成 */
  triggered: boolean;
  /** 可选显示标签（供 UI 提示使用） */
  label?: string;
}

/** 《浮屿风物手账》图鉴条目类型 */
export type JournalEntryType = 'sketch' | 'memory' | 'sound';

/** 《浮屿风物手账》单条记录 */
export interface JournalEntry {
  /** 条目唯一 ID */
  id: string;
  /** 图鉴类型：风物素描 / 记忆残页 / 声音标本 */
  type: JournalEntryType;
  /** 条目标题 */
  title: string;
  /** 叙事文案或手账批注 */
  description: string;
  /** 是否已收集解锁 */
  unlocked: boolean;
  /** 关联图片或音频资源路径（相对于 public/） */
  assetPath?: string;
}

/** 手账存档依赖的最小键值存储接口 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface JournalProgress {
  unlocked: number;
  total: number;
}

/** 明信片以场景提供的幕 ID 索引 */
export interface PostcardState {
  unlocked: boolean;
  message: string;
}

export type SignpostId = 'signpost_1' | 'signpost_2' | 'signpost_3';

/** 角度以度为单位，读出的状态使用 [0, 360) */
export interface SignpostState {
  angle: number;
  targetAngle: number;
}

export interface Act1PuzzleState {
  windLogRead: boolean;
  steleRevealed: boolean;
  signposts: Record<SignpostId, SignpostState>;
  cloudBridgeAppeared: boolean;
  act1_completed: boolean;
  collectedFeatherIds: readonly string[];
}

export interface Act1PuzzleSave {
  windLogRead: boolean;
  steleRevealed: boolean;
  signpostAngles: Record<SignpostId, number>;
  featherIds: readonly string[];
}

export interface Act1Progress {
  location: 'act1_outdoor' | 'act1_indoor';
  player: { position: Vec2; facing: FacingDirection };
  puzzle: Act1PuzzleSave;
}

export type Act2Symbol = 'rain' | 'tea' | 'book' | 'lantern';
export type Act2BookmarkId = 'blue_hydrangea' | 'dry_ginkgo' | 'green_fern';
export type Act2KeepsakeId = 'rain_keepsake_01' | 'rain_keepsake_02' | 'rain_keepsake_03' | 'rain_keepsake_04';

export interface Act2PuzzleSave {
  windowProgress: number;
  books: readonly Act2Symbol[];
  bookmarks: readonly Act2BookmarkId[];
  keepsakes: readonly Act2KeepsakeId[];
}

export type Act2PuzzleEvent =
  | { type: 'clueRevealed'; order: readonly Act2Symbol[] }
  | { type: 'bookAligned'; book: Act2Symbol; index: number }
  | { type: 'act2Solved' };
