import {
  Container,
  Graphics,
  MeshRope,
  Point,
  Rectangle,
  Sprite,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';
import { LanternFollow } from '../core/LanternFollow';
import { ScarfPhysics } from '../core/ScarfPhysics';
import type { FacingDirection, Vec2 } from '../core/types';
import act5Config from '../data/act5.json';
import type { Act5PuzzleEngine, Act5RoomId } from '../puzzles/Act5PuzzleEngine';
import { preloadTextures } from './assetPath';

export type Act5HotspotId =
  | 'wind_chimes_arch'
  | 'mint_postbox'
  | 'dock_dandelion'
  | 'to_meadow'
  | 'to_dock_from_meadow'
  | 'meadow_pinwheels'
  | 'meadow_dandelion'
  | 'meadow_butterfly'
  | 'to_greenhouse'
  | 'to_pavilion_from_meadow'
  | 'stained_glass'
  | 'muyue_moons'
  | 'gui_butterfly'
  | 'flower_bud'
  | 'watering_can'
  | 'gramophone'
  | 'to_meadow_from_greenhouse'
  | 'sundial'
  | 'zhibi_sketchbook'
  | 'pavilion_telescope'
  | 'pavilion_bell'
  | 'wish_ribbon'
  | 'to_meadow_from_pavilion'
  | 'dawn_departure';

interface Act5HotspotDef {
  readonly id: Act5HotspotId;
  readonly room: Act5RoomId;
  readonly x: number;
  readonly y: number;
  readonly walkTo: Vec2;
  readonly label: string;
  readonly kind: 'interact' | 'nav' | 'dawn';
  readonly arrowDeg?: number;
  readonly immediate?: boolean;
}

export interface Act5SceneCallbacks {
  onInteract: (hotspotId: Act5HotspotId) => void;
  onPinwheelPass?: () => void;
  canInteract: () => boolean;
}

const LOGICAL_HEIGHT = 1080;
const CHARACTER_BASE = 'assets/characters/maisui/';
const WALK_FRAMES = ['walk_1', 'walk_2', 'walk_3', 'walk_4'] as const;
const POSES = ['idle', 'inspect', 'raise_lantern', ...WALK_FRAMES] as const;
type Pose = (typeof POSES)[number];

const NECK_OFFSET: Record<'idle' | 'walk' | 'inspect' | 'raise_lantern', Vec2> = {
  idle: { x: 10, y: 105 },
  walk: { x: 12, y: 103 },
  inspect: { x: -4, y: 70 },
  raise_lantern: { x: 13, y: 104 },
};

/** 镜一 · 浅滩渡口严格可行走区段 [x, minY, maxY]（仅限干燥木栈道木板表面 + 右侧石板路，严禁入水/云海） */
const DOCK_WALK_BAND = [
  [0.155, 0.692, 0.715],
  [0.260, 0.680, 0.742],
  [0.380, 0.715, 0.790],
  [0.475, 0.745, 0.818],
  [0.535, 0.775, 0.860],
  [0.635, 0.768, 0.885],
  [0.720, 0.745, 0.855],
  [0.770, 0.745, 0.815],
] as const;

/** 镜一前侧 3 根竖立木桩（桥墩）+ 前沿木梁前景遮挡多边形（连同麦穗身体与提灯一并遮挡） */
const DOCK_FRONT_OCCLUDERS: readonly (readonly Vec2[])[] = [
  // 左端前桩
  [
    { x: 0.130, y: 0.648 },
    { x: 0.153, y: 0.648 },
    { x: 0.153, y: 0.815 },
    { x: 0.130, y: 0.815 },
  ],
  // 中前桩
  [
    { x: 0.239, y: 0.706 },
    { x: 0.264, y: 0.706 },
    { x: 0.264, y: 0.868 },
    { x: 0.239, y: 0.868 },
  ],
  // 右端靠花丛前桩
  [
    { x: 0.365, y: 0.760 },
    { x: 0.391, y: 0.760 },
    { x: 0.391, y: 0.878 },
    { x: 0.365, y: 0.878 },
  ],
  // 桥边前侧木梁立面
  [
    { x: 0.118, y: 0.706 },
    { x: 0.391, y: 0.832 },
    { x: 0.391, y: 0.875 },
    { x: 0.118, y: 0.745 },
  ],
];

/** 镜三 · 记忆温室花房精确可行走区段 [x, minY, maxY]（严禁踩上左砖矮墙与花盆，扩展木桌左侧完整石板空地） */
const GREENHOUSE_WALK_BAND = [
  [0.145, 0.860, 0.945],
  [0.245, 0.860, 0.960],
  [0.315, 0.835, 0.960],
  [0.355, 0.815, 0.955],
] as const;

/** 镜四 / 镜五 · 归屿钟亭弧形安全走道 [x, minY, maxY]（严避前景左/右石栏与速写本，且位于中央日晷前方） */
const PAVILION_WALK_BAND = [
  [0.24, 0.74, 0.78],
  [0.26, 0.74, 0.82],
  [0.54, 0.74, 0.83],
  [0.56, 0.74, 0.82],
  [0.76, 0.74, 0.82],
] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampToBand(band: readonly (readonly [number, number, number])[], nx: number, ny: number): Vec2 {
  const minX = band[0][0];
  const maxX = band[band.length - 1][0];
  const cx = clamp(nx, minX, maxX);
  let idx = band.findIndex(([edge], i) => i > 0 && cx <= edge);
  if (idx < 1) idx = band.length - 1;
  const [x0, top0, bot0] = band[idx - 1];
  const [x1, top1, bot1] = band[idx];
  const t = x1 === x0 ? 0 : (cx - x0) / (x1 - x0);
  const minY = top0 + (top1 - top0) * t;
  const maxY = bot0 + (bot1 - bot0) * t;
  return {
    x: cx,
    y: clamp(ny, minY, maxY),
  };
}

/** 严格限制麦穗脚底坐标落在终幕 5 场景的安全可行走区域内 */
export function clampAct5Walk(room: Act5RoomId, nx: number, ny: number): Vec2 {
  if (room === 'dock') {
    return clampToBand(DOCK_WALK_BAND, nx, ny);
  }
  if (room === 'meadow') {
    return {
      x: clamp(nx, 0.05, 0.92),
      y: clamp(ny, 0.79, 0.85),
    };
  }
  if (room === 'greenhouse') {
    // 严格锁定在左砖矮墙与花盆前方的石板空地，并完整扩展至木桌左侧边缘，绝不踩墙或踩桌
    return clampToBand(GREENHOUSE_WALK_BAND, nx, ny);
  }
  // pavilion (dormant & lit)
  return clampToBand(PAVILION_WALK_BAND, nx, ny);
}

/** 计算麦穗在终幕各子场景与 Y 坐标下的身高占 16:9 画面高度比例 */
export function computeAct5HeightRatio(room: Act5RoomId, ny: number): number {
  if (room === 'dock') {
    const t = clamp((ny - 0.68) / (0.88 - 0.68), 0, 1);
    return 0.19 * (0.9 + t * (1.06 - 0.9));
  }
  if (room === 'meadow') {
    return 0.215;
  }
  if (room === 'greenhouse') {
    const t = clamp((ny - 0.815) / (0.96 - 0.815), 0, 1);
    return 0.228 + t * 0.016;
  }
  // pavilion
  const t = clamp((ny - 0.74) / (0.83 - 0.74), 0, 1);
  return 0.185 * (0.9 + t * (1.05 - 0.9));
}

const HOTSPOTS: readonly Act5HotspotDef[] = [
  // 镜一 · 晨雾花径与浅滩渡口（严格对齐 act5_scene1_dock.jpg 原图物件中心）
  { id: 'wind_chimes_arch', room: 'dock', x: 0.71, y: 0.43, walkTo: { x: 0.70, y: 0.77 }, label: '晨风五音风铃拱门', kind: 'interact' },
  { id: 'mint_postbox', room: 'dock', x: 0.545, y: 0.615, walkTo: { x: 0.545, y: 0.785 }, label: '薄荷绿旧邮筒', kind: 'interact' },
  { id: 'dock_dandelion', room: 'dock', x: 0.88, y: 0.86, walkTo: { x: 0.75, y: 0.815 }, label: '露水蒲公英丛', kind: 'interact' },
  { id: 'to_meadow', room: 'dock', x: 0.715, y: 0.615, walkTo: { x: 0.71, y: 0.755 }, label: '穿过拱门前往破晓花海小径', kind: 'nav', arrowDeg: -32 },

  // 镜二 · 破晓花海小径（平视横走中枢）
  { id: 'to_dock_from_meadow', room: 'meadow', x: 0.06, y: 0.76, walkTo: { x: 0.08, y: 0.82 }, label: '返回浅滩渡口', kind: 'nav', arrowDeg: 180 },
  { id: 'meadow_pinwheels', room: 'meadow', x: 0.19, y: 0.73, walkTo: { x: 0.21, y: 0.81 }, label: '晨风小纸风车', kind: 'interact', immediate: true },
  { id: 'meadow_dandelion', room: 'meadow', x: 0.34, y: 0.78, walkTo: { x: 0.34, y: 0.82 }, label: '路边蒲公英丛', kind: 'interact', immediate: true },
  { id: 'meadow_butterfly', room: 'meadow', x: 0.60, y: 0.64, walkTo: { x: 0.60, y: 0.80 }, label: '绣球花小蝴蝶', kind: 'interact', immediate: true },
  { id: 'to_greenhouse', room: 'meadow', x: 0.735, y: 0.58, walkTo: { x: 0.735, y: 0.81 }, label: '步入记忆温室花房', kind: 'nav', arrowDeg: -15 },
  { id: 'to_pavilion_from_meadow', room: 'meadow', x: 0.585, y: 0.515, walkTo: { x: 0.56, y: 0.79 }, label: '沿微光小路登上归屿钟亭', kind: 'dawn', arrowDeg: -72 },

  // 镜三 · 记忆温室花房（严格对齐 act5_scene3_greenhouse.jpg，落点热区互不冲突）
  { id: 'stained_glass', room: 'greenhouse', x: 0.642, y: 0.422, walkTo: { x: 0.32, y: 0.86 }, label: '四季彩绘玻璃花窗', kind: 'interact', immediate: true },
  { id: 'muyue_moons', room: 'greenhouse', x: 0.774, y: 0.365, walkTo: { x: 0.32, y: 0.86 }, label: '四月连珠琉璃挂饰', kind: 'interact', immediate: true },
  { id: 'gui_butterfly', room: 'greenhouse', x: 0.848, y: 0.382, walkTo: { x: 0.33, y: 0.86 }, label: '桂露琉璃蝶', kind: 'dawn', immediate: true },
  { id: 'flower_bud', room: 'greenhouse', x: 0.613, y: 0.728, walkTo: { x: 0.34, y: 0.88 }, label: '桌上晨光花苞', kind: 'interact', immediate: true },
  { id: 'watering_can', room: 'greenhouse', x: 0.668, y: 0.768, walkTo: { x: 0.34, y: 0.88 }, label: '黄铜浇水壶', kind: 'interact', immediate: true },
  { id: 'gramophone', room: 'greenhouse', x: 0.750, y: 0.740, walkTo: { x: 0.34, y: 0.88 }, label: '手摇铜喇叭留声机', kind: 'interact', immediate: true },
  { id: 'to_meadow_from_greenhouse', room: 'greenhouse', x: 0.175, y: 0.76, walkTo: { x: 0.165, y: 0.895 }, label: '推门回到破晓花海小径', kind: 'nav', arrowDeg: 180 },

  // 镜四 / 镜五 · 归屿钟亭与晨光灯塔
  { id: 'sundial', room: 'pavilion', x: 0.50, y: 0.66, walkTo: { x: 0.50, y: 0.76 }, label: '黄铜时光日晷盘', kind: 'interact' },
  { id: 'zhibi_sketchbook', room: 'pavilion', x: 0.72, y: 0.80, walkTo: { x: 0.66, y: 0.81 }, label: '石栏上的水彩速写本', kind: 'interact' },
  { id: 'pavilion_telescope', room: 'pavilion', x: 0.24, y: 0.58, walkTo: { x: 0.28, y: 0.76 }, label: '云海观景望远镜', kind: 'interact' },
  { id: 'pavilion_bell', room: 'pavilion', x: 0.64, y: 0.34, walkTo: { x: 0.62, y: 0.76 }, label: '钟亭铜钟与檐下风铃', kind: 'interact' },
  { id: 'wish_ribbon', room: 'pavilion', x: 0.36, y: 0.58, walkTo: { x: 0.36, y: 0.76 }, label: '祈愿金丝带', kind: 'interact' },
  { id: 'to_meadow_from_pavilion', room: 'pavilion', x: 0.12, y: 0.82, walkTo: { x: 0.25, y: 0.77 }, label: '下山回到破晓花海小径', kind: 'nav', arrowDeg: 155 },
  { id: 'dawn_departure', room: 'pavilion', x: 0.50, y: 0.42, walkTo: { x: 0.50, y: 0.76 }, label: '拥抱重逢之晨 · 开启尾声', kind: 'dawn' },
];

interface FloatingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}

