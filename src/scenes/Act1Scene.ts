import {
  Circle,
  Container,
  Graphics,
  MeshRope,
  Point,
  Sprite,
  Text,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';
import type { AudioManager } from '../audio/AudioManager';
import type { CameraController } from '../core/CameraController';
import { LanternFollow } from '../core/LanternFollow';
import type { PuzzleEngine } from '../core/PuzzleEngine';
import { ScarfPhysics } from '../core/ScarfPhysics';
import type { InteractableItem, MaisuiActionState, PlayerState, Vec2 } from '../core/types';
import act1Config from '../data/act1.json';
import { preloadTextures } from './assetPath';
import { isTouchDevice } from '../ui/platform';

export interface Act1SceneCallbacks {
  onInteract: (item: InteractableItem) => void;
  onCollectFeather: (featherId: string, source: 'click' | 'bench_butterflies') => void;
  onStatusToast: (text: string) => void;
}

interface FloatingSeed {
  g: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface LightButterfly {
  g: Graphics;
  baseX: number;
  baseY: number;
  phase: number;
  speed: number;
}

interface FeatherNode {
  id: string;
  assetPath: string;
  container: Container;
  x: number;
  baseY: number;
  depthY: number;
  phase: number;
}

const WORLD_WIDTH = act1Config.worldWidth;
const LOGICAL_HEIGHT = act1Config.logicalHeight;

// 2.5D 可行走纵深与严格悬崖边界（石拱门及断桥段抬高并收窄至中线石板路面，绝不踩空外侧矮墙）
const MIN_WALK_X = 135;
const MAX_WALK_X_BEFORE_BRIDGE = 4040; // 穿过石拱门洞后锁死在断桥缺口中线边，绝不悬空
const MAX_WALK_X_WITH_BRIDGE = 4660;   // 云桥浮现后顺斜向青苔云桥中线向右上行走
const WALK_MIN_Y = 775;
const WALK_MAX_Y = 955;
const SIGNPOST_BASE_Y = 845;           // 背景木路标底座 Y 坐标（用于动态前后遮挡）
const FEATHER_PICKUP_RADIUS = 165;

const MAISUI_BASE_HEIGHT = 212;
const LANTERN_HEIGHT = 66;
const SCARF_THICKNESS = 20;            // MeshRope 围巾在标准深度下的视觉宽度（贴合立绘领口）
const SCARF_SUBDIVISIONS = 4;          // 7 节点 → 25 个平滑样条控制点
const CLOUD_BRIDGE_PATH = 'assets/scenes/act1/cloud_bridge.png';
const SCARF_TAIL_PATH = 'assets/characters/maisui/scarf_tail.png';

/**
 * 麦穗各姿态独立脖颈围巾锚点偏移表（基于 212px 基准身高，面向右侧时的后移 X 与上移 Y）
 * calmDrape = true 表示蹲下/静坐时降低风力影响，让围巾自然轻柔下垂收束
 */
const SCARF_NECK_OFFSETS: Record<
  MaisuiActionState,
  { backX: number; upY: number; calmDrape: boolean }
> = {
  idle: { backX: 12, upY: 153, calmDrape: false },
  walk: { backX: 13, upY: 151, calmDrape: false },
  inspect: { backX: -6, upY: 100, calmDrape: true },
  sit: { backX: 24, upY: 127, calmDrape: true },
  raise_lantern: { backX: 14, upY: 148, calmDrape: false },
  read: { backX: 12, upY: 153, calmDrape: false },
};

function getInteractionLabel(id: string, fallback: string): string {
  return act1Config.interactions.find(i => i.id === id)?.label ?? fallback;
}

/** 限制 2.5D 行走坐标在合法陆地、石拱门正中石板路或斜向云桥中线范围内 */
function clampWalkPosition(x: number, y: number, bridgeAppeared: boolean): Vec2 {
  const maxX = bridgeAppeared ? MAX_WALK_X_WITH_BRIDGE : MAX_WALK_X_BEFORE_BRIDGE;
  const cx = Math.max(MIN_WALK_X, Math.min(maxX, x));

  let minY = WALK_MIN_Y;
  let maxY = WALK_MAX_Y;

  if (cx > 3480 && cx <= 3760) {
    // 进入石拱门前：从草坡石板路平滑抬高并收窄至拱门正中央路面
    const t = (cx - 3480) / (3760 - 3480);
    minY = WALK_MIN_Y + (668 - WALK_MIN_Y) * t;
    maxY = WALK_MAX_Y + (706 - WALK_MAX_Y) * t;
  } else if (cx > 3760 && cx <= 4040) {
    // 穿过石拱门洞至断桥缺口：严格锁死在桥面中线，与上移对齐后的云桥上表面齐平衔接
    const t = (cx - 3760) / (4040 - 3760);
    minY = 668 + (574 - 668) * t;
    maxY = 706 + (606 - 706) * t;
  } else if (cx > 4040) {
    // 顺着上移对齐后的斜向水彩云桥中线（同步上移 32px）自然延伸
    const t = Math.min(1, (cx - 4040) / (MAX_WALK_X_WITH_BRIDGE - 4040));
    const centerY = 590 - t * 228;
    minY = centerY - 18;
    maxY = centerY + 18;
  }

  const cy = Math.max(minY, Math.min(maxY, y));
  return { x: cx, y: cy };
}

/** 根据脚底 Y 坐标计算 2.5D 近大远小缩放比（0.90 ~ 1.05） */
function computeDepthScale(y: number): number {
  const t = Math.max(0, Math.min(1, (y - WALK_MIN_Y) / (WALK_MAX_Y - WALK_MIN_Y)));
  return 0.9 + t * 0.15;
}

/** 对物理节点数组做 Catmull-Rom 样条细化，得到连续柔顺的丝带中轴点 */
function buildSmoothSpine(points: readonly Vec2[], subdivisions = 4): Vec2[] {
  if (points.length < 2) return [...points];
  const result: Vec2[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      result.push({ x, y });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/**
 * 第一幕《青草旧驿》2.5D 水彩实机长卷场景
 */
export class Act1Scene {
  public readonly container = new Container();

  private readonly bgFallback = new Graphics();
  private readonly mainWorldLayer = new Container();
  private readonly bgScrollContainer = new Container();
  private readonly cloudBridgeContainer = new Container();
  private readonly depthWorldLayer = new Container();
  private readonly signpost1Occlusion = new Container();
  private readonly signpost2Occlusion = new Container();
  private readonly archwayOcclusionLayer = new Container();
  private readonly steleGlowGraphics = new Graphics();
  private readonly dandelionSeedsContainer = new Container();
  private readonly butterflyContainer = new Container();
  private readonly foregroundMoteLayer = new Container();
  private readonly hitAreaLayer = new Graphics();

  // 水彩云桥贴图与左向右渐现遮罩
  private cloudBridgeSprite: Sprite | null = null;
  private cloudBridgeMask: Graphics | null = null;
  private bridgeFluffSpawned = false;

  // 主角麦穗（真实 8 张透明 PNG + PixiJS v8 MeshRope 水彩围巾 + 真实风灯贴图与琥珀呼吸光晕）
  private readonly scarfLayer = new Container();
  private scarfRope: MeshRope | null = null;
  private scarfRopePoints: Point[] = [];
  private scarfTexHeight = 1;
  private readonly playerContainer = new Container();
  private readonly maisuiShadow = new Graphics();
  private maisuiSprite: Sprite | null = null;
  private readonly lanternContainer = new Container();
  private readonly lanternGlow = new Graphics();
  private lanternSprite: Sprite | null = null;

  // 轻盈无框悬浮交互提示语（带避让麦穗逻辑）
  private readonly promptContainer = new Container();
  private readonly promptText: Text;
  private promptCurrentY = 0;

  private readonly scarfPhysics = new ScarfPhysics(7);
  private readonly lanternFollow = new LanternFollow();
  private readonly interactables: InteractableItem[];
  private readonly feathers: FeatherNode[] = [];
  private readonly seeds: FloatingSeed[] = [];
  private readonly butterflies: LightButterfly[] = [];
  private readonly motes: { g: Graphics; baseX: number; baseY: number; phase: number }[] = [];

  private readonly player: PlayerState = {
    position: { x: 250, y: 862 },
    facing: 1,
    action: 'idle',
    targetPosition: null,
  };

  private maisuiTextures: {
    idle: Texture | null;
    walk: Texture[];
    inspect: Texture | null;
    sit: Texture | null;
    raiseLantern: Texture | null;
  } = {
    idle: null,
    walk: [],
    inspect: null,
    sit: null,
    raiseLantern: null,
  };

  private readonly keysPressed = new Set<string>();
  private logicalWidth = 1920;
  private viewportScale = 1;
  private time = 0;
  private walkAnimTime = 0;
  private inspectTimer = 0;
  private continuousSitTimer = 0;
  private benchButterfliesSpawned = false;
  private stepSoundTimer = 0;
  private bridgeRevealProgress = 0;
  private activeInteractable: InteractableItem | null = null;
  private activeFeather: FeatherNode | null = null;
  private pendingFeatherPickup: FeatherNode | null = null;

  // 指针拖拽判定（空白处拖动看风景 vs 点击地面 2.5D 行走）
  private pointerDown = false;
  private pointerMoved = false;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private lastPointerX = 0;
  private assetsPreloaded = false;

  constructor(
    private readonly camera: CameraController,
    private readonly puzzleEngine: PuzzleEngine,
    private readonly audio: AudioManager,
    private readonly callbacks: Act1SceneCallbacks,
    initialLogicalWidth: number,
  ) {
    this.logicalWidth = initialLogicalWidth;

    this.interactables = [
      {
        id: 'dandelion',
        type: 'healing',
        position: { x: 340, y: 865 },
        triggerRadius: 135,
        triggered: false,
        label: getInteractionLabel('dandelion', '吹一吹蒲公英'),
      },
      {
        id: 'signpost_1',
        type: 'puzzle',
        position: { x: 530, y: 815 },
        triggerRadius: 125,
        triggered: false,
        label: '查看歪斜的路牌',
      },
      {
        id: 'skylark',
        type: 'collectible',
        position: { x: 1120, y: 855 },
        triggerRadius: 135,
        triggered: false,
        label: getInteractionLabel('skylark', '给打盹的小云雀盖片落叶'),
      },
      {
        id: 'postbox_door',
        type: 'door',
        position: { x: 1730, y: 792 },
        triggerRadius: 125,
        triggered: false,
        label: '推门进入青草邮亭',
      },
      {
        id: 'bench',
        type: 'healing',
        position: { x: 1895, y: 805 },
        triggerRadius: 105,
        triggered: false,
        label: getInteractionLabel('bench', '在旧木长椅上坐一会儿'),
      },
      {
        id: 'postbox',
        type: 'collectible',
        position: { x: 2045, y: 812 },
        triggerRadius: 105,
        triggered: false,
        label: getInteractionLabel('postbox', '轻轻摇一摇旧邮筒'),
      },
      {
        id: 'signpost_2',
        type: 'puzzle',
        position: { x: 2810, y: 815 },
        triggerRadius: 135,
        triggered: false,
        label: '拨正风向路牌',
      },
      {
        id: 'stele',
        type: 'puzzle',
        position: { x: 3365, y: 805 },
        triggerRadius: 155,
        triggered: false,
        label: '端详星纹石碑',
      },
      {
        id: 'broken_bridge',
        type: 'door',
        position: { x: 4045, y: 690 },
        triggerRadius: 175,
        triggered: false,
        label: getInteractionLabel('broken_bridge', '在崖边望一望远处'),
      },
    ];

    this.promptText = new Text({
      text: '',
      style: {
        fontFamily: '"Songti SC", "Noto Serif SC", "PingFang SC", serif',
        fontSize: 23,
        fill: 0xfffcf2,
        fontWeight: '500',
        letterSpacing: 1.5,
        dropShadow: {
          color: 0x261d14,
          blur: 8,
          distance: 2,
          alpha: 0.78,
        },
      },
    });
    this.promptText.anchor.set(0.5);

    this.depthWorldLayer.sortableChildren = true;
    this.depthWorldLayer.addChild(
      this.scarfLayer,
      this.playerContainer,
      this.lanternContainer,
    );

    // 非交互装饰层显式关闭事件，保证下层 hitAreaLayer 与上层羽毛/提示均可顺畅响应
    this.bgScrollContainer.eventMode = 'none';
    this.bgScrollContainer.interactiveChildren = false;
    this.cloudBridgeContainer.eventMode = 'none';
    this.cloudBridgeContainer.interactiveChildren = false;
    this.signpost1Occlusion.eventMode = 'none';
    this.signpost1Occlusion.interactiveChildren = false;
    this.signpost2Occlusion.eventMode = 'none';
    this.signpost2Occlusion.interactiveChildren = false;
    this.archwayOcclusionLayer.eventMode = 'none';
    this.archwayOcclusionLayer.interactiveChildren = false;
    this.foregroundMoteLayer.eventMode = 'none';
    this.foregroundMoteLayer.interactiveChildren = false;

    this.mainWorldLayer.addChild(
      this.bgScrollContainer,
      this.cloudBridgeContainer,
      this.steleGlowGraphics,
      this.depthWorldLayer,
      this.signpost1Occlusion,
      this.signpost2Occlusion,
      this.archwayOcclusionLayer,
      this.dandelionSeedsContainer,
      this.butterflyContainer,
      this.promptContainer,
    );

    // hitAreaLayer 位于 mainWorldLayer 之下，确保羽毛与交互提示优先响应鼠标/触屏点击
    this.container.addChild(
      this.bgFallback,
      this.hitAreaLayer,
      this.mainWorldLayer,
      this.foregroundMoteLayer,
    );

    this.initPlayerDisplay();
    this.initAmbientMotes();
    this.buildPromptBadge();
    this.bindInputEvents();
    this.resize(initialLogicalWidth, 1);
    this.syncPuzzleVisuals();
  }

  /** 进入第一幕前显式预加载所有水彩贴图，再创建 Sprite */
  async preload(): Promise<void> {
    if (this.assetsPreloaded) return;
    this.assetsPreloaded = true;
    await this.loadAllAssets();
  }

  get playerState(): Readonly<PlayerState> {
    return this.player;
  }

  /** Restore a checkpoint through the same walking bounds used during play. */
  restoreCheckpoint(checkpoint: Pick<PlayerState, 'position' | 'facing'>): void {
    const { position, facing } = checkpoint;
    this.player.position = clampWalkPosition(position.x, position.y, this.puzzleEngine.state.cloudBridgeAppeared);
    this.player.facing = facing;
    this.player.targetPosition = null;
    this.player.action = 'idle';
    this.pendingFeatherPickup = null;
    this.inspectTimer = 0;
    this.lanternFollow.setRaised(false);
    this.camera.snapToPlayer(this.player.position.x, facing);
    this.syncPuzzleVisuals();
  }

  resize(logicalWidth: number, scale: number): void {
    this.logicalWidth = Math.max(logicalWidth, 960);
    this.viewportScale = Math.max(scale, 0.1);

    this.bgFallback.clear();
    this.bgFallback.rect(0, 0, this.logicalWidth, LOGICAL_HEIGHT).fill(0xf6f1e7);

    this.hitAreaLayer.clear();
    this.hitAreaLayer.rect(0, 0, this.logicalWidth, LOGICAL_HEIGHT).fill({ color: 0x000000, alpha: 0.0001 });
  }

  setInputEnabled(enabled: boolean): void {
    this.hitAreaLayer.eventMode = enabled ? 'static' : 'none';
    this.promptContainer.eventMode = enabled ? 'static' : 'none';
    for (const f of this.feathers) {
      f.container.eventMode = enabled ? 'static' : 'none';
    }
    if (!enabled) {
      this.keysPressed.clear();
      this.pointerDown = false;
      this.camera.endDrag();
    }
  }

  handleKeyDown(code: string): void {
    const moveKeys = [
      'KeyA',
      'ArrowLeft',
      'KeyD',
      'ArrowRight',
      'KeyW',
      'ArrowUp',
      'KeyS',
      'ArrowDown',
    ];
    if (moveKeys.includes(code)) {
      this.keysPressed.add(code);
      this.player.targetPosition = null;
      this.pendingFeatherPickup = null;
      if (this.player.action === 'sit') {
        this.player.action = 'idle';
        this.continuousSitTimer = 0;
      }
    } else if (code === 'KeyL') {
      const nextRaised = !this.lanternFollow.state.isRaised;
      this.lanternFollow.setRaised(nextRaised);
      this.player.action = nextRaised ? 'raise_lantern' : 'idle';
      this.audio.setLanternHumIntensity(nextRaised ? 0.72 : 0.16);
      if (nextRaised) {
        this.callbacks.onStatusToast('麦穗举起麦苞风灯，暖琥珀色的微光在草坡上柔和散开。');
      }
    } else if (code === 'KeyE' || code === 'Space') {
      if (this.activeFeather) {
        this.collectFeatherNow(this.activeFeather);
      } else if (this.activeInteractable) {
        this.triggerInteractable(this.activeInteractable);
      }
    }
  }

  handleKeyUp(code: string): void {
    this.keysPressed.delete(code);
  }

  /** 播放短暂观察动作 */
  triggerInspectPose(durationSeconds = 1.6): void {
    this.inspectTimer = durationSeconds;
    this.player.action = 'inspect';
  }

  /** 主角在旧长椅上小憩（精准落在旧邮亭外木长椅座板上） */
  sitOnBench(): void {
    this.player.targetPosition = null;
    this.player.position.x = 1908;
    this.player.position.y = 805;
    this.player.facing = 1;
    this.player.action = 'sit';
    this.continuousSitTimer = 0;
    this.lanternFollow.setRaised(false);
  }

  /** 吹散蒲公英粒子（也可用于云桥浮现时飘过柔和蒲公英绒毛） */
  spawnDandelionBurst(originX = 340, originY = 840, count = 20): void {
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      g.moveTo(0, 0).lineTo(0, 9).stroke({ width: 1.2, color: 0xfffaf0, alpha: 0.9 });
      g.moveTo(0, 0).lineTo(-5, -4).stroke({ width: 1, color: 0xfffdf6, alpha: 0.85 });
      g.moveTo(0, 0).lineTo(5, -4).stroke({ width: 1, color: 0xfffdf6, alpha: 0.85 });
      g.circle(0, 10, 2).fill({ color: 0xffe8a3, alpha: 0.9 });
      g.x = originX + (Math.random() - 0.5) * 90;
      g.y = originY + (Math.random() - 0.5) * 60;
      this.dandelionSeedsContainer.addChild(g);
      this.seeds.push({
        g,
        vx: 42 + Math.random() * 88,
        vy: -26 - Math.random() * 48,
        life: 0,
        maxLife: 2.5 + Math.random() * 1.6,
      });
    }
  }

  /** 同步石碑显影、羽毛收集隐藏与云桥状态 */
  syncPuzzleVisuals(): void {
    const state = this.puzzleEngine.state;
    const collected = new Set(state.collectedFeatherIds);
    for (const feather of this.feathers) {
      feather.container.visible = !collected.has(feather.id);
    }

    const bridgeItem = this.interactables.find(item => item.id === 'broken_bridge');
    if (bridgeItem) {
      bridgeItem.label = state.cloudBridgeAppeared
        ? '踏上微光云桥'
        : getInteractionLabel('broken_bridge', '在崖边望一望远处');
      bridgeItem.position.x = state.cloudBridgeAppeared ? 4308 : 4040;
      bridgeItem.position.y = state.cloudBridgeAppeared ? 563 : 658;
    }
  }

  update(dt: number): void {
    this.time += dt;

    // 1. 2.5D 主角双轴移动逻辑（WASD / 方向键 / 点击地面任意可行走位置）
    const walkSpeedX = 290;
    const walkSpeedY = 175;
    let velocityX = 0;
    let velocityY = 0;

    const movingLeft = this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft');
    const movingRight = this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight');
    const movingUp = this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp');
    const movingDown = this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown');

    if (movingLeft && !movingRight) {
      velocityX = -walkSpeedX;
      this.player.facing = -1;
    } else if (movingRight && !movingLeft) {
      velocityX = walkSpeedX;
      this.player.facing = 1;
    }

    if (movingUp && !movingDown) {
      velocityY = -walkSpeedY;
    } else if (movingDown && !movingUp) {
      velocityY = walkSpeedY;
    }

    if (velocityX === 0 && velocityY === 0 && this.player.targetPosition) {
      const dx = this.player.targetPosition.x - this.player.position.x;
      const dy = this.player.targetPosition.y - this.player.position.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 9) {
        const clamped = clampWalkPosition(
          this.player.targetPosition.x,
          this.player.targetPosition.y,
          this.puzzleEngine.state.cloudBridgeAppeared,
        );
        this.player.position.x = clamped.x;
        this.player.position.y = clamped.y;
        this.player.targetPosition = null;
      } else {
        const speed = Math.min(walkSpeedX, dist / Math.max(dt, 0.016));
        velocityX = (dx / dist) * speed;
        velocityY = (dy / dist) * Math.min(walkSpeedY, speed);
        if (Math.abs(dx) > 4) {
          this.player.facing = dx > 0 ? 1 : -1;
        }
      }
    }

    const isMoving = Math.abs(velocityX) > 1 || Math.abs(velocityY) > 1;
    if (isMoving) {
      const next = clampWalkPosition(
        this.player.position.x + velocityX * dt,
        this.player.position.y + velocityY * dt,
        this.puzzleEngine.state.cloudBridgeAppeared,
      );
      this.player.position.x = next.x;
      this.player.position.y = next.y;
      this.player.action = this.lanternFollow.state.isRaised ? 'raise_lantern' : 'walk';
      this.continuousSitTimer = 0;
      this.inspectTimer = 0;
      this.walkAnimTime += dt;
      this.stepSoundTimer -= dt;
      if (this.stepSoundTimer <= 0) {
        this.audio.playStep();
        this.stepSoundTimer = 0.34;
      }
    } else {
      this.stepSoundTimer = 0;
      if (this.inspectTimer > 0) {
        this.inspectTimer -= dt;
        this.player.action = 'inspect';
      } else if (this.player.action === 'walk' || this.player.action === 'inspect') {
        this.player.action = this.lanternFollow.state.isRaised ? 'raise_lantern' : 'idle';
      }
    }

    // 静坐 5 秒彩蛋：唤出光蝶并收集绿羽
    if (this.player.action === 'sit') {
      this.continuousSitTimer += dt;
      if (this.continuousSitTimer >= 5 && !this.benchButterfliesSpawned) {
        this.benchButterfliesSpawned = true;
        this.spawnLightButterflies();
        this.callbacks.onCollectFeather('feather_bench', 'bench_butterflies');
      }
    }

    // 2. 更新镜头与前景微光视差
    const camState = this.camera.update(dt, this.player.position.x, this.player.facing);
    this.mainWorldLayer.x = -camState.x;
    this.foregroundMoteLayer.x = -camState.x * 1.15;

    // 3. 2.5D 纵深近大远小缩放与 Z-index 排序
    const depthScale = computeDepthScale(this.player.position.y);
    // 坐姿锚点整体下移约 50px（较原 -22 改为 +28），让臀部稳稳落在木长椅座板上、双脚垂在椅沿前
    const sitOffsetY = this.player.action === 'sit' ? 28 * depthScale : 0;

    this.playerContainer.x = this.player.position.x;
    this.playerContainer.y = this.player.position.y + sitOffsetY;
    this.playerContainer.zIndex = this.player.position.y;
    // 围巾置于麦穗身体图层之后、背景之上，自然衔接领口
    this.scarfLayer.zIndex = this.player.position.y - 1;
    this.lanternContainer.zIndex = this.player.position.y + 4;

    this.maisuiShadow.scale.set(depthScale);
    this.maisuiShadow.alpha = this.player.action === 'sit' ? 0.14 : 0.28;
    this.updateMaisuiSprite(depthScale);

    // 按当前姿态查表计算脖颈围巾锚点，确保蹲下/静坐时严丝合缝贴紧领口
    const neckCfg = SCARF_NECK_OFFSETS[this.player.action] ?? SCARF_NECK_OFFSETS.idle;
    const scarfAnchor = {
      x: this.player.position.x - this.player.facing * neckCfg.backX * depthScale,
      y: this.player.position.y + sitOffsetY - neckCfg.upY * depthScale,
    };
    this.scarfPhysics.update(
      dt,
      scarfAnchor,
      neckCfg.calmDrape ? 0 : velocityX,
      this.player.facing,
    );
    this.updateScarfMeshRope(depthScale, scarfAnchor, neckCfg.calmDrape);

    const lanternState = this.lanternFollow.update(
      dt,
      { x: this.player.position.x, y: this.player.position.y + sitOffsetY - 40 * depthScale },
      this.player.facing,
    );
    this.updateLantern(lanternState.position.x, lanternState.position.y, lanternState.glowRadius, depthScale);

    // 4. 更新动态路标前后遮挡、场景氛围、新版水彩云桥与自动靠近拾取羽毛
    this.signpost1Occlusion.visible = this.player.position.y < SIGNPOST_BASE_Y;
    this.signpost2Occlusion.visible = this.player.position.y < SIGNPOST_BASE_Y;

    if (this.pendingFeatherPickup) {
      if (!this.pendingFeatherPickup.container.visible) {
        this.pendingFeatherPickup = null;
      } else {
        const dist = Math.hypot(
          this.player.position.x - this.pendingFeatherPickup.x,
          this.player.position.y - this.pendingFeatherPickup.depthY,
        );
        if (dist <= FEATHER_PICKUP_RADIUS) {
          const target = this.pendingFeatherPickup;
          this.pendingFeatherPickup = null;
          this.player.targetPosition = null;
          this.collectFeatherNow(target);
        }
      }
    }

    this.updateFeathers();
    this.updateSteleGlow();
    this.updateCloudBridge(dt);
    this.updateDandelionSeeds(dt);
    this.updateButterflies();
    this.updateMotes();
    this.updateActiveInteractable(dt, depthScale);
  }

  private async loadAllAssets(): Promise<void> {
    const { assets, puzzle } = act1Config;

    const allPaths: string[] = [
      assets.outdoorBackgrounds[0],
      assets.outdoorBackgrounds[1],
      CLOUD_BRIDGE_PATH,
      SCARF_TAIL_PATH,
      assets.maisui.idle,
      ...assets.maisui.walk,
      assets.maisui.inspect,
      assets.maisui.sit,
      assets.maisui.raiseLantern,
      assets.lantern,
      assets.skylarkNest,
      ...puzzle.featherCollection.items.map(item => item.assetPath),
    ];

    const textures = await preloadTextures(allPaths);

    // 1. 加载两段水彩背景并按高度 1080px 等比缩放水平无缝羽化拼接
    const tex1 = textures.get(assets.outdoorBackgrounds[0]);
    const tex2 = textures.get(assets.outdoorBackgrounds[1]);
    if (tex1 && tex2) {
      const sprite1 = new Sprite(tex1);
      const scale1 = LOGICAL_HEIGHT / tex1.height;
      sprite1.scale.set(scale1);
      sprite1.x = 0;
      sprite1.y = 0;

      const sprite2 = new Sprite(tex2);
      const scale2 = LOGICAL_HEIGHT / tex2.height;
      sprite2.scale.set(scale2);
      const width2 = tex2.width * scale2;
      sprite2.x = Math.max(0, WORLD_WIDTH - width2);
      sprite2.y = 0;

      const overlap = Math.max(120, tex1.width * scale1 - sprite2.x);
      const featherMask = this.createFeatherMaskSprite(width2, LOGICAL_HEIGHT, Math.min(overlap, 300));
      featherMask.x = sprite2.x;
      featherMask.y = 0;
      sprite2.mask = featherMask;

      this.bgScrollContainer.removeChildren();
      this.bgScrollContainer.addChild(sprite1, sprite2, featherMask);

      // 1b. 左段与右段背景木路标动态前后遮罩层（精准扣出木柱与木牌，按 playerY < SIGNPOST_BASE_Y 切换）
      const sp1Sprite = new Sprite(tex1);
      sp1Sprite.scale.set(scale1);
      sp1Sprite.x = 0;
      sp1Sprite.y = 0;
      const sp1Mask = new Graphics();
      sp1Mask
        .poly([
          440, 562,
          512, 560,
          510, 536,
          548, 536,
          548, 558,
          622, 578,
          556, 622,
          566, 848,
          518, 848,
          506, 632,
          440, 628,
        ])
        .fill(0xffffff);
      sp1Sprite.mask = sp1Mask;
      this.signpost1Occlusion.removeChildren();
      this.signpost1Occlusion.addChild(sp1Sprite, sp1Mask);

      const sp2Sprite = new Sprite(tex2);
      sp2Sprite.scale.set(scale2);
      sp2Sprite.x = sprite2.x;
      sp2Sprite.y = 0;
      const sp2Offset = sprite2.x;
      const sp2Mask = new Graphics();
      sp2Mask
        .poly([
          sp2Offset + 440, 562,
          sp2Offset + 512, 560,
          sp2Offset + 510, 536,
          sp2Offset + 548, 536,
          sp2Offset + 548, 558,
          sp2Offset + 622, 578,
          sp2Offset + 556, 622,
          sp2Offset + 566, 848,
          sp2Offset + 518, 848,
          sp2Offset + 506, 632,
          sp2Offset + 440, 628,
        ])
        .fill(0xffffff);
      sp2Sprite.mask = sp2Mask;
      this.signpost2Occlusion.removeChildren();
      this.signpost2Occlusion.addChild(sp2Sprite, sp2Mask);

      // 1c. 石拱门右侧竖直石柱、垂落藤蔓及相连外侧矮石墙前景遮罩（绝不覆盖桥面中线与右侧断桥石面）
      const pillarOverlay = new Sprite(tex2);
      pillarOverlay.scale.set(scale2);
      pillarOverlay.x = sprite2.x;
      pillarOverlay.y = 0;

      const pillarMask = new Graphics();
      pillarMask
        .poly([
          3856, 438,
          3924, 442,
          3930, 620,
          3942, 712,
          3898, 765,
          3765, 792,
          3735, 745,
          3856, 682,
          3854, 560,
        ])
        .fill(0xffffff);
      pillarOverlay.mask = pillarMask;

      this.archwayOcclusionLayer.removeChildren();
      this.archwayOcclusionLayer.addChild(pillarOverlay, pillarMask);
    }

    // 2b. 使用 PixiJS v8 MeshRope 初始化手绘水彩围巾（scarf_tail.png）
    const scarfTex = textures.get(SCARF_TAIL_PATH);
    if (scarfTex) {
      this.scarfTexHeight = Math.max(scarfTex.height, 1);
      const totalPts = 6 * SCARF_SUBDIVISIONS + 1; // 7 节点细化为 25 个控制点
      this.scarfRopePoints = Array.from({ length: totalPts }, (_, i) => new Point(i * 6, 0));
      const rope = new MeshRope({
        texture: scarfTex,
        points: this.scarfRopePoints,
      });
      this.scarfRope = rope;
      this.scarfLayer.removeChildren();
      this.scarfLayer.addChild(rope);
    }

    // 2. 加载新版斜向水彩青苔古石云桥（上移 32px、左移 12px，与断桥上表面齐平共线）
    const bridgeTex = textures.get(CLOUD_BRIDGE_PATH);
    if (bridgeTex) {
      const bridge = new Sprite(bridgeTex);
      const targetWidth = 1120;
      const scale = targetWidth / Math.max(bridgeTex.width, 1);
      bridge.scale.set(scale);
      bridge.x = 3733;
      bridge.y = 233;
      bridge.alpha = 0;

      const mask = new Graphics();
      mask.x = bridge.x;
      mask.y = bridge.y;
      bridge.mask = mask;

      this.cloudBridgeSprite = bridge;
      this.cloudBridgeMask = mask;
      this.cloudBridgeContainer.removeChildren();
      this.cloudBridgeContainer.addChild(bridge, mask);
    }

    // 3. 麦穗 8 张透明底 PNG 与风灯贴图
    const idle = textures.get(assets.maisui.idle) ?? null;
    const walk = assets.maisui.walk
      .map(p => textures.get(p))
      .filter((t): t is Texture => Boolean(t));
    const inspect = textures.get(assets.maisui.inspect) ?? null;
    const sit = textures.get(assets.maisui.sit) ?? null;
    const raiseLantern = textures.get(assets.maisui.raiseLantern) ?? null;

    this.maisuiTextures = { idle, walk, inspect, sit, raiseLantern };
    if (idle) {
      if (this.maisuiSprite) this.maisuiSprite.destroy();
      const sprite = new Sprite(idle);
      sprite.anchor.set(0.5, 0.96);
      this.maisuiSprite = sprite;
      this.playerContainer.addChild(sprite);
      this.updateMaisuiSprite(computeDepthScale(this.player.position.y));
    }

    const lanternTex = textures.get(assets.lantern);
    if (lanternTex) {
      if (this.lanternSprite) this.lanternSprite.destroy();
      const sprite = new Sprite(lanternTex);
      sprite.anchor.set(0.5, 0.5);
      const lanternScale = LANTERN_HEIGHT / Math.max(lanternTex.height, 1);
      sprite.scale.set(lanternScale);
      this.lanternSprite = sprite;
      this.lanternContainer.addChild(sprite);
    }

    // 4. 左段草坡小云雀巢与三片浮动羽毛（参与 2.5D 纵深遮挡排序）
    const nestTex = textures.get(assets.skylarkNest);
    if (nestTex) {
      const nest = new Sprite(nestTex);
      nest.anchor.set(0.5, 0.9);
      const nestScale = 110 / Math.max(nestTex.height, 1);
      nest.scale.set(nestScale);
      nest.x = 1120;
      nest.y = 870;
      nest.zIndex = 870;
      this.depthWorldLayer.addChild(nest);
    }

    const featherPositions: Record<string, { x: number; y: number; depthY: number }> = {
      feather_dandelion: { x: 435, y: 810, depthY: 855 },
      feather_skylark: { x: 1215, y: 812, depthY: 862 },
      feather_bench: { x: 1965, y: 765, depthY: 805 },
    };

    for (const item of puzzle.featherCollection.items) {
      const tex = textures.get(item.assetPath);
      if (!tex) continue;

      const pos = featherPositions[item.id] ?? { x: 800, y: 810, depthY: 840 };
      const holder = new Container();
      holder.x = pos.x;
      holder.y = pos.y;
      holder.zIndex = pos.depthY;
      holder.eventMode = 'static';
      holder.cursor = 'pointer';
      holder.hitArea = new Circle(0, 0, 58);

      const aura = new Graphics();
      aura.circle(0, 0, 32).fill({ color: 0xffe49c, alpha: 0.24 });
      aura.circle(0, 0, 16).fill({ color: 0xfff8dc, alpha: 0.42 });

      const spr = new Sprite(tex);
      spr.anchor.set(0.5);
      const fScale = 56 / Math.max(tex.height, 1);
      spr.scale.set(fScale);

      holder.addChild(aura, spr);

      const featherNode: FeatherNode = {
        id: item.id,
        assetPath: item.assetPath,
        container: holder,
        x: pos.x,
        baseY: pos.y,
        depthY: pos.depthY,
        phase: Math.random() * Math.PI * 2,
      };

      // 在 pointerdown 中拦截传播，防止触发底层地面行走；近处直接拾取，远处自动引导走近拾取
      holder.on('pointerdown', (event: FederatedPointerEvent) => {
        event.stopPropagation();
        this.audio.unlock();
        if (!featherNode.container.visible) return;

        const dist = Math.hypot(
          this.player.position.x - featherNode.x,
          this.player.position.y - featherNode.depthY,
        );
        if (dist <= FEATHER_PICKUP_RADIUS) {
          this.pendingFeatherPickup = null;
          this.collectFeatherNow(featherNode);
        } else {
          this.pendingFeatherPickup = featherNode;
          this.player.targetPosition = clampWalkPosition(
            featherNode.x,
            featherNode.depthY,
            this.puzzleEngine.state.cloudBridgeAppeared,
          );
          if (this.player.action === 'sit') {
            this.player.action = 'walk';
            this.continuousSitTimer = 0;
          }
        }
      });

      this.depthWorldLayer.addChild(holder);
      this.feathers.push(featherNode);
    }

    this.syncPuzzleVisuals();
  }

  private createFeatherMaskSprite(width: number, height: number, featherPx: number): Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(width));
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
      const stop = Math.min(0.45, featherPx / canvas.width);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(stop, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,1)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const maskSprite = new Sprite(Texture.from(canvas));
    maskSprite.width = width;
    maskSprite.height = height;
    return maskSprite;
  }

  private initPlayerDisplay(): void {
    this.maisuiShadow.ellipse(0, 4, 44, 11).fill({ color: 0x4b5844, alpha: 0.28 });
    this.playerContainer.addChild(this.maisuiShadow);
    this.lanternContainer.addChild(this.lanternGlow);
  }

  private updateMaisuiSprite(depthScale: number): void {
    if (!this.maisuiSprite) return;
    let targetTex: Texture | null = this.maisuiTextures.idle;
    if (this.player.action === 'walk' && this.maisuiTextures.walk.length > 0) {
      const frame = Math.floor(this.walkAnimTime * 6.5) % this.maisuiTextures.walk.length;
      targetTex = this.maisuiTextures.walk[frame];
    } else if (this.player.action === 'inspect' && this.maisuiTextures.inspect) {
      targetTex = this.maisuiTextures.inspect;
    } else if (this.player.action === 'sit' && this.maisuiTextures.sit) {
      targetTex = this.maisuiTextures.sit;
    } else if (this.player.action === 'raise_lantern' && this.maisuiTextures.raiseLantern) {
      targetTex = this.maisuiTextures.raiseLantern;
    }

    if (targetTex && this.maisuiSprite.texture !== targetTex) {
      this.maisuiSprite.texture = targetTex;
    }
    if (targetTex && targetTex.height > 0) {
      const baseScale = (MAISUI_BASE_HEIGHT * depthScale) / targetTex.height;
      this.maisuiSprite.scale.set(baseScale * this.player.facing, baseScale);
    }
  }

  /**
   * 更新 PixiJS v8 MeshRope 水彩围巾节点：
   * 将 ScarfPhysics 的 7 个节点做 Catmull-Rom 样条细化为 25 点并直接写入 MeshRope.points；
   * 蹲下/静坐时降低风力影响并柔和下垂收束，绝不悬空或僵直翘起。
   */
  private updateScarfMeshRope(depthScale: number, anchor: Vec2, calmDrape: boolean): void {
    if (!this.scarfRope || this.scarfRopePoints.length < 2) return;
    const rawNodes = this.scarfPhysics.nodes;
    if (rawNodes.length < 2) return;

    const controlPoints: Vec2[] = rawNodes.map((n, idx) => {
      if (!calmDrape) return n.position;
      // 蹲下与静坐时让围巾紧贴领口自然向下轻垂，微风仅带来极轻摆动
      const restX =
        anchor.x -
        this.player.facing * (3 + idx * 3.8) * depthScale +
        Math.sin(this.time * 1.4 + idx * 0.55) * 1.3;
      const restY = anchor.y + idx * 9.8 * depthScale;
      return {
        x: n.position.x * 0.16 + restX * 0.84,
        y: n.position.y * 0.16 + restY * 0.84,
      };
    });

    const spine = buildSmoothSpine(controlPoints, SCARF_SUBDIVISIONS);
    const ropeScale = (SCARF_THICKNESS * depthScale) / this.scarfTexHeight;
    this.scarfRope.scale.set(ropeScale);

    const invScale = 1 / Math.max(ropeScale, 0.0001);
    const count = Math.min(this.scarfRopePoints.length, spine.length);
    for (let i = 0; i < count; i++) {
      this.scarfRopePoints[i].set(spine[i].x * invScale, spine[i].y * invScale);
    }
  }

  private updateLantern(x: number, y: number, glowRadius: number, depthScale: number): void {
    this.lanternContainer.x = x;
    this.lanternContainer.y = y;
    this.lanternContainer.scale.set(depthScale);

    const breathe = 1 + 0.06 * Math.sin(this.time * 2.3);
    const r = glowRadius * breathe;
    const g = this.lanternGlow;
    g.clear();
    g.circle(0, 4, r * 1.15).fill({ color: 0xffc96b, alpha: 0.1 });
    g.circle(0, 4, r * 0.72).fill({ color: 0xffdc85, alpha: 0.18 });
    g.circle(0, 4, r * 0.38).fill({ color: 0xfff3c6, alpha: 0.34 });
  }

  private updateFeathers(): void {
    for (const f of this.feathers) {
      if (!f.container.visible) continue;
      f.container.y = f.baseY + Math.sin(this.time * 2.3 + f.phase) * 8;
      f.container.rotation = Math.sin(this.time * 1.6 + f.phase) * 0.14;
    }
  }

  private updateSteleGlow(): void {
    const g = this.steleGlowGraphics;
    g.clear();
    if (!this.puzzleEngine.state.steleRevealed) return;
    const pulse = 0.55 + 0.35 * Math.sin(this.time * 2.6);
    g.circle(3365, 675, 82).fill({ color: 0xffdf85, alpha: 0.18 * pulse });
    g.circle(3365, 675, 38).fill({ color: 0xfff6d1, alpha: 0.28 * pulse });
  }

  /**
   * 新版水彩青苔古石云桥：从左到右柔和淡入浮现，伴随几缕蒲公英绒毛缓缓飘过
   */
  private updateCloudBridge(dt: number): void {
    const appeared = this.puzzleEngine.state.cloudBridgeAppeared;
    if (appeared && this.bridgeRevealProgress < 1) {
      this.bridgeRevealProgress = Math.min(1, this.bridgeRevealProgress + dt * 0.55);
      if (!this.bridgeFluffSpawned) {
        this.bridgeFluffSpawned = true;
        this.spawnDandelionBurst(3920, 770, 12);
      }
    }

    if (!this.cloudBridgeSprite || !this.cloudBridgeMask) return;

    if (this.bridgeRevealProgress <= 0.005) {
      this.cloudBridgeSprite.alpha = 0;
      return;
    }

    this.cloudBridgeSprite.alpha = Math.min(1, this.bridgeRevealProgress * 1.15);
    const fullW = this.cloudBridgeSprite.width;
    const fullH = this.cloudBridgeSprite.height;
    this.cloudBridgeMask.clear();
    this.cloudBridgeMask.rect(0, 0, fullW * this.bridgeRevealProgress, fullH).fill(0xffffff);
  }

  private spawnLightButterflies(): void {
    for (let i = 0; i < 6; i++) {
      const g = new Graphics();
      g.ellipse(-5, 0, 7, 4).fill({ color: 0xfff3bf, alpha: 0.85 });
      g.ellipse(5, 0, 7, 4).fill({ color: 0xffe08a, alpha: 0.85 });
      g.circle(0, 0, 14).fill({ color: 0xffea9f, alpha: 0.2 });
      const baseX = 1860 + Math.random() * 110;
      const baseY = 670 - Math.random() * 75;
      g.x = baseX;
      g.y = baseY;
      this.butterflyContainer.addChild(g);
      this.butterflies.push({
        g,
        baseX,
        baseY,
        phase: Math.random() * Math.PI * 2,
        speed: 1.8 + Math.random() * 1.4,
      });
    }
  }

  private updateButterflies(): void {
    for (const b of this.butterflies) {
      b.g.x = b.baseX + Math.sin(this.time * b.speed + b.phase) * 34;
      b.g.y = b.baseY + Math.cos(this.time * b.speed * 1.2 + b.phase) * 18;
      b.g.scale.x = 0.65 + 0.35 * Math.abs(Math.sin(this.time * 9 + b.phase));
    }
  }

  private updateDandelionSeeds(dt: number): void {
    for (let i = this.seeds.length - 1; i >= 0; i--) {
      const seed = this.seeds[i];
      seed.life += dt;
      seed.g.x += (seed.vx + Math.sin(this.time * 3.8 + i) * 16) * dt;
      seed.g.y += seed.vy * dt;
      seed.g.alpha = Math.max(0, 1 - seed.life / seed.maxLife);
      if (seed.life >= seed.maxLife) {
        seed.g.destroy();
        this.seeds.splice(i, 1);
      }
    }
  }

  private initAmbientMotes(): void {
    for (let i = 0; i < 30; i++) {
      const m = new Graphics();
      const r = 2 + Math.random() * 3.2;
      m.circle(0, 0, r * 2.4).fill({ color: 0xffe49e, alpha: 0.18 });
      m.circle(0, 0, r).fill({ color: 0xfff8dc, alpha: 0.78 });
      const baseX = Math.random() * 5200;
      const baseY = 200 + Math.random() * 680;
      m.x = baseX;
      m.y = baseY;
      this.foregroundMoteLayer.addChild(m);
      this.motes.push({ g: m, baseX, baseY, phase: Math.random() * Math.PI * 2 });
    }
  }

  private updateMotes(): void {
    for (const mote of this.motes) {
      mote.g.x = mote.baseX + Math.sin(this.time * 0.7 + mote.phase) * 20;
      mote.g.y = mote.baseY + Math.cos(this.time * 0.55 + mote.phase) * 16;
      mote.g.alpha = 0.24 + 0.48 * (0.5 + 0.5 * Math.sin(this.time * 1.8 + mote.phase));
    }
  }

  private buildPromptBadge(): void {
    this.promptContainer.addChild(this.promptText);
    this.promptContainer.visible = false;
    this.promptContainer.cursor = 'pointer';
    this.promptContainer.eventMode = 'static';
    this.promptContainer.on('pointerdown', event => {
      event.stopPropagation();
    });
    this.promptContainer.on('pointertap', event => {
      event.stopPropagation();
      if (this.activeFeather) {
        this.collectFeatherNow(this.activeFeather);
      } else if (this.activeInteractable) {
        this.triggerInteractable(this.activeInteractable);
      }
    });
  }

  private collectFeatherNow(feather: FeatherNode): void {
    this.triggerInspectPose(0.9);
    this.callbacks.onCollectFeather(feather.id, 'click');
  }

  /**
   * 轻盈悬浮微光文字 + 避让麦穗逻辑：
   * 优先检测身边未拾取的羽毛（支持按 E 或点击提示拾取），其次检测场景交互点。
   */
  private updateActiveInteractable(dt: number, depthScale: number): void {
    let nearestFeather: FeatherNode | null = null;
    let bestFeatherDist = Infinity;
    for (const f of this.feathers) {
      if (!f.container.visible) continue;
      const dist = Math.hypot(this.player.position.x - f.x, this.player.position.y - f.depthY);
      if (dist <= 115 && dist < bestFeatherDist) {
        bestFeatherDist = dist;
        nearestFeather = f;
      }
    }

    let nearest: InteractableItem | null = null;
    let bestDist = Infinity;

    for (const item of this.interactables) {
      const dist = Math.hypot(
        this.player.position.x - item.position.x,
        (this.player.position.y - item.position.y) * 1.15,
      );
      if (dist <= item.triggerRadius && dist < bestDist) {
        bestDist = dist;
        nearest = item;
      }
    }

    const useFeather = nearestFeather !== null && bestFeatherDist <= bestDist;
    const prevKey = this.activeFeather?.id ?? this.activeInteractable?.id ?? null;
    this.activeFeather = useFeather ? nearestFeather : null;
    this.activeInteractable = useFeather ? null : nearest;
    const nextKey = this.activeFeather?.id ?? this.activeInteractable?.id ?? null;
    const changed = prevKey !== nextKey;

    if (!this.activeFeather && !this.activeInteractable) {
      this.promptContainer.visible = false;
      return;
    }

    const targetX = this.activeFeather ? this.activeFeather.x : this.activeInteractable!.position.x;
    const baseAnchorY = this.activeFeather ? this.activeFeather.depthY : this.activeInteractable!.position.y;
    const touch = isTouchDevice();
    const label = this.activeFeather
      ? touch
        ? '✦ 拾起微光羽毛'
        : '✦ 拾起微光羽毛 [E]'
      : touch
        ? `✦ ${this.activeInteractable!.label ?? '互动'}`
        : `✦ ${this.activeInteractable!.label ?? '互动'} [E]`;

    if (this.promptText.text !== label) {
      this.promptText.text = label;
    }

    // 交互物件上方安全高度
    const objectSafeY = baseAnchorY - 215;
    // 避让麦穗头部：若麦穗横向接近，确保提示语至少高于麦穗头顶 54px
    const horizDist = Math.abs(this.player.position.x - targetX);
    const maisuiHeadTopY = this.player.position.y - MAISUI_BASE_HEIGHT * depthScale - 54;
    const targetY =
      horizDist < 170 ? Math.min(objectSafeY, maisuiHeadTopY) : objectSafeY;

    if (changed || !this.promptContainer.visible) {
      this.promptCurrentY = targetY;
    } else {
      this.promptCurrentY += (targetY - this.promptCurrentY) * Math.min(1, dt * 8);
    }

    this.promptContainer.x = targetX;
    this.promptContainer.y = this.promptCurrentY + Math.sin(this.time * 2.8) * 4;
    this.promptContainer.visible = true;
  }

  private triggerInteractable(item: InteractableItem): void {
    this.audio.unlock();
    item.triggered = true;
    this.callbacks.onInteract(item);
  }

  private bindInputEvents(): void {
    this.hitAreaLayer.eventMode = 'static';
    this.hitAreaLayer.cursor = 'grab';

    this.hitAreaLayer.on('pointerdown', (event: FederatedPointerEvent) => {
      this.audio.unlock();
      this.pointerDown = true;
      this.pointerMoved = false;
      this.pointerStartX = event.global.x / this.viewportScale;
      this.pointerStartY = event.global.y / this.viewportScale;
      this.lastPointerX = this.pointerStartX;
    });

    this.hitAreaLayer.on('globalpointermove', (event: FederatedPointerEvent) => {
      if (!this.pointerDown) return;
      const currentX = event.global.x / this.viewportScale;
      const currentY = event.global.y / this.viewportScale;
      const deltaFromStart = Math.hypot(currentX - this.pointerStartX, currentY - this.pointerStartY);

      if (!this.pointerMoved && deltaFromStart > 14) {
        this.pointerMoved = true;
        this.camera.startDrag();
        this.hitAreaLayer.cursor = 'grabbing';
      }

      if (this.pointerMoved) {
        this.camera.dragBy(currentX - this.lastPointerX);
      }
      this.lastPointerX = currentX;
    });

    const handlePointerUp = (event: FederatedPointerEvent) => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      this.hitAreaLayer.cursor = 'grab';

      if (this.pointerMoved) {
        this.camera.endDrag();
        return;
      }

      const logicalClickX = event.global.x / this.viewportScale;
      const logicalClickY = event.global.y / this.viewportScale;
      if (logicalClickY > 140) {
        this.pendingFeatherPickup = null;
        const worldTargetX = this.camera.state.x + logicalClickX;
        const clamped = clampWalkPosition(
          worldTargetX,
          logicalClickY,
          this.puzzleEngine.state.cloudBridgeAppeared,
        );
        this.player.targetPosition = clamped;
        if (this.player.action === 'sit') {
          this.player.action = 'walk';
          this.continuousSitTimer = 0;
        }
      }
    };

    this.hitAreaLayer.on('pointerup', handlePointerUp);
    this.hitAreaLayer.on('pointerupoutside', handlePointerUp);
  }
}
