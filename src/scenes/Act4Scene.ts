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
import act4Config from '../data/act4.json';
import type { Act4PuzzleEngine, Act4RoomId } from '../puzzles/Act4PuzzleEngine';
import { preloadTextures } from './assetPath';
import {
  STUDY_DESK_DEPTH, STUDY_ENTRY, STUDY_MASKS, STUDY_OBSTACLES, STUDY_OUTER, STUDY_STOPS, STUDY_VIEW_TARGETS,
  canCrossStudy, clampStudyWalk, findStudyRoute, projectToStudyLoop, studyDistance, studyHeightRatio, studyOcclusion, walkStudyLoop,
} from './act4StudyWalk';

export type Act4HotspotId =
  | 'telescope'
  | 'armillary'
  | 'stone_table'
  | 'stone_table_box'
  | 'meteor_sky'
  | 'to_study'
  | 'to_cloister'
  | 'star_pathway'
  | 'prism_desk'
  | 'music_box'
  | 'celestial_globe'
  | 'crystal_shelf'
  | 'to_terrace_from_study'
  | 'cloister_owl'
  | 'brass_eyepiece_box'
  | 'moon_dial'
  | 'to_terrace_from_cloister';

interface Act4HotspotDef {
  readonly id: Act4HotspotId;
  readonly room: Act4RoomId;
  readonly x: number;
  readonly y: number;
  readonly walkTo: Vec2;
  readonly label: string;
  readonly kind: 'interact' | 'nav' | 'star';
  readonly immediate?: boolean;
}

export interface Act4SceneCallbacks {
  onInteract: (hotspotId: Act4HotspotId) => void;
  canInteract: () => boolean;
}

const LOGICAL_HEIGHT = 1080;
const CHARACTER_BASE = 'assets/characters/maisui/';
const WALK_FRAMES = ['walk_1', 'walk_2', 'walk_3', 'walk_4'] as const;
const POSES = ['idle', 'inspect', 'raise_lantern', ...WALK_FRAMES] as const;
type Pose = (typeof POSES)[number];

/** 基于 151px 基准身高的领口相对偏移 */
const NECK_OFFSET: Record<'idle' | 'walk' | 'inspect' | 'raise_lantern', Vec2> = {
  idle: { x: 10, y: 105 },
  walk: { x: 12, y: 103 },
  inspect: { x: -4, y: 70 },
  raise_lantern: { x: 13, y: 104 },
};

/**
 * 观星旧台（terrace）打通左侧楼梯 ↔ 主圆形石板地面的可行走区段 [x, minY, maxY]：
 * - x: 0.115~0.355：左侧书房拱门门槛 → 逐级斜向石阶 → 楼梯口（被前景石栏与石桌自然遮挡下半身）
 * - x: 0.405~0.715：主圆形石板地面（位于望远镜 y≈0.78 与浑天仪 y≈0.79 前方，且向内收缩防踩右侧弧形扶手）
 */
const TERRACE_WALK_BAND = [
  [0.115, 0.578, 0.595],
  [0.185, 0.625, 0.655],
  [0.255, 0.675, 0.705],
  [0.345, 0.725, 0.752],
  [0.405, 0.768, 0.875],
  [0.550, 0.795, 0.875],
  [0.675, 0.800, 0.872],
  [0.715, 0.800, 0.845],
] as const;

/** 露台前景左侧遮挡多边形：横向石栏杆 + 方柱 + 石桌 + 煤油灯 + 指南针 + 木箱 */
const TERRACE_LEFT_OCCLUDER: readonly Vec2[] = [
  { x: 0.000, y: 0.725 },
  { x: 0.110, y: 0.695 },
  { x: 0.240, y: 0.665 },
  { x: 0.278, y: 0.648 },
  { x: 0.305, y: 0.625 },
  { x: 0.343, y: 0.642 },
  { x: 0.343, y: 0.768 },
  { x: 0.368, y: 0.788 },
  { x: 0.402, y: 0.802 },
  { x: 0.398, y: 0.915 },
  { x: 0.345, y: 0.935 },
  { x: 0.200, y: 1.000 },
  { x: 0.000, y: 1.000 },
];