/**
 * 终幕《微光归屿》5 场景中枢架构（dock ↔ meadow ↔ greenhouse / meadow → pavilion dormant/lit）
 * 含主角麦穗漫步、防穿模约束、破晓暖金光融合、纸风车与蝴蝶彩蛋、四月连珠与水彩速写本粉丝致敬。
 */
export class Act5Scene extends Container {
  private readonly backdrop = new Graphics();
  private readonly outgoingSprite = new Sprite(Texture.EMPTY);
  private readonly currentSprite = new Sprite(Texture.EMPTY);
  private readonly scenePropsLayer = new Graphics();
  private readonly playerLayer = new Container();
  private readonly groundShadow = new Graphics();
  private readonly lanternGlow = new Graphics();
  private readonly playerSprite = new Sprite(Texture.EMPTY);
  private readonly lampSprite = new Sprite(Texture.EMPTY);
  // 双层同图前景遮挡层（镜一前侧 3 根木桩 + 桥边立面，置于 playerLayer 之上以同时遮挡麦穗与提灯）
  private readonly foregroundSprite = new Sprite(Texture.EMPTY);
  private readonly foregroundMask = new Graphics();
  private readonly fxLayer = new Graphics();
  // 镜三《桂露琉璃蝶》三层分翅伪 3D 蝴蝶容器（左翅 + 蝶身 + 右翅 + 顺光闪金层）
  private readonly guiButterflyLayer = new Container();
  private readonly guiWingLeft = new Sprite(Texture.EMPTY);
  private readonly guiWingRight = new Sprite(Texture.EMPTY);
  private readonly guiBody = new Sprite(Texture.EMPTY);
  private readonly guiWingLeftGlow = new Sprite(Texture.EMPTY);
  private readonly guiWingRightGlow = new Sprite(Texture.EMPTY);
  private readonly debugLayer = new Graphics();
  private readonly pointerLayer = new Graphics();

  private readonly textures = new Map<string, Texture>();
  private readonly frames = new Map<Pose, Texture>();
  private readonly scarf = new ScarfPhysics();
  private lantern = new LanternFollow();
  private readonly ropePoints = Array.from({ length: 7 }, (_, i) => new Point(i * 12, 0));
  private scarfMesh?: MeshRope;
  private scarfTexHeight = 1;

  private readonly keys = new Set<string>();
  private readonly spotsHost = document.createElement('div');
  private readonly markers = new Map<Act5HotspotId, HTMLButtonElement>();
  private readonly debugReadout = document.createElement('div');
  private readonly particles: FloatingParticle[] = [];
  private readonly ambientPetals = Array.from({ length: 26 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speedY: 0.025 + Math.random() * 0.035,
    drift: Math.random() * Math.PI * 2,
    size: 2.5 + Math.random() * 3.5,
  }));

  private readonly pinwheels = [
    { x: 0.16, y: 0.745, stemH: 0.068, radius: 0.017, angle: 0.2, vel: 0.6, colors: [0xf7c6b5, 0xfce7a6, 0xbcdcf2, 0xd8c8f0] },
    { x: 0.19, y: 0.735, stemH: 0.078, radius: 0.02, angle: 1.1, vel: 0.5, colors: [0xfbe2a2, 0xf2b5c6, 0xb9e0cf, 0xf9cf9e] },
    { x: 0.22, y: 0.752, stemH: 0.06, radius: 0.015, angle: 2.3, vel: 0.7, colors: [0xc7dcf7, 0xf9d1b6, 0xf7e6a3, 0xe2c2e8] },
  ];
  private pinwheelClickCount = 0;
  private pinwheelClickReset = 0;
  private pinwheelPassCooldown = 0;
  private dandelionPassCooldown = 0;

  private butterflyFlight = 0; // 0=停驻, >0 绕飞进度
  private butterflyCooldown = 0;

  // 粉丝彩蛋 & 轻交互特效计时器
  private muyueMoonTimer = 0;
  private zhibiWashTimer = 0;
  private flowerBloomGlow = 0;
  private bellRippleTimer = 0;
  // 镜三《桂露琉璃蝶》演出状态机
  private guiState: 'hidden' | 'watering' | 'pause' | 'flying' | 'perched' = 'hidden';
  private guiTimer = 0;
  private guiFlightFromPerch = false;
  private guiTrailAccum = 0;
  private guiOnEmerge?: () => void;

  private viewportWidth = 1920;
  private viewportScale = 1;
  private stage = { x: 0, y: 0, width: 1920, height: 1080 };
  private currentRoom: Act5RoomId = 'dock';
  private playerNorm: Vec2 = { x: 0.26, y: 0.715 };
  private facing: FacingDirection = 1;
  private targetNorm: Vec2 | null = null;
  private pendingHotspot: Act5HotspotDef | null = null;
  private active = false;
  private debugEnabled = false;
  private hoverNorm: Vec2 | null = null;
  private elapsed = 0;
  private crossfade = 1;
  private loading?: Promise<void>;

  constructor(
    host: HTMLElement,
    initialWidth: number,
    private readonly puzzle: Act5PuzzleEngine,
    private readonly callbacks: Act5SceneCallbacks,
  ) {
    super();
    this.viewportWidth = initialWidth;
    this.visible = false;
    this.debugEnabled =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

    this.playerSprite.anchor.set(0.5, 1.0);
    this.lampSprite.anchor.set(0.5);
    this.foregroundSprite.mask = this.foregroundMask;

    // 组装《桂露琉璃蝶》三层分翅（左翅枢轴右缘、蝶身居中、右翅枢轴左缘）
    this.guiWingLeft.anchor.set(1, 0.5);
    this.guiWingRight.anchor.set(0, 0.5);
    this.guiBody.anchor.set(0.5, 0.5);
    this.guiWingLeftGlow.anchor.set(1, 0.5);
    this.guiWingRightGlow.anchor.set(0, 0.5);
    this.guiWingLeftGlow.blendMode = 'add';
    this.guiWingRightGlow.blendMode = 'add';
    this.guiWingLeftGlow.tint = 0xffd27a;
    this.guiWingRightGlow.tint = 0xffd27a;
    this.guiWingLeftGlow.alpha = 0;
    this.guiWingRightGlow.alpha = 0;
    this.guiButterflyLayer.addChild(
      this.guiWingLeft,
      this.guiWingRight,
      this.guiWingLeftGlow,
      this.guiWingRightGlow,
      this.guiBody,
    );
    this.guiButterflyLayer.visible = false;

    this.playerLayer.addChild(this.groundShadow, this.lanternGlow, this.playerSprite, this.lampSprite);
    this.addChild(
      this.backdrop,
      this.outgoingSprite,
      this.currentSprite,
      this.scenePropsLayer,
      this.playerLayer,
      this.foregroundSprite,
      this.foregroundMask,
      this.fxLayer,
      this.guiButterflyLayer,
      this.debugLayer,
      this.pointerLayer,
    );

    this.pointerLayer.eventMode = 'static';
    this.pointerLayer.on('pointertap', (event: FederatedPointerEvent) => {
      if (!this.canControl()) return;
      const local = event.getLocalPosition(this);
      if (this.stage.width <= 0 || this.stage.height <= 0) return;
      const nx = (local.x - this.stage.x) / this.stage.width;
      const ny = (local.y - this.stage.y) / this.stage.height;
      this.targetNorm = clampAct5Walk(this.currentRoom, nx, ny);
      this.pendingHotspot = null;
    });
    this.pointerLayer.on('pointermove', (event: FederatedPointerEvent) => {
      if (!this.debugEnabled || this.stage.width <= 0 || this.stage.height <= 0) return;
      const local = event.getLocalPosition(this);
      this.hoverNorm = {
        x: clamp((local.x - this.stage.x) / this.stage.width, 0, 1),
        y: clamp((local.y - this.stage.y) / this.stage.height, 0, 1),
      };
      this.updateDebugReadout();
    });

    this.spotsHost.className = 'act5-hotspots';
    this.spotsHost.hidden = true;
    for (const def of HOTSPOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const hasArrow = typeof def.arrowDeg === 'number';
      btn.className = `act5-hotspot ${def.kind}${hasArrow ? ' has-arrow' : ''}`;
      btn.dataset.spot = def.id;
      btn.setAttribute('aria-label', def.label);
      if (def.id === 'stained_glass') {
        btn.className = 'act5-hotspot interact act5-stained-window';
        btn.innerHTML = `
          <span class="act5-prism-orbit" aria-hidden="true"></span>
          <span class="act5-window-hover-ring" aria-hidden="true"></span>
          <span class="act5-irid-ripple" aria-hidden="true"></span>
          <span class="act5-irid-ripple r2" aria-hidden="true"></span>
          <span class="act5-amber-core" aria-hidden="true">✦</span>
        `;
      } else if (hasArrow) {
        btn.style.setProperty('--arrow-deg', `${def.arrowDeg}deg`);
        btn.innerHTML = `
          <span class="act5-arrow-halo" aria-hidden="true"></span>
          <span class="act5-arrow-wrap" aria-hidden="true">
            <svg class="act5-arrow-svg" viewBox="0 0 48 48" fill="none">
              <path d="M12 15 L23 24 L12 33" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.58" />
              <path d="M22 13 L35 24 L22 35" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
              <circle cx="9" cy="24" r="2.2" fill="currentColor" opacity="0.82" />
            </svg>
          </span>
        `;
      } else {
        btn.innerHTML =
          '<span class="act5-ripple" aria-hidden="true"></span><span class="act5-glow" aria-hidden="true"></span>';
      }
      btn.addEventListener('click', () => this.selectHotspot(def));
      this.markers.set(def.id, btn);
      this.spotsHost.append(btn);
    }
    host.append(this.spotsHost);
    this.debugReadout.className = 'act4-debug-readout';
    this.debugReadout.hidden = true;
    host.append(this.debugReadout);
    this.resize(initialWidth, 1);
  }

  get room(): Act5RoomId {
    return this.currentRoom;
  }

  preload(): Promise<void> {
    return (this.loading ??= this.loadAssets());
  }

  private async loadAssets(): Promise<void> {
    const scarfPath = `${CHARACTER_BASE}scarf_tail.png`;
    const lampPath = `${CHARACTER_BASE}lantern.png`;
    const paths = [
      act5Config.assets.dock,
      act5Config.assets.meadow,
      act5Config.assets.greenhouse,
      act5Config.assets.pavilionDormant,
      act5Config.assets.pavilionLit,
      act5Config.assets.guiButterflyLeft,
      act5Config.assets.guiButterflyBody,
      act5Config.assets.guiButterflyRight,
      scarfPath,
      lampPath,
      ...POSES.map(p => `${CHARACTER_BASE}${p}.png`),
    ];
    const loaded = await preloadTextures(paths);
    for (const [k, tex] of loaded) {
      this.textures.set(k, tex);
    }
    const leftWingTex = loaded.get(act5Config.assets.guiButterflyLeft);
    const bodyTex = loaded.get(act5Config.assets.guiButterflyBody);
    const rightWingTex = loaded.get(act5Config.assets.guiButterflyRight);
    if (leftWingTex && bodyTex && rightWingTex) {
      this.guiWingLeft.texture = leftWingTex;
      this.guiWingRight.texture = rightWingTex;
      this.guiBody.texture = bodyTex;
      this.guiWingLeftGlow.texture = leftWingTex;
      this.guiWingRightGlow.texture = rightWingTex;
      const hingeOffset = Math.max(1, bodyTex.width * 0.5 - 3);
      this.guiWingLeft.position.set(-hingeOffset, 0);
      this.guiWingLeftGlow.position.set(-hingeOffset, 0);
      this.guiWingRight.position.set(hingeOffset, 0);
      this.guiWingRightGlow.position.set(hingeOffset, 0);
    }
    for (const pose of POSES) {
      const tex = loaded.get(`${CHARACTER_BASE}${pose}.png`);
      if (tex) this.frames.set(pose, tex);
    }
    this.lampSprite.texture = loaded.get(lampPath) ?? Texture.EMPTY;
    const scarfTex = loaded.get(scarfPath);
    if (scarfTex && !this.scarfMesh) {
      this.scarfTexHeight = Math.max(scarfTex.height, 1);
      this.scarfMesh = new MeshRope({ texture: scarfTex, points: this.ropePoints });
      this.playerLayer.addChildAt(this.scarfMesh, this.playerLayer.getChildIndex(this.playerSprite));
    }
    this.applyRoomTexture(this.currentRoom, true);
    this.rebuildForegroundMask();
    this.syncCharacterImmediate();
  }

  resize(logicalWidth: number, scale: number): void {
    this.viewportWidth = Math.max(logicalWidth, 960);
    this.viewportScale = Math.max(scale, 0.1);

    const targetAspect = 16 / 9;
    const screenAspect = this.viewportWidth / LOGICAL_HEIGHT;
    let w = this.viewportWidth;
    let h = LOGICAL_HEIGHT;
    if (screenAspect > targetAspect) {
      w = LOGICAL_HEIGHT * targetAspect;
      h = LOGICAL_HEIGHT;
    } else {
      w = this.viewportWidth;
      h = this.viewportWidth / targetAspect;
    }
    this.stage = {
      x: (this.viewportWidth - w) / 2,
      y: (LOGICAL_HEIGHT - h) / 2,
      width: w,
      height: h,
    };

    this.backdrop.clear().rect(0, 0, this.viewportWidth, LOGICAL_HEIGHT).fill(0x201c26);
    this.pointerLayer.hitArea = new Rectangle(0, 0, this.viewportWidth, LOGICAL_HEIGHT);
    this.layoutSprite(this.outgoingSprite);
    this.layoutSprite(this.currentSprite);
    this.layoutSprite(this.foregroundSprite);
    this.rebuildForegroundMask();
    this.positionMarkers();
    this.syncCharacterImmediate();
    this.drawDebugOverlay();
  }

  present(room: Act5RoomId, active: boolean): void {
    const changed = this.currentRoom !== room;
    this.active = active;
    this.visible = active;
    this.spotsHost.hidden = !active;
    this.debugReadout.hidden = !active || !this.debugEnabled;
    this.stopInput();
    this.setRoom(room, true, changed);
    if (active) {
      this.positionMarkers();
      this.syncCharacterImmediate();
      this.drawDebugOverlay();
    }
  }

  hide(): void {
    this.active = false;
    this.visible = false;
    this.spotsHost.hidden = true;
    this.debugReadout.hidden = true;
    this.stopInput();
  }

  stopInput(): void {
    this.keys.clear();
    this.targetNorm = null;
    this.pendingHotspot = null;
  }

  keyDown(code: string): boolean {
    if (!this.canControl()) return false;
    if (code === 'F9') {
      this.debugEnabled = !this.debugEnabled;
      this.debugReadout.hidden = !this.active || !this.debugEnabled;
      this.drawDebugOverlay();
      this.updateDebugReadout();
      return true;
    }
    if (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) {
      this.keys.add(code);
      this.targetNorm = null;
      this.pendingHotspot = null;
      return true;
    }
    if (code === 'KeyL') {
      this.lantern.setRaised(!this.lantern.state.isRaised);
      return true;
    }
    if (code === 'KeyE') {
      const roomSpots = HOTSPOTS.filter(h => this.isHotspotVisible(h));
      const closest = roomSpots
        .map(spot => ({
          spot,
          dist: Math.hypot(spot.walkTo.x - this.playerNorm.x, (spot.walkTo.y - this.playerNorm.y) * 1.4),
        }))
        .sort((a, b) => a.dist - b.dist)[0];
      if (closest && closest.dist <= 0.16) {
        this.selectHotspot(closest.spot);
        return true;
      }
    }
    return false;
  }

  keyUp(code: string): void {
    this.keys.delete(code);
  }

  setRoom(room: Act5RoomId, immediate = false, resetPosition = true): void {
    const prevRoom = this.currentRoom;
    this.currentRoom = room;
    this.stopInput();
    if (resetPosition) {
      const spawn = this.getSpawnForTransition(prevRoom, room);
      this.playerNorm = clampAct5Walk(room, spawn.pos.x, spawn.pos.y);
      this.facing = spawn.facing;
      this.lantern = new LanternFollow();
    }
    this.applyRoomTexture(room, immediate);
    this.rebuildForegroundMask();
    if (room === 'greenhouse') {
      if (this.puzzle.isGuiButterflyAwakened && this.guiState === 'hidden') {
        this.guiState = 'perched';
      }
    }
    this.positionMarkers();
    this.syncCharacterImmediate();
    this.drawDebugOverlay();
    this.updateDebugReadout();
  }

  refreshPavilionLit(immediate = false): void {
    if (this.currentRoom === 'pavilion') {
      this.applyRoomTexture('pavilion', immediate);
      this.positionMarkers();
    }
  }

  refreshMarkers(): void {
    this.positionMarkers();
  }

  /** 惊起蒲公英绒毛粒子 */
  spawnDandelionBurst(nx: number, ny: number, count = 16): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: nx + (Math.random() - 0.5) * 0.04,
        y: ny + (Math.random() - 0.5) * 0.03,
        vx: (Math.random() - 0.35) * 0.09,
        vy: -(0.04 + Math.random() * 0.07),
        life: 0,
        maxLife: 1.6 + Math.random() * 1.2,
        size: 3 + Math.random() * 2.5,
        color: 0xfffcf2,
      });
    }
  }

  /** 拨动晨风小纸风车（连点甩出金色晨露光点） */
  spinPinwheels(fromClick: boolean): boolean {
    for (const pw of this.pinwheels) {
      pw.vel = Math.min(18, pw.vel + (fromClick ? 6.5 : 3.2));
    }
    if (!fromClick) return false;
    this.pinwheelClickCount += 1;
    this.pinwheelClickReset = 1.6;
    if (this.pinwheelClickCount >= 3) {
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        this.particles.push({
          x: 0.19,
          y: 0.69,
          vx: Math.cos(ang) * 0.11,
          vy: Math.sin(ang) * 0.08 - 0.02,
          life: 0,
          maxLife: 1.1 + Math.random() * 0.5,
          size: 3.2,
          color: 0xffe494,
        });
      }
      return true;
    }
    return false;
  }

  /** 触发绣球花蝴蝶绕飞 */
  flutterButterfly(): void {
    if (this.butterflyFlight <= 0) {
      this.butterflyFlight = 0.001;
    }
  }

  /** 触发镜三四月连珠依次亮起 + 月白星尘（纯粹氛围轻交互） */
  triggerMuyueMoons(): void {
    this.muyueMoonTimer = 3.2;
    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({
        x: 0.774 + (Math.random() - 0.5) * 0.03,
        y: 0.365 + (Math.random() - 0.5) * 0.09,
        vx: Math.cos(ang) * 0.045,
        vy: Math.sin(ang) * 0.045 - 0.01,
        life: 0,
        maxLife: 1.6 + Math.random() * 0.8,
        size: 3,
        color: 0xe6f1ff,
      });
    }
  }

  /** 启动《桂露琉璃蝶》浇水绽放与 8 字飞舞（withWatering=true 首次破蕊；false 惊飞重游） */
  triggerGuiButterfly(withWatering: boolean, onEmerge?: () => void): void {
    if (this.guiState === 'watering' || this.guiState === 'pause' || this.guiState === 'flying') return;
    this.guiOnEmerge = onEmerge;
    if (withWatering) {
      this.guiState = 'watering';
      this.guiTimer = 0;
      this.guiFlightFromPerch = false;
      this.flowerBloomGlow = 2.8;
      // 浇水壶向花苞洒出淡蓝与暖金水雾粒子
      for (let i = 0; i < 20; i++) {
        this.particles.push({
          x: 0.655 - Math.random() * 0.045,
          y: 0.745 - Math.random() * 0.03,
          vx: -0.025 - Math.random() * 0.02,
          vy: 0.025 + Math.random() * 0.03,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.35,
          size: 2.6 + Math.random() * 1.4,
          color: i % 3 === 0 ? 0xffe49c : 0xc6e6ff,
        });
      }
    } else {
      this.guiState = 'flying';
      this.guiTimer = 0;
      this.guiFlightFromPerch = true;
      this.positionMarkers();
    }
  }

  /** 触发「执笔绘山河」水彩光晕 */
  triggerZhibiSketchbook(): void {
    this.zhibiWashTimer = 2.8;
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({
        x: 0.72,
        y: 0.80,
        vx: Math.cos(ang) * 0.05,
        vy: -0.02 - Math.random() * 0.04,
        life: 0,
        maxLife: 1.5 + Math.random() * 0.7,
        size: 3.5,
        color: i % 2 === 0 ? 0x9bd7d5 : 0xffdf92,
      });
    }
  }

  triggerFlowerBloom(): void {
    this.flowerBloomGlow = 2.4;
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        x: 0.72 + (Math.random() - 0.5) * 0.04,
        y: 0.65,
        vx: (Math.random() - 0.5) * 0.05,
        vy: -(0.04 + Math.random() * 0.05),
        life: 0,
        maxLife: 1.6 + Math.random() * 0.6,
        size: 3.2,
        color: 0xffd78c,
      });
    }
  }

  triggerBellRipple(): void {
    this.bellRippleTimer = 1.6;
  }

  update(dt: number): void {
    if (!this.visible) return;
    this.elapsed += dt;

    if (this.crossfade < 1) {
      this.crossfade = Math.min(1, this.crossfade + dt / 0.35);
      this.currentSprite.alpha = this.crossfade;
      this.foregroundSprite.alpha = this.crossfade;
      if (this.crossfade >= 1) {
        this.outgoingSprite.visible = false;
      }
    }

    const oldX = this.playerNorm.x;
    const oldY = this.playerNorm.y;
    if (this.canControl()) {
      this.walk(dt);
    }
    const moved = Math.abs(this.playerNorm.x - oldX) > 1e-5 || Math.abs(this.playerNorm.y - oldY) > 1e-5;
    const vxPx = dt > 0 ? ((this.playerNorm.x - oldX) * this.stage.width) / dt : 0;
    if (Math.abs(vxPx) > 2) {
      this.facing = vxPx > 0 ? 1 : -1;
    }

    // 镜二脚步联动：路过纸风车带转、路过蒲公英惊起绒毛、走近绣球花蝴蝶起飞
    this.pinwheelPassCooldown = Math.max(0, this.pinwheelPassCooldown - dt);
    this.dandelionPassCooldown = Math.max(0, this.dandelionPassCooldown - dt);
    this.butterflyCooldown = Math.max(0, this.butterflyCooldown - dt);
    if (this.currentRoom === 'meadow' && moved) {
      if (this.playerNorm.x >= 0.13 && this.playerNorm.x <= 0.26 && this.pinwheelPassCooldown <= 0) {
        this.spinPinwheels(false);
        this.pinwheelPassCooldown = 1.5;
        this.callbacks.onPinwheelPass?.();
      }
      if (this.playerNorm.x >= 0.29 && this.playerNorm.x <= 0.39 && this.dandelionPassCooldown <= 0) {
        this.spawnDandelionBurst(0.34, 0.78, 12);
        this.dandelionPassCooldown = 2.0;
      }
      if (this.playerNorm.x >= 0.54 && this.playerNorm.x <= 0.66 && this.butterflyCooldown <= 0) {
        this.flutterButterfly();
        this.butterflyCooldown = 4.5;
      }
    }

    this.updateCharacter(dt, moved, vxPx);
    this.drawSceneProps(dt);
    this.drawEffects(dt);
    this.updateGuiButterfly(dt);
    if (this.debugEnabled) {
      this.drawDebugOverlay();
      this.updateDebugReadout();
    }
  }

  private canControl(): boolean {
    return this.active && this.callbacks.canInteract();
  }

  private isHotspotVisible(def: Act5HotspotDef): boolean {
    if (def.room !== this.currentRoom) return false;
    if (def.id === 'to_pavilion_from_meadow' && !this.puzzle.hasDawnPrismCore) return false;
    if (def.id === 'dawn_departure' && !this.puzzle.dawnLit) return false;
    if (def.id === 'gui_butterfly' && this.guiState !== 'perched') return false;
    return true;
  }

  private getSpawnForTransition(from: Act5RoomId, to: Act5RoomId): { pos: Vec2; facing: FacingDirection } {
    if (to === 'dock') {
      return from === 'meadow'
        ? { pos: { x: 0.70, y: 0.77 }, facing: -1 }
        : { pos: { x: 0.26, y: 0.715 }, facing: 1 };
    }
    if (to === 'meadow') {
      if (from === 'greenhouse') return { pos: { x: 0.82, y: 0.82 }, facing: -1 };
      if (from === 'pavilion') return { pos: { x: 0.50, y: 0.81 }, facing: 1 };
      return { pos: { x: 0.12, y: 0.82 }, facing: 1 };
    }
    if (to === 'greenhouse') {
      return { pos: { x: 0.22, y: 0.895 }, facing: 1 };
    }
    // pavilion
    return { pos: { x: 0.34, y: 0.79 }, facing: 1 };
  }

  private selectHotspot(def: Act5HotspotDef): void {
    if (!this.canControl()) return;
    if (def.immediate) {
      this.stopInput();
      this.facing = def.x >= this.playerNorm.x ? 1 : -1;
      this.callbacks.onInteract(def.id);
      return;
    }
    const dest = clampAct5Walk(this.currentRoom, def.walkTo.x, def.walkTo.y);
    const dist = Math.hypot(dest.x - this.playerNorm.x, (dest.y - this.playerNorm.y) * 1.4);
    if (dist <= 0.035) {
      this.stopInput();
      this.facing = def.x >= this.playerNorm.x ? 1 : -1;
      this.callbacks.onInteract(def.id);
      return;
    }
    this.targetNorm = dest;
    this.pendingHotspot = def;
  }

  private walk(dt: number): void {
    const dir = (...codes: string[]) => Number(codes.some(code => this.keys.has(code)));
    let dx = dir('KeyD', 'ArrowRight') - dir('KeyA', 'ArrowLeft');
    let dy = dir('KeyS', 'ArrowDown') - dir('KeyW', 'ArrowUp');

    const speedX = this.currentRoom === 'meadow' ? 0.185 : 0.165;
    const speedY = 0.13;

    if (this.targetNorm) {
      dx = this.targetNorm.x - this.playerNorm.x;
      dy = this.targetNorm.y - this.playerNorm.y;
      const stepDist = Math.hypot(dx / speedX, dy / speedY);
      if (stepDist <= Math.max(dt, 0.02)) {
        this.playerNorm = clampAct5Walk(this.currentRoom, this.targetNorm.x, this.targetNorm.y);
        const arrived = this.pendingHotspot;
        this.targetNorm = null;
        this.pendingHotspot = null;
        if (arrived) {
          this.facing = arrived.x >= this.playerNorm.x ? 1 : -1;
          this.callbacks.onInteract(arrived.id);
        }
        return;
      }
      this.playerNorm = clampAct5Walk(
        this.currentRoom,
        this.playerNorm.x + (dx / stepDist) * dt,
        this.playerNorm.y + (dy / stepDist) * dt,
      );
      return;
    }

    const mag = Math.hypot(dx, dy);
    if (mag > 0) {
      this.playerNorm = clampAct5Walk(
        this.currentRoom,
        this.playerNorm.x + (dx / mag) * speedX * dt,
        this.playerNorm.y + (dy / mag) * speedY * dt,
      );
    }
  }

  private syncCharacterImmediate(): void {
    this.updateCharacter(0, false, 0);
  }

  private updateCharacter(dt: number, moved: boolean, vxPx: number): void {
    const footX = this.stage.x + this.playerNorm.x * this.stage.width;
    const footY = this.stage.y + this.playerNorm.y * this.stage.height;
    const heightRatio = computeAct5HeightRatio(this.currentRoom, this.playerNorm.y);
    const playerHeight = heightRatio * this.stage.height;
    const depthMul = playerHeight / 151;

    // 破晓暖金 / 玫瑰金晨光环境色调融合
    const bodyTint =
      this.currentRoom === 'greenhouse'
        ? 0xfff3e0
        : this.currentRoom === 'pavilion' && this.puzzle.dawnLit
          ? 0xfff5e4
          : 0xfae8dc;
    const scarfTint = 0xfff0df;

    const pose = this.lantern.state.isRaised ? 'raise_lantern' : moved ? 'walk' : 'idle';
    const frameKey: Pose =
      pose === 'walk' ? WALK_FRAMES[Math.floor(this.elapsed * 8.4) % WALK_FRAMES.length] : pose;
    const tex = this.frames.get(frameKey);
    if (tex) {
      this.playerSprite.texture = tex;
      const s = playerHeight / tex.height;
      this.playerSprite.scale.set(s * this.facing, s);
    }
    this.playerSprite.position.set(footX, footY);
    this.playerSprite.tint = bodyTint;

    // 脚底接地暖灰椭圆阴影（alpha: 0.32）
    this.groundShadow.clear();
    this.groundShadow
      .ellipse(footX, footY - 1, playerHeight * 0.22, playerHeight * 0.055)
      .fill({ color: 0x4b3f3c, alpha: 0.32 });

    // 物理围巾 MeshRope
    const neck = NECK_OFFSET[pose];
    const anchorX = footX - neck.x * depthMul * this.facing;
    const anchorY = footY - neck.y * depthMul;
    this.scarf.update(dt, { x: anchorX, y: anchorY }, vxPx, this.facing);
    if (this.scarfMesh) {
      this.scarfMesh.tint = scarfTint;
      const ropeScale = (14 * depthMul) / this.scarfTexHeight;
      this.scarfMesh.scale.set(ropeScale);
      const inv = 1 / Math.max(ropeScale, 0.0001);
      const lengthScale = clamp(depthMul / 1.25, 0.72, 1.2);
      this.scarf.nodes.forEach(({ position }, i) => {
        const px = anchorX + (position.x - anchorX) * lengthScale;
        const py = anchorY + (position.y - anchorY) * lengthScale;
        this.ropePoints[i].set(px * inv, py * inv);
      });
    }

    // 风灯跟随与柔光
    const lamp = this.lantern.update(
      dt,
      { x: footX - this.facing * 20 * depthMul, y: footY - 12 * depthMul },
      this.facing,
    );
    const lampX = footX + (lamp.position.x - footX) * clamp(depthMul / 1.15, 0.72, 1.18);
    const lampY = footY + (lamp.position.y - footY) * clamp(depthMul / 1.15, 0.72, 1.18);
    this.lampSprite.position.set(lampX, lampY);
    if (this.lampSprite.texture.height > 0) {
      const lampScale = (46 * depthMul) / this.lampSprite.texture.height;
      this.lampSprite.scale.set(lampScale);
    }

    this.lanternGlow.clear();
    const glowR = lamp.glowRadius * 0.68 * clamp(depthMul / 1.2, 0.72, 1.2);
    for (let i = 5; i >= 1; i--) {
      this.lanternGlow
        .circle(lampX, lampY, (glowR * i) / 5)
        .fill({ color: 0xffd78c, alpha: (0.1 * (6 - i)) / 5 });
    }
  }

  /** 绘制镜二程序化彩蛋（3 支水彩纸风车 + 绣球花蝴蝶 + 解锁山顶微光路标） */
  private drawSceneProps(dt: number): void {
    const g = this.scenePropsLayer;
    g.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;

    if (this.currentRoom === 'meadow') {
      // 1. 三支水彩小纸风车（带物理惯性阻尼旋转）
      if (this.pinwheelClickReset > 0) {
        this.pinwheelClickReset -= dt;
        if (this.pinwheelClickReset <= 0) this.pinwheelClickCount = 0;
      }
      for (const pw of this.pinwheels) {
        pw.vel = Math.max(0.55, pw.vel * Math.exp(-1.15 * dt));
        pw.angle += pw.vel * dt;
        const baseX = sx + pw.x * sw;
        const baseY = sy + pw.y * sh;
        const hubY = baseY - pw.stemH * sh;
        const r = pw.radius * sw;

        // 细竹签支杆
        g.moveTo(baseX, baseY).lineTo(baseX, hubY).stroke({ width: 2.5, color: 0x8f775d, alpha: 0.85 });
        // 四片水彩风车叶片
        for (let b = 0; b < 4; b++) {
          const a = pw.angle + (b * Math.PI) / 2;
          const tipX = baseX + Math.cos(a) * r;
          const tipY = hubY + Math.sin(a) * r;
          const sideX = baseX + Math.cos(a + 0.65) * (r * 0.62);
          const sideY = hubY + Math.sin(a + 0.65) * (r * 0.62);
          g.poly([baseX, hubY, tipX, tipY, sideX, sideY]).fill({ color: pw.colors[b], alpha: 0.92 });
        }
        g.circle(baseX, hubY, 3.2).fill({ color: 0xfff6e5, alpha: 0.95 });
      }

      // 2. 绣球花小蝴蝶（停驻微颤 / 绕飞一圈后落回）
      if (this.butterflyFlight > 0) {
        this.butterflyFlight += dt * 0.42;
        if (this.butterflyFlight >= 1) this.butterflyFlight = 0;
      }
      const perchX = sx + 0.60 * sw;
      const perchY = sy + 0.64 * sh;
      let bx = perchX;
      let by = perchY;
      if (this.butterflyFlight > 0) {
        const t = this.butterflyFlight * Math.PI * 2;
        bx = perchX + Math.sin(t) * sw * 0.055;
        by = perchY - Math.sin(this.butterflyFlight * Math.PI) * sh * 0.11 + Math.sin(t * 2) * 14;
      }
      const flapSpeed = this.butterflyFlight > 0 ? 18 : 3.5;
      const wingSpread = 4 + 7 * Math.abs(Math.sin(this.elapsed * flapSpeed));
      g.ellipse(bx - wingSpread * 0.6, by - 2, wingSpread * 0.75, 5.5).fill({ color: 0xd9c6ff, alpha: 0.9 });
      g.ellipse(bx + wingSpread * 0.6, by - 2, wingSpread * 0.75, 5.5).fill({ color: 0xffe4b8, alpha: 0.9 });
      g.circle(bx, by, 2.2).fill({ color: 0x5c4a42, alpha: 0.9 });

      // 3. 若已解开花房彩窗，山顶钟亭蜿蜒小路亮起暖金指引光晕与星点
      if (this.puzzle.hasDawnPrismCore) {
        const px = sx + 0.585 * sw;
        const py = sy + 0.515 * sh;
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.2);
        g.circle(px, py, 34 + pulse * 14).fill({ color: 0xffd272, alpha: 0.26 + pulse * 0.16 });
        // 沿蜿蜒山坡石阶向上漂浮的指引微光点
        for (let i = 0; i < 4; i++) {
          const stepT = ((this.elapsed * 0.45 + i * 0.25) % 1);
          const gx = sx + (0.555 + stepT * 0.038 + Math.sin(stepT * Math.PI) * 0.015) * sw;
          const gy = sy + (0.565 - stepT * 0.13) * sh;
          const ga = Math.sin(stepT * Math.PI);
          g.circle(gx, gy, 3.2).fill({ color: 0xffe494, alpha: 0.85 * ga });
        }
      }
    }
  }

  private drawEffects(dt: number): void {
    const g = this.fxLayer;
    g.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;

    // 1. 飘散的粒子（蒲公英绒毛 / 风车晨露 / 星尘 / 水彩光点）
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.015 * dt;
      const alpha = Math.sin((p.life / p.maxLife) * Math.PI);
      g.circle(sx + p.x * sw, sy + p.y * sh, p.size).fill({ color: p.color, alpha: 0.85 * alpha });
    }

    // 2. 镜三四月连珠依次点亮动效（纯粹氛围轻交互）
    if (this.currentRoom === 'greenhouse' && this.muyueMoonTimer > 0) {
      this.muyueMoonTimer = Math.max(0, this.muyueMoonTimer - dt);
      const elapsedSeq = 3.2 - this.muyueMoonTimer;
      const baseX = sx + 0.774 * sw;
      for (let i = 0; i < 4; i++) {
        const lit = clamp((elapsedSeq - i * 0.26) / 0.35, 0, 1) * clamp(this.muyueMoonTimer / 0.6, 0, 1);
        if (lit <= 0) continue;
        const my = sy + (0.275 + i * 0.052) * sh;
        g.circle(baseX, my, 16).fill({ color: 0xdceaff, alpha: 0.3 * lit });
        g.circle(baseX, my, 7.5).fill({ color: 0xfffdf6, alpha: 0.92 * lit });
      }
    }

    // 3. 镜三花苞绽放水彩花瓣与暖金花蕊微光叠加（绽放后持续保留温柔微光）
    if (this.currentRoom === 'greenhouse' && (this.puzzle.isFlowerBloomed || this.flowerBloomGlow > 0)) {
      this.flowerBloomGlow = Math.max(0, this.flowerBloomGlow - dt);
      const fx = sx + 0.613 * sw;
      const fy = sy + 0.722 * sh;
      const bloomPulse = 0.75 + 0.25 * Math.sin(this.elapsed * 2.2);
      const burst = this.flowerBloomGlow > 0 ? this.flowerBloomGlow / 2.8 : 0;
      g.circle(fx, fy, 26 + burst * 20).fill({ color: 0xffe09a, alpha: 0.14 * bloomPulse + 0.22 * burst });
      // 柔和绽放的 5 片暖桃金水彩花瓣叠加
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2 - Math.PI / 2;
        g.ellipse(fx + Math.cos(ang) * 9, fy + Math.sin(ang) * 6, 8, 5).fill({
          color: 0xffd5c8,
          alpha: 0.72,
        });
      }
      g.circle(fx, fy, 5).fill({ color: 0xfff2b0, alpha: 0.92 });
    }

    // 4. 镜四/镜五「执笔绘山河」水彩晕染光晕
    if (this.currentRoom === 'pavilion' && this.zhibiWashTimer > 0) {
      this.zhibiWashTimer = Math.max(0, this.zhibiWashTimer - dt);
      const zx = sx + 0.72 * sw;
      const zy = sy + 0.80 * sh;
      const ratio = this.zhibiWashTimer / 2.8;
      g.circle(zx - 12, zy - 4, 48 * (1.3 - ratio * 0.4)).fill({ color: 0x97d6d2, alpha: 0.24 * ratio });
      g.circle(zx + 14, zy + 4, 44 * (1.3 - ratio * 0.4)).fill({ color: 0xffda86, alpha: 0.26 * ratio });
    }

    // 5. 镜四/镜五钟亭铜钟声波波纹
    if (this.currentRoom === 'pavilion' && this.bellRippleTimer > 0) {
      this.bellRippleTimer = Math.max(0, this.bellRippleTimer - dt);
      const t = 1 - this.bellRippleTimer / 1.6;
      const bx = sx + 0.64 * sw;
      const by = sy + 0.34 * sh;
      g.circle(bx, by, 26 + t * 92).stroke({ width: 2.5, color: 0xffe29e, alpha: 0.8 * (1 - t) });
    }

    // 6. 镜五《重逢之晨》漫天上升金色光尘与玫瑰金花瓣
    if (this.currentRoom === 'pavilion' && this.puzzle.dawnLit) {
      for (const ap of this.ambientPetals) {
        ap.y -= ap.speedY * dt;
        if (ap.y < -0.05) {
          ap.y = 1.05;
          ap.x = Math.random();
        }
        const px = sx + (ap.x + Math.sin(this.elapsed * 0.9 + ap.drift) * 0.018) * sw;
        const py = sy + ap.y * sh;
        g.circle(px, py, ap.size).fill({
          color: ap.size > 4.2 ? 0xffd1dc : 0xffe6a3,
          alpha: 0.52,
        });
      }
    }
  }

  /** 更新镜三《桂露琉璃蝶》三层分翅余弦扇动、顺光闪金与真实 8 字飞舞节奏 */
  private updateGuiButterfly(dt: number): void {
    const inGreenhouse = this.currentRoom === 'greenhouse';
    if (!inGreenhouse || this.guiState === 'hidden') {
      this.guiButterflyLayer.visible = false;
      return;
    }

    const { x: sx, y: sy, width: sw, height: sh } = this.stage;
    const baseScale = (sw * 0.044) / 512; // 翼展约占 16:9 画面宽度的 4.4%
    const flowerPos = { x: 0.613, y: 0.722 };
    const perchPos = { x: 0.848, y: 0.382 };

    if (this.guiState === 'watering') {
      this.guiButterflyLayer.visible = false;
      this.guiTimer += dt;
      if (this.guiTimer >= 0.75) {
        this.guiState = 'pause';
        this.guiTimer = 0;
      }
      return;
    }

    if (this.guiState === 'pause') {
      this.guiTimer += dt;
      const p = clamp(this.guiTimer / 0.45, 0, 1);
      this.guiButterflyLayer.visible = true;
      this.guiButterflyLayer.position.set(sx + flowerPos.x * sw, sy + (flowerPos.y - 0.015 * p) * sh);
      this.guiButterflyLayer.scale.set(baseScale * (0.45 + 0.55 * p));
      this.guiButterflyLayer.rotation = -0.1;
      const fold = 0.26 + 0.14 * p;
      this.guiWingLeft.scale.set(fold, 1);
      this.guiWingRight.scale.set(fold, 1);
      this.guiWingLeftGlow.scale.set(fold, 1);
      this.guiWingRightGlow.scale.set(fold, 1);
      this.guiWingLeftGlow.alpha = 0.35 * p;
      this.guiWingRightGlow.alpha = 0.35 * p;
      if (this.guiTimer >= 0.45) {
        this.guiState = 'flying';
        this.guiTimer = 0;
        const cb = this.guiOnEmerge;
        this.guiOnEmerge = undefined;
        cb?.();
      }
      return;
    }

    if (this.guiState === 'flying') {
      const duration = 5.6;
      this.guiTimer += dt;
      const u = clamp(this.guiTimer / duration, 0, 1);

      // 平滑 8 字飞舞路径（穿越玫瑰彩窗前晨光光柱，最终落定右侧蕨类吊盆叶梢）
      const start = this.guiFlightFromPerch ? perchPos : flowerPos;
      const evalPath = (t: number): Vec2 => {
        // 以 (0.64, 0.46) 为中心的柔和 8 字回路，首尾平滑衔接起点与落点
        const theta = t * Math.PI * 2;
        const figX = 0.635 - 0.135 * Math.sin(theta);
        const figY = 0.465 - 0.125 * Math.sin(theta * 2) * 0.72 - 0.045 * Math.cos(theta);
        const blendIn = clamp(t / 0.18, 0, 1);
        const blendOut = clamp((1 - t) / 0.22, 0, 1);
        const sIn = blendIn * blendIn * (3 - 2 * blendIn);
        const sOut = blendOut * blendOut * (3 - 2 * blendOut);
        let x = start.x * (1 - sIn) + figX * sIn;
        let y = start.y * (1 - sIn) + figY * sIn;
        x = perchPos.x * (1 - sOut) + x * sOut;
        y = perchPos.y * (1 - sOut) + y * sOut;
        return { x, y };
      };

      const cur = evalPath(u);
      const ahead = evalPath(Math.min(1, u + 0.015));

      // 真实蝴蝶节奏：连扇两下轻微抬升 → 舒翅短暂停滞滑翔微降
      const cycle = (this.guiTimer * 1.15) % 1;
      let wingScaleX = 0.92;
      let liftOffset = 0;
      if (cycle < 0.56) {
        // 两次快速余弦扇翅 + 轻抬升
        const flapPhase = (cycle / 0.56) * Math.PI * 4;
        wingScaleX = 0.22 + 0.78 * (0.5 + 0.5 * Math.cos(flapPhase));
        liftOffset = -0.012 * Math.sin((cycle / 0.56) * Math.PI);
      } else {
        // 舒翅短暂停滞滑翔微降
        const glideT = (cycle - 0.56) / 0.44;
        wingScaleX = 0.88 + 0.08 * Math.sin(glideT * Math.PI);
        liftOffset = 0.01 * Math.sin(glideT * Math.PI);
      }

      const nx = cur.x;
      const ny = cur.y + liftOffset;
      const dx = (ahead.x - cur.x) * sw;
      const dy = (ahead.y - cur.y) * sh;
      const desiredTilt = clamp(Math.atan2(dy, Math.abs(dx) + 28) * 0.45 + (dx >= 0 ? 0.16 : -0.16), -0.42, 0.42);

      this.guiButterflyLayer.visible = true;
      this.guiButterflyLayer.position.set(sx + nx * sw, sy + ny * sh);
      this.guiButterflyLayer.scale.set(baseScale);
      this.guiButterflyLayer.rotation = desiredTilt;

      this.guiWingLeft.scale.set(wingScaleX, 1);
      this.guiWingRight.scale.set(wingScaleX, 1);
      this.guiWingLeftGlow.scale.set(wingScaleX, 1);
      this.guiWingRightGlow.scale.set(wingScaleX, 1);

      // 穿过圆形彩窗斜射晨光光束时顺光透亮闪金
      const inSunbeam =
        nx >= 0.46 && nx <= 0.76 && ny >= 0.28 && ny <= 0.62
          ? 1 - Math.hypot((nx - 0.61) / 0.2, (ny - 0.44) / 0.22) * 0.55
          : 0.12;
      const glowAlpha = clamp(inSunbeam, 0.1, 0.68) * (0.65 + 0.35 * wingScaleX);
      this.guiWingLeftGlow.alpha = glowAlpha;
      this.guiWingRightGlow.alpha = glowAlpha;

      // 持续洒下细腻浅桂金光尘与极微小碎桂花瓣粒子
      this.guiTrailAccum += dt;
      if (this.guiTrailAccum >= 0.065) {
        this.guiTrailAccum = 0;
        const isPetal = Math.random() < 0.35;
        this.particles.push({
          x: nx + (Math.random() - 0.5) * 0.014,
          y: ny + (Math.random() - 0.5) * 0.012,
          vx: (Math.random() - 0.5) * 0.016,
          vy: 0.012 + Math.random() * 0.018,
          life: 0,
          maxLife: 1.2 + Math.random() * 0.7,
          size: isPetal ? 2.8 : 1.9,
          color: isPetal ? 0xffe69c : 0xfff6d2,
        });
      }

      if (u >= 1) {
        this.guiState = 'perched';
        this.guiTimer = 0;
        this.positionMarkers();
      }
      return;
    }

    // perched：停歇在右侧蕨类吊盆叶梢，3.1s 缓慢呼吸式微开微合
    this.guiButterflyLayer.visible = true;
    this.guiButterflyLayer.position.set(sx + perchPos.x * sw, sy + perchPos.y * sh);
    this.guiButterflyLayer.scale.set(baseScale);
    this.guiButterflyLayer.rotation = -0.22;
    const breathScaleX = 0.77 + 0.15 * Math.cos(this.elapsed * 2.02);
    this.guiWingLeft.scale.set(breathScaleX, 1);
    this.guiWingRight.scale.set(breathScaleX, 1);
    this.guiWingLeftGlow.scale.set(breathScaleX, 1);
    this.guiWingRightGlow.scale.set(breathScaleX, 1);
    this.guiWingLeftGlow.alpha = 0.16 + 0.08 * Math.sin(this.elapsed * 2.02);
    this.guiWingRightGlow.alpha = 0.16 + 0.08 * Math.sin(this.elapsed * 2.02);
  }

  private resolveTexturePath(room: Act5RoomId): string {
    switch (room) {
      case 'dock':
        return act5Config.assets.dock;
      case 'meadow':
        return act5Config.assets.meadow;
      case 'greenhouse':
        return act5Config.assets.greenhouse;
      case 'pavilion':
        return this.puzzle.dawnLit ? act5Config.assets.pavilionLit : act5Config.assets.pavilionDormant;
    }
  }

  private rebuildForegroundMask(): void {
    const mask = this.foregroundMask;
    mask.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;
    if (this.currentRoom === 'dock') {
      for (const poly of DOCK_FRONT_OCCLUDERS) {
        mask.poly(poly.flatMap(p => [sx + p.x * sw, sy + p.y * sh])).fill(0xffffff);
      }
      this.foregroundSprite.visible = true;
    } else {
      this.foregroundSprite.visible = false;
    }
  }

  private drawDebugOverlay(): void {
    const g = this.debugLayer;
    g.clear();
    if (!this.debugEnabled || !this.active) return;

    const { x: sx, y: sy, width: sw, height: sh } = this.stage;
    const toX = (nx: number) => sx + nx * sw;
    const toY = (ny: number) => sy + ny * sh;

    if (this.currentRoom === 'dock') {
      const topPts = DOCK_WALK_BAND.map(([x, minY]) => [toX(x), toY(minY)]);
      const botPts = [...DOCK_WALK_BAND].reverse().map(([x, , maxY]) => [toX(x), toY(maxY)]);
      g.poly([...topPts, ...botPts].flat())
        .fill({ color: 0x4be38f, alpha: 0.22 })
        .stroke({ width: 2, color: 0x4be38f, alpha: 0.9 });
      for (const poly of DOCK_FRONT_OCCLUDERS) {
        g.poly(poly.flatMap(p => [toX(p.x), toY(p.y)]))
          .fill({ color: 0xf472b6, alpha: 0.26 })
          .stroke({ width: 2, color: 0xf9a8d4, alpha: 0.9 });
      }
    } else if (this.currentRoom === 'greenhouse') {
      const topPts = GREENHOUSE_WALK_BAND.map(([x, minY]) => [toX(x), toY(minY)]);
      const botPts = [...GREENHOUSE_WALK_BAND].reverse().map(([x, , maxY]) => [toX(x), toY(maxY)]);
      g.poly([...topPts, ...botPts].flat())
        .fill({ color: 0x4be38f, alpha: 0.22 })
        .stroke({ width: 2, color: 0x4be38f, alpha: 0.9 });
    }
    g.circle(toX(this.playerNorm.x), toY(this.playerNorm.y), 6).fill({ color: 0xffe45e, alpha: 0.95 });
  }

  private updateDebugReadout(): void {
    if (!this.debugEnabled || !this.active) return;
    const px = this.playerNorm.x.toFixed(3);
    const py = this.playerNorm.y.toFixed(3);
    const hover = this.hoverNorm
      ? `hover (${this.hoverNorm.x.toFixed(3)}, ${this.hoverNorm.y.toFixed(3)})`
      : 'hover (-, -)';
    this.debugReadout.textContent = `[DEBUG ${this.currentRoom}] foot (${px}, ${py}) · ${hover} · F9关闭`;
  }

  private applyRoomTexture(room: Act5RoomId, immediate: boolean): void {
    const nextTex = this.textures.get(this.resolveTexturePath(room));
    if (!nextTex) return;

    if (!immediate && this.currentSprite.texture !== Texture.EMPTY && this.currentSprite.texture !== nextTex) {
      this.outgoingSprite.texture = this.currentSprite.texture;
      this.outgoingSprite.alpha = 1;
      this.outgoingSprite.visible = true;
      this.layoutSprite(this.outgoingSprite);

      this.currentSprite.texture = nextTex;
      this.currentSprite.alpha = 0;
      this.foregroundSprite.texture = nextTex;
      this.foregroundSprite.alpha = 0;
      this.crossfade = 0;
    } else {
      this.outgoingSprite.visible = false;
      this.currentSprite.texture = nextTex;
      this.currentSprite.alpha = 1;
      this.foregroundSprite.texture = nextTex;
      this.foregroundSprite.alpha = 1;
      this.crossfade = 1;
    }
    this.layoutSprite(this.currentSprite);
    this.layoutSprite(this.foregroundSprite);
  }

  private layoutSprite(sprite: Sprite): void {
    sprite.position.set(this.stage.x, this.stage.y);
    sprite.width = this.stage.width;
    sprite.height = this.stage.height;
  }

  private positionMarkers(): void {
    if (!this.active) return;
    for (const def of HOTSPOTS) {
      const btn = this.markers.get(def.id);
      if (!btn) continue;

      const show = this.isHotspotVisible(def);
      btn.hidden = !show;
      if (!show) continue;

      const lx = this.stage.x + def.x * this.stage.width;
      const ly = this.stage.y + def.y * this.stage.height;
      btn.style.left = `${lx * this.viewportScale}px`;
      btn.style.top = `${ly * this.viewportScale}px`;

      if (def.id === 'stained_glass') {
        const diameter = Math.round(this.stage.width * 0.235 * this.viewportScale);
        btn.style.width = `${diameter}px`;
        btn.style.height = `${diameter}px`;
        btn.classList.toggle('solved', this.puzzle.isGlassSolved);
      }

      const dimmed =
        (def.id === 'to_meadow' && !this.puzzle.isChimesSolved) ||
        (def.id === 'sundial' && !this.puzzle.hasDawnPrismCore);
      btn.classList.toggle('dimmed', dimmed);
    }
  }
}