/** 露台前景右侧遮挡多边形：带藤蔓的弧形石栏杆 + 端头方柱 */
const TERRACE_RIGHT_OCCLUDER: readonly Vec2[] = [
  { x: 0.565, y: 1.000 },
  { x: 0.645, y: 0.892 },
  { x: 0.695, y: 0.865 },
  { x: 0.692, y: 0.735 },
  { x: 0.728, y: 0.728 },
  { x: 0.752, y: 0.745 },
  { x: 0.835, y: 0.732 },
  { x: 0.905, y: 0.702 },
  { x: 0.935, y: 0.720 },
  { x: 0.940, y: 1.000 },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** 将归一化坐标严格约束在各子场景可行走区域内 */
export function clampAct4Walk(room: Act4RoomId, nx: number, ny: number): Vec2 {
  if (room === 'study') return clampStudyWalk({ x: nx, y: ny });

  if (room === 'cloister') {
    const cy = clamp(ny, 0.64, 0.88);
    const t = (cy - 0.64) / (0.88 - 0.64);
    const minX = 0.24 + (0.25 - 0.24) * t;
    const maxX = 0.36 + (0.56 - 0.36) * t;
    return {
      x: clamp(nx, minX, maxX),
      y: cy,
    };
  }

  // terrace（含左侧楼梯折线 + 主圆形石板地面）
  const minX = TERRACE_WALK_BAND[0][0];
  const maxX = TERRACE_WALK_BAND[TERRACE_WALK_BAND.length - 1][0];
  const cx = clamp(nx, minX, maxX);
  let idx = TERRACE_WALK_BAND.findIndex(([edge], i) => i > 0 && cx <= edge);
  if (idx < 1) idx = TERRACE_WALK_BAND.length - 1;
  const [x0, top0, bot0] = TERRACE_WALK_BAND[idx - 1];
  const [x1, top1, bot1] = TERRACE_WALK_BAND[idx];
  const t = x1 === x0 ? 0 : (cx - x0) / (x1 - x0);
  const minY = top0 + (top1 - top0) * t;
  const maxY = bot0 + (bot1 - bot0) * t;
  return {
    x: cx,
    y: clamp(ny, minY, maxY),
  };
}

/** 计算麦穗在指定房间与归一化 Y 坐标下的目标身高占 16:9 画面高度比例 */
export function computeAct4HeightRatio(room: Act4RoomId, ny: number): number {
  if (room === 'study') return studyHeightRatio(ny);
  if (room === 'cloister') {
    const t = clamp((ny - 0.64) / (0.88 - 0.64), 0, 1);
    return 0.135 + t * (0.25 - 0.135);
  }
  // terrace：y=0.83 基准 19%；走上楼梯至拱门 y=0.585 缩至 0.80x；前景 y=0.875 增至 1.06x
  const base = 0.19;
  const cy = clamp(ny, 0.58, 0.875);
  if (cy <= 0.83) {
    const t = (cy - 0.58) / (0.83 - 0.58);
    return base * (0.80 + t * (1.0 - 0.80));
  }
  const t = (cy - 0.83) / (0.875 - 0.83);
  return base * (1.0 + t * (1.06 - 1.0));
}

const HOTSPOTS: readonly Act4HotspotDef[] = [
  // 镜一 / 镜四 · 观星旧台全景
  { id: 'telescope', room: 'terrace', x: 0.55, y: 0.56, walkTo: { x: 0.55, y: 0.82 }, label: '复古黄铜望远镜', kind: 'interact' },
  { id: 'armillary', room: 'terrace', x: 0.68, y: 0.48, walkTo: { x: 0.67, y: 0.82 }, label: '大型黄铜浑天仪', kind: 'interact' },
  { id: 'stone_table', room: 'terrace', x: 0.24, y: 0.78, walkTo: { x: 0.36, y: 0.74 }, label: '石桌星图手稿', kind: 'interact' },
  { id: 'stone_table_box', room: 'terrace', x: 0.36, y: 0.84, walkTo: { x: 0.41, y: 0.84 }, label: '石桌旁木箱暗格', kind: 'interact' },
  { id: 'meteor_sky', room: 'terrace', x: 0.45, y: 0.22, walkTo: { x: 0.50, y: 0.83 }, label: '深蓝银河流星', kind: 'star', immediate: true },
  { id: 'to_study', room: 'terrace', x: 0.11, y: 0.45, walkTo: { x: 0.12, y: 0.585 }, label: '沿石阶进入穹顶观测书房', kind: 'nav' },
  { id: 'to_cloister', room: 'terrace', x: 0.91, y: 0.45, walkTo: { x: 0.71, y: 0.82 }, label: '前往月光悬崖石廊', kind: 'nav' },
  { id: 'star_pathway', room: 'terrace', x: 0.42, y: 0.62, walkTo: { x: 0.44, y: 0.81 }, label: '循星光航道启程', kind: 'nav' },

  // 镜二 · 穹顶观测书房（支持绕桌后方柜前互动）
  { id: 'prism_desk', room: 'study', x: 0.48, y: 0.72, walkTo: STUDY_STOPS.mirrors, label: '月光棱镜观测台', kind: 'interact' },
  { id: 'music_box', room: 'study', x: 0.44, y: 0.57, walkTo: STUDY_STOPS.musicBox, label: '月光八音盒', kind: 'interact' },
  { id: 'celestial_globe', room: 'study', x: 0.34, y: 0.52, walkTo: STUDY_STOPS.globe, label: '复古天球仪', kind: 'interact' },
  { id: 'crystal_shelf', room: 'study', x: 0.16, y: 0.45, walkTo: STUDY_STOPS.crystals, label: '左侧水晶棱镜架', kind: 'interact' },
  { id: 'to_terrace_from_study', room: 'study', x: 0.84, y: 0.55, walkTo: STUDY_ENTRY, label: '返回观星旧台', kind: 'nav' },

  // 镜三 · 月光悬崖石廊
  { id: 'cloister_owl', room: 'cloister', x: 0.67, y: 0.57, walkTo: { x: 0.47, y: 0.78 }, label: '石栏上的小猫头鹰', kind: 'interact' },
  { id: 'brass_eyepiece_box', room: 'cloister', x: 0.17, y: 0.71, walkTo: { x: 0.26, y: 0.74 }, label: '长凳黄铜镜盒', kind: 'interact' },
  { id: 'moon_dial', room: 'cloister', x: 0.09, y: 0.76, walkTo: { x: 0.25, y: 0.79 }, label: '月相石盘', kind: 'interact' },
  { id: 'to_terrace_from_cloister', room: 'cloister', x: 0.08, y: 0.88, walkTo: { x: 0.27, y: 0.87 }, label: '返回观星旧台', kind: 'nav' },
];

/**
 * 第四幕《观星旧台》16:9 纯定镜分镜 + 主角麦穗漫步 + 双层同图几何遮罩遮挡系统
 * 支持：露台左侧上下楼梯折线、左右扶手/石桌前景遮挡、书房环形行走与动态前后遮挡、?debug=1 / F9 校准调试。
 */
export class Act4Scene extends Container {
  private readonly backdrop = new Graphics();
  private readonly outgoingSprite = new Sprite(Texture.EMPTY);
  private readonly currentSprite = new Sprite(Texture.EMPTY);
  private readonly atmosphere = new Graphics();
  private readonly playerLayer = new Container();
  private readonly groundShadow = new Graphics();
  private readonly lanternGlow = new Graphics();
  private readonly playerSprite = new Sprite(Texture.EMPTY);
  private readonly lampSprite = new Sprite(Texture.EMPTY);
  // 零色差双层同图前景遮挡层 + 几何遮罩
  private readonly foregroundSprite = new Sprite(Texture.EMPTY);
  private readonly foregroundMask = new Graphics();
  private readonly fxLayer = new Graphics();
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
  private readonly markers = new Map<Act4HotspotId, HTMLButtonElement>();
  private readonly debugReadout = document.createElement('div');
  private readonly stars = Array.from({ length: 34 }, () => ({
    x: Math.random(),
    y: 0.04 + Math.random() * 0.6,
    phase: Math.random() * Math.PI * 2,
    speed: 1.1 + Math.random() * 1.4,
    size: 1.6 + Math.random() * 2.6,
  }));

  private viewportWidth = 1920;
  private viewportScale = 1;
  private stage = { x: 0, y: 0, width: 1920, height: 1080 };
  private currentRoom: Act4RoomId = 'terrace';
  private playerNorm: Vec2 = { x: 0.52, y: 0.84 };
  private facing: FacingDirection = 1;
  private waypoints: Vec2[] = [];
  private pendingHotspot: Act4HotspotDef | null = null;
  private studyKeyboardDistance: number | null = null;
  private studyLookTarget: Vec2 | null = null;
  private studyArrivalFacing = false;
  private studyTarget: Vec2 | null = null;
  private active = false;
  private debugEnabled = false;
  private hoverNorm: Vec2 | null = null;
  private elapsed = 0;
  private crossfade = 1;
  private meteorTimer = 7;
  private meteorProgress = -1;
  private globeBurst = 0;
  private owlShimmer = 0;
  private moonRipple = 0;
  private loading?: Promise<void>;

  constructor(
    host: HTMLElement,
    initialWidth: number,
    private readonly puzzle: Act4PuzzleEngine,
    private readonly callbacks: Act4SceneCallbacks,
  ) {
    super();
    this.viewportWidth = initialWidth;
    this.visible = false;
    this.debugEnabled =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

    this.playerSprite.anchor.set(0.5, 1.0);
    this.lampSprite.anchor.set(0.5);
    this.foregroundSprite.mask = this.foregroundMask;

    this.playerLayer.addChild(this.groundShadow, this.lanternGlow, this.playerSprite, this.lampSprite);
    this.addChild(
      this.backdrop,
      this.outgoingSprite,
      this.currentSprite,
      this.atmosphere,
      this.playerLayer,
      this.foregroundSprite,
      this.foregroundMask,
      this.fxLayer,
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
      if (this.currentRoom === 'study') {
        const point = { x: nx, y: ny };
        const object = STUDY_VIEW_TARGETS.find(item => Math.hypot((point.x - item.at.x) / item.range.x,
          (point.y - item.at.y) / item.range.y) <= 1);
        this.startStudyRoute(object?.stop ?? clampStudyWalk(point), null, object?.at ?? null);
        return;
      }
      const dest = clampAct4Walk(this.currentRoom, nx, ny);
      this.waypoints = this.buildWaypoints(this.playerNorm, dest);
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

    this.spotsHost.className = 'act4-hotspots';
    this.spotsHost.hidden = true;
    for (const def of HOTSPOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `act4-hotspot ${def.kind}`;
      btn.dataset.spot = def.id;
      btn.setAttribute('aria-label', def.label);
      btn.innerHTML =
        '<span class="act4-ripple" aria-hidden="true"></span><span class="act4-glow" aria-hidden="true"></span>';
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

  get room(): Act4RoomId {
    return this.currentRoom;
  }

  preload(): Promise<void> {
    return (this.loading ??= this.loadAssets());
  }

  private async loadAssets(): Promise<void> {
    const scarfPath = `${CHARACTER_BASE}scarf_tail.png`;
    const lampPath = `${CHARACTER_BASE}lantern.png`;
    const paths = [
      act4Config.assets.terraceDormant,
      act4Config.assets.terraceLit,
      act4Config.assets.study,
      act4Config.assets.cloister,
      scarfPath,
      lampPath,
      ...POSES.map(pose => `${CHARACTER_BASE}${pose}.png`),
    ];
    const loaded = await preloadTextures(paths);
    for (const [k, tex] of loaded) {
      this.textures.set(k, tex);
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

    this.backdrop.clear().rect(0, 0, this.viewportWidth, LOGICAL_HEIGHT).fill(0x101626);
    this.pointerLayer.hitArea = new Rectangle(0, 0, this.viewportWidth, LOGICAL_HEIGHT);
    this.layoutSprite(this.outgoingSprite);
    this.layoutSprite(this.currentSprite);
    this.layoutSprite(this.foregroundSprite);
    this.rebuildForegroundMask();
    this.positionMarkers();
    this.syncCharacterImmediate();
    this.drawDebugOverlay();
  }

  present(room: Act4RoomId, active: boolean): void {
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
    this.waypoints = [];
    this.pendingHotspot = null;
    this.studyKeyboardDistance = null;
    this.studyLookTarget = null;
    this.studyTarget = null;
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
      if (this.currentRoom === 'study' && this.keys.has(code)) return true;
      if (this.currentRoom === 'study' && this.waypoints.length) this.studyKeyboardDistance = null;
      this.keys.add(code);
      this.waypoints = [];
      this.pendingHotspot = null;
      if (this.currentRoom === 'study') {
        this.studyLookTarget = null;
        this.studyTarget = null;
      }
      return true;
    }
    if (code === 'KeyL') {
      this.lantern.setRaised(!this.lantern.state.isRaised);
      return true;
    }
    if (code === 'KeyE') {
      const roomSpots = HOTSPOTS.filter(h => {
        if (h.room !== this.currentRoom) return false;
        if (h.id === 'star_pathway' && !this.puzzle.starsLit) return false;
        return true;
      });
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
    if (this.currentRoom === 'study' && !['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].some(key => this.keys.has(key))) {
      this.studyKeyboardDistance = null;
      if (!this.pendingHotspot && !this.studyTarget) this.waypoints = [];
    }
  }

  setRoom(room: Act4RoomId, immediate = false, resetPosition = true): void {
    const prevRoom = this.currentRoom;
    this.currentRoom = room;
    this.stopInput();
    if (resetPosition) {
      const spawn = this.getSpawnForTransition(prevRoom, room);
      this.playerNorm = clampAct4Walk(room, spawn.pos.x, spawn.pos.y);
      this.facing = spawn.facing;
      this.lantern = new LanternFollow();
    }
    this.applyRoomTexture(room, immediate);
    this.rebuildForegroundMask();
    this.positionMarkers();
    this.syncCharacterImmediate();
    this.drawDebugOverlay();
    this.updateDebugReadout();
  }

  refreshTerraceLit(immediate = false): void {
    if (this.currentRoom === 'terrace') {
      this.applyRoomTexture('terrace', immediate);
      this.positionMarkers();
    }
  }

  triggerMeteor(): void {
    this.meteorProgress = 0;
    this.meteorTimer = 13 + Math.random() * 5;
  }

  triggerGlobeSparkle(): void {
    this.globeBurst = 1;
  }

  triggerOwlFlutter(): void {
    this.owlShimmer = 1;
  }

  triggerMoonDialRipple(): void {
    this.moonRipple = 1;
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

    if (this.currentRoom === 'terrace') {
      this.meteorTimer -= dt;
      if (this.meteorTimer <= 0 && this.meteorProgress < 0) {
        this.triggerMeteor();
      }
    }

    const oldX = this.playerNorm.x;
    const oldY = this.playerNorm.y;
    this.studyArrivalFacing = false;
    if (this.canControl()) {
      this.walk(dt);
    }
    const moved = Math.abs(this.playerNorm.x - oldX) > 1e-5 || Math.abs(this.playerNorm.y - oldY) > 1e-5;
    const vxPx = dt > 0 ? ((this.playerNorm.x - oldX) * this.stage.width) / dt : 0;
    if (!this.studyArrivalFacing && Math.abs(vxPx) > 2) {
      this.facing = vxPx > 0 ? 1 : -1;
    }

    this.updateCharacter(dt, moved, vxPx);
    this.updateForegroundOcclusion();
    this.drawAtmosphere(dt);
    this.drawRoomEffects(dt);
    if (this.debugEnabled) {
      this.drawDebugOverlay();
      this.updateDebugReadout();
    }
  }

  private canControl(): boolean {
    return this.active && this.callbacks.canInteract();
  }

  private getSpawnForTransition(from: Act4RoomId, to: Act4RoomId): { pos: Vec2; facing: FacingDirection } {
    if (to === 'study') {
      return { pos: STUDY_ENTRY, facing: -1 };
    }
    if (to === 'cloister') {
      return { pos: { x: 0.36, y: 0.85 }, facing: 1 };
    }
    // to === 'terrace'
    if (from === 'study') {
      // 从书房拱门门槛走出，自然可沿石阶逐级走下露台
      return { pos: { x: 0.13, y: 0.592 }, facing: 1 };
    }
    if (from === 'cloister') {
      return { pos: { x: 0.70, y: 0.82 }, facing: -1 };
    }
    return { pos: { x: 0.52, y: 0.84 }, facing: 1 };
  }

  /**
   * 保留露台楼梯的原有过渡路径。
   */
  private buildWaypoints(from: Vec2, to: Vec2): Vec2[] {
    if (this.currentRoom === 'terrace') {
      const fromStairs = from.x < 0.36;
      const toStairs = to.x < 0.36;
      if (fromStairs !== toStairs) {
        // 经过楼梯口过渡点 (0.37, 0.755)
        return [{ x: 0.37, y: 0.755 }, to];
      }
      return [to];
    }

    return [to];
  }

  private selectHotspot(def: Act4HotspotDef): void {
    if (!this.canControl()) return;
    if (def.immediate) {
      this.stopInput();
      this.facing = def.x >= this.playerNorm.x ? 1 : -1;
      this.callbacks.onInteract(def.id);
      return;
    }
    if (this.currentRoom === 'study') {
      this.startStudyRoute(def.walkTo, def, { x: def.x, y: def.y });
      return;
    }
    const dest = clampAct4Walk(this.currentRoom, def.walkTo.x, def.walkTo.y);
    const dist = Math.hypot(dest.x - this.playerNorm.x, (dest.y - this.playerNorm.y) * 1.4);
    if (dist <= 0.032) {
      this.stopInput();
      this.facing = def.x >= this.playerNorm.x ? 1 : -1;
      this.callbacks.onInteract(def.id);
      return;
    }
    this.waypoints = this.buildWaypoints(this.playerNorm, dest);
    this.pendingHotspot = def;
  }

  private walk(dt: number): void {
    const dir = (...codes: string[]) => Number(codes.some(code => this.keys.has(code)));
    let dx = dir('KeyD', 'ArrowRight') - dir('KeyA', 'ArrowLeft');
    let dy = dir('KeyS', 'ArrowDown') - dir('KeyW', 'ArrowUp');

    if (this.currentRoom === 'study') {
      this.walkStudy(dt, dx, dy);
      return;
    }

    const depthSpeedFactor =
      this.currentRoom === 'cloister'
        ? 0.62 + 0.38 * clamp((this.playerNorm.y - 0.64) / (0.88 - 0.64), 0, 1)
        : this.currentRoom === 'terrace' && this.playerNorm.x < 0.36
          ? 0.84
          : 1;
    const speedX = 0.165 * depthSpeedFactor;
    const speedY = 0.135 * depthSpeedFactor;

    if (this.waypoints.length > 0) {
      const target = this.waypoints[0];
      dx = target.x - this.playerNorm.x;
      dy = target.y - this.playerNorm.y;
      const stepDist = Math.hypot(dx / speedX, dy / speedY);
      if (stepDist <= Math.max(dt, 0.02)) {
        this.playerNorm = clampAct4Walk(this.currentRoom, target.x, target.y);
        this.waypoints.shift();
        if (this.waypoints.length === 0) {
          const arrived = this.pendingHotspot;
          this.pendingHotspot = null;
          if (arrived) {
            this.facing = arrived.x >= this.playerNorm.x ? 1 : -1;
            this.callbacks.onInteract(arrived.id);
          }
        }
        return;
      }
      const nx = this.playerNorm.x + (dx / stepDist) * dt;
      const ny = this.playerNorm.y + (dy / stepDist) * dt;
      this.playerNorm = clampAct4Walk(this.currentRoom, nx, ny);
      return;
    }

    const mag = Math.hypot(dx, dy);
    if (mag > 0) {
      const nx = this.playerNorm.x + (dx / mag) * speedX * dt;
      const ny = this.playerNorm.y + (dy / mag) * speedY * dt;
      this.playerNorm = clampAct4Walk(this.currentRoom, nx, ny);
    }
  }

  private startStudyRoute(dest: Vec2, hotspot: Act4HotspotDef | null, lookAt: Vec2 | null): void {
    const path = findStudyRoute(this.playerNorm, dest);
    if (!path) return;
    this.stopInput();
    this.waypoints = path;
    this.pendingHotspot = hotspot;
    this.studyLookTarget = lookAt;
    this.studyTarget = dest;
  }

  private walkStudy(dt: number, dx: number, dy: number): void {
    let distance = .315 * dt;
    if (dx && this.studyKeyboardDistance === null && !this.waypoints.length) {
      const join = projectToStudyLoop(this.playerNorm);
      const path = findStudyRoute(this.playerNorm, join.point);
      if (path) {
        this.studyKeyboardDistance = join.distance;
        this.waypoints = path;
      }
    }

    while (this.waypoints.length) {
      const target = this.waypoints[0];
      const length = studyDistance(this.playerNorm, target);
      if (length > distance) {
        const fraction = distance / length;
        this.playerNorm = { x: this.playerNorm.x + (target.x - this.playerNorm.x) * fraction,
          y: this.playerNorm.y + (target.y - this.playerNorm.y) * fraction };
        return;
      }
      this.playerNorm = target;
      distance -= length;
      this.waypoints.shift();
    }

    if (this.studyLookTarget) {
      this.facing = this.studyLookTarget.x >= this.playerNorm.x ? 1 : -1;
      this.studyLookTarget = null;
      this.studyArrivalFacing = true;
    }
    if (this.pendingHotspot) {
      const arrived = this.pendingHotspot;
      this.pendingHotspot = null;
      this.callbacks.onInteract(arrived.id);
      return;
    }

    let loopDistance = this.studyKeyboardDistance;
    if (dx && loopDistance !== null) {
      // Subdivide a slow frame at tight bends instead of cutting across the desk corner.
      while (distance > 0) {
        const step = Math.min(.0025, distance);
        const next: number = loopDistance - dx * step;
        const point = walkStudyLoop(next);
        if (!canCrossStudy(this.playerNorm, point)) break;
        this.playerNorm = point;
        loopDistance = next;
        distance -= step;
      }
      this.studyKeyboardDistance = loopDistance;
    } else if (dy) {
      this.studyKeyboardDistance = null;
      const target = { x: this.playerNorm.x, y: this.playerNorm.y + dy * .135 * dt };
      if (canCrossStudy(this.playerNorm, target)) this.playerNorm = target;
    }
  }

  private syncCharacterImmediate(): void {
    this.updateCharacter(0, false, 0);
    this.updateForegroundOcclusion();
  }

  private updateCharacter(dt: number, moved: boolean, vxPx: number): void {
    const footX = this.stage.x + this.playerNorm.x * this.stage.width;
    const baseFootY = this.stage.y + this.playerNorm.y * this.stage.height;
    // 楼梯斜坡段轻微上下起伏步态（约 2.5px）
    const onTerraceStairs = this.currentRoom === 'terrace' && this.playerNorm.x < 0.36;
    const stairBob = onTerraceStairs && moved ? Math.abs(Math.sin(this.elapsed * 11)) * 2.6 : 0;
    const footY = baseFootY - stairBob;

    const heightRatio = computeAct4HeightRatio(this.currentRoom, this.playerNorm.y);
    const playerHeight = heightRatio * this.stage.height;
    const depthMul = playerHeight / 151;

    const isIndoor = this.currentRoom === 'study';
    const bodyTint = isIndoor
      ? 0xfbe9d0
      : this.currentRoom === 'terrace' && this.puzzle.starsLit
        ? 0xdbe3f5
        : this.currentRoom === 'cloister'
          ? 0xc4d4f0
          : 0xc9d7f2;
    const scarfTint = isIndoor ? 0xfdf0dc : 0xd4dff5;

    const pose = this.lantern.state.isRaised ? 'raise_lantern' : moved ? 'walk' : 'idle';
    const frameKey: Pose =
      pose === 'walk' ? WALK_FRAMES[Math.floor(this.elapsed * 8.2) % WALK_FRAMES.length] : pose;
    const tex = this.frames.get(frameKey);
    if (tex) {
      this.playerSprite.texture = tex;
      const s = playerHeight / tex.height;
      this.playerSprite.scale.set(s * this.facing, s);
    }
    this.playerSprite.position.set(footX, footY);
    this.playerSprite.tint = bodyTint;

    // 脚底接地椭圆阴影（贴合真实地面高度 baseFootY，alpha 0.35）
    this.groundShadow.clear();
    const shadowColor = isIndoor ? 0x2a1d14 : 0x0b1224;
    this.groundShadow
      .ellipse(footX, baseFootY - 1, playerHeight * 0.22, playerHeight * 0.055)
      .fill({ color: shadowColor, alpha: 0.35 });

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
      const lengthScale = clamp(depthMul / 1.25, 0.65, 1.2);
      this.scarf.nodes.forEach(({ position }, i) => {
        const px = anchorX + (position.x - anchorX) * lengthScale;
        const py = anchorY + (position.y - anchorY) * lengthScale;
        this.ropePoints[i].set(px * inv, py * inv);
      });
    }

    // 风灯跟随与暖色柔光
    const lamp = this.lantern.update(
      dt,
      { x: footX - this.facing * 20 * depthMul, y: footY - 12 * depthMul },
      this.facing,
    );
    const lampX = footX + (lamp.position.x - footX) * clamp(depthMul / 1.15, 0.65, 1.18);
    const lampY = footY + (lamp.position.y - footY) * clamp(depthMul / 1.15, 0.65, 1.18);
    this.lampSprite.position.set(lampX, lampY);
    if (this.lampSprite.texture.height > 0) {
      const lampScale = (46 * depthMul) / this.lampSprite.texture.height;
      this.lampSprite.scale.set(lampScale);
    }

    this.lanternGlow.clear();
    const glowR = lamp.glowRadius * 0.72 * clamp(depthMul / 1.2, 0.65, 1.2);
    const glowStrength = isIndoor ? 0.11 : 0.135;
    for (let i = 5; i >= 1; i--) {
      this.lanternGlow
        .circle(lampX, lampY, (glowR * i) / 5)
        .fill({ color: 0xffcf78, alpha: (glowStrength * (6 - i)) / 5 });
    }
  }

  /** 根据当前房间重绘前景几何遮罩多边形 */
  private rebuildForegroundMask(): void {
    const mask = this.foregroundMask;
    mask.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;
    const drawPoly = (pts: readonly Vec2[]) => {
      if (pts.length < 3) return;
      mask.poly(pts.flatMap(p => [sx + p.x * sw, sy + p.y * sh])).fill(0xffffff);
    };

    if (this.currentRoom === 'terrace') {
      drawPoly(TERRACE_LEFT_OCCLUDER);
      drawPoly(TERRACE_RIGHT_OCCLUDER);
    } else if (this.currentRoom === 'study') {
      STUDY_MASKS.forEach(drawPoly);
    }
  }

  /** 实时 2.5D 前后遮挡判定 */
  private updateForegroundOcclusion(): void {
    if (this.currentRoom === 'terrace') {
      this.foregroundSprite.visible = true;
    } else if (this.currentRoom === 'study') {
      const depth = studyOcclusion(this.playerNorm);
      this.foregroundSprite.alpha = this.crossfade * depth;
      this.foregroundSprite.visible = depth > 0;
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

    // 1. 绿色半透明可行走区域
    if (this.currentRoom === 'terrace') {
      const topPts = TERRACE_WALK_BAND.map(([x, minY]) => [toX(x), toY(minY)]);
      const botPts = [...TERRACE_WALK_BAND].reverse().map(([x, , maxY]) => [toX(x), toY(maxY)]);
      g.poly([...topPts, ...botPts].flat())
        .fill({ color: 0x4be38f, alpha: 0.2 })
        .stroke({ width: 2, color: 0x4be38f, alpha: 0.85 });
    } else if (this.currentRoom === 'study') {
      g.poly(STUDY_OUTER.flatMap(p => [toX(p.x), toY(p.y)]))
        .fill({ color: 0x4be38f, alpha: 0.08 }).stroke({ width: 2, color: 0x4be38f, alpha: 0.9 });
      for (const obstacle of STUDY_OBSTACLES) {
        g.poly(obstacle.flatMap(p => [toX(p.x), toY(p.y)]))
          .fill({ color: 0xff5a5a, alpha: 0.10 }).stroke({ width: 2, color: 0xff6b6b, alpha: 0.9 });
      }
      const [depthStart, ...depth] = STUDY_DESK_DEPTH;
      g.moveTo(toX(depthStart.x), toY(depthStart.y));
      for (const p of depth) g.lineTo(toX(p.x), toY(p.y));
      g.stroke({ width: 2.5, color: 0x5ef0ff, alpha: 0.96 });
    } else if (this.currentRoom === 'cloister') {
      g.poly([toX(0.24), toY(0.64), toX(0.36), toY(0.64), toX(0.56), toY(0.88), toX(0.25), toY(0.88)])
        .fill({ color: 0x4be38f, alpha: 0.2 })
        .stroke({ width: 2, color: 0x4be38f, alpha: 0.85 });
    }

    // 2. 洋红半透明前景遮挡多边形
    const drawOcc = (pts: readonly Vec2[]) => {
      g.poly(pts.flatMap(p => [toX(p.x), toY(p.y)]))
        .fill({ color: 0xf472b6, alpha: this.currentRoom === 'study' ? 0.09 : 0.22 })
        .stroke({ width: 2, color: 0xf9a8d4, alpha: 0.9 });
    };
    if (this.currentRoom === 'terrace') {
      drawOcc(TERRACE_LEFT_OCCLUDER);
      drawOcc(TERRACE_RIGHT_OCCLUDER);
    } else if (this.currentRoom === 'study') {
      STUDY_MASKS.forEach(drawOcc);
      for (const point of [STUDY_ENTRY, ...Object.values(STUDY_STOPS)]) {
        g.circle(toX(point.x), toY(point.y), 5).stroke({ width: 2, color: 0xffdc69, alpha: .9 });
      }
      if (this.waypoints.length) {
        g.moveTo(toX(this.playerNorm.x), toY(this.playerNorm.y));
        for (const point of this.waypoints) g.lineTo(toX(point.x), toY(point.y));
        g.stroke({ width: 3, color: 0xffdc69, alpha: .95 });
      }
      if (this.studyTarget) {
        g.circle(toX(this.studyTarget.x), toY(this.studyTarget.y), 8).stroke({ width: 2, color: 0xffdc69 });
      }
    }

    // 3. 麦穗当前脚底锚点（亮黄圆点）
    g.circle(toX(this.playerNorm.x), toY(this.playerNorm.y), 6).fill({ color: 0xffe45e, alpha: 0.95 });
  }

  private updateDebugReadout(): void {
    if (!this.debugEnabled || !this.active) return;
    const px = this.playerNorm.x.toFixed(3);
    const py = this.playerNorm.y.toFixed(3);
    const hover = this.hoverNorm
      ? `hover (${this.hoverNorm.x.toFixed(3)}, ${this.hoverNorm.y.toFixed(3)})`
      : 'hover (-, -)';
    const occ = this.foregroundSprite.visible ? 'FG:ON' : 'FG:OFF';
    const target = this.currentRoom === 'study' && this.studyTarget
      ? ` · stop (${this.studyTarget.x.toFixed(3)}, ${this.studyTarget.y.toFixed(3)})` : '';
    this.debugReadout.textContent = `[DEBUG ${this.currentRoom}] foot (${px}, ${py}) · ${occ} · ${hover}${target} · F9关闭`;
  }

  private resolveTexturePath(room: Act4RoomId): string {
    switch (room) {
      case 'terrace':
        return this.puzzle.starsLit
          ? act4Config.assets.terraceLit
          : act4Config.assets.terraceDormant;
      case 'study':
        return act4Config.assets.study;
      case 'cloister':
        return act4Config.assets.cloister;
    }
  }

  private applyRoomTexture(room: Act4RoomId, immediate: boolean): void {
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

      let show = def.room === this.currentRoom;
      if (def.id === 'star_pathway' && !this.puzzle.starsLit) show = false;
      btn.hidden = !show;
      if (!show) continue;

      const lx = this.stage.x + def.x * this.stage.width;
      const ly = this.stage.y + def.y * this.stage.height;
      btn.style.left = `${lx * this.viewportScale}px`;
      btn.style.top = `${ly * this.viewportScale}px`;

      const dimmed = def.id === 'armillary' && !this.puzzle.isTelescopeSolved;
      btn.classList.toggle('dimmed', dimmed);
    }
  }

  private drawAtmosphere(_dt: number): void {
    const g = this.atmosphere;
    g.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;

    for (const st of this.stars) {
      const px = sx + st.x * sw;
      const py = sy + st.y * sh;
      const twinkle = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(this.elapsed * st.speed + st.phase));
      const color = this.currentRoom === 'study' ? 0xe7effc : 0xffe8a8;
      g.circle(px, py, st.size * 2.1).fill({ color, alpha: twinkle * 0.22 });
      g.circle(px, py, st.size).fill({ color: 0xfffaf0, alpha: twinkle });
    }
  }

  private drawRoomEffects(dt: number): void {
    const g = this.fxLayer;
    g.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;

    if (this.currentRoom === 'terrace' && this.meteorProgress >= 0) {
      this.meteorProgress += dt * 0.95;
      if (this.meteorProgress >= 1) {
        this.meteorProgress = -1;
      } else {
        const t = this.meteorProgress;
        const headX = sx + (0.28 + t * 0.36) * sw;
        const headY = sy + (0.10 + t * 0.19) * sh;
        const tailX = headX - 95;
        const tailY = headY - 48;
        const alpha = Math.sin(t * Math.PI);
        g.moveTo(tailX, tailY).lineTo(headX, headY).stroke({
          width: 3,
          color: 0xfff3c8,
          alpha: 0.85 * alpha,
          cap: 'round',
        });
        g.circle(headX, headY, 5).fill({ color: 0xffffff, alpha });
      }
    }

    if (this.currentRoom === 'study' && this.globeBurst > 0) {
      this.globeBurst = Math.max(0, this.globeBurst - dt * 0.9);
      const gx = sx + 0.34 * sw;
      const gy = sy + 0.52 * sh;
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + (1 - this.globeBurst) * 2.4;
        const r = 24 + (1 - this.globeBurst) * 58;
        g.circle(gx + Math.cos(ang) * r, gy + Math.sin(ang) * r, 3).fill({
          color: 0xffe49c,
          alpha: this.globeBurst,
        });
      }
    }

    if (this.currentRoom === 'cloister' && this.owlShimmer > 0) {
      this.owlShimmer = Math.max(0, this.owlShimmer - dt * 0.85);
      const ox = sx + 0.67 * sw;
      const oy = sy + 0.57 * sh;
      g.circle(ox, oy, 38 + (1 - this.owlShimmer) * 26).stroke({
        width: 2,
        color: 0xffe6a6,
        alpha: 0.7 * this.owlShimmer,
      });
    }

    if (this.currentRoom === 'cloister' && this.moonRipple > 0) {
      this.moonRipple = Math.max(0, this.moonRipple - dt * 0.8);
      const mx = sx + 0.09 * sw;
      const my = sy + 0.76 * sh;
      g.circle(mx, my, 24 + (1 - this.moonRipple) * 76).stroke({
        width: 2.5,
        color: 0xdbe9ff,
        alpha: 0.85 * this.moonRipple,
      });
    }
  }
}
