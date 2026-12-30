import { Container, Graphics, MeshRope, Point, Rectangle, Sprite, Texture, type FederatedPointerEvent } from 'pixi.js';
import type { Vec2 } from '../core/types';
import act3Config from '../data/act3.json';
import type { Act3PuzzleEngine, Act3RoomId } from '../puzzles/Act3PuzzleEngine';
import { preloadTextures } from './assetPath';
import { ACT3_APPROACH, ACT3_FLOORS, ACT3_WALK_START, findAct3Path, isAct3ForegroundInFront } from './act3Walk';

export type Act3HotspotId =
  | 'departure_board'
  | 'lost_and_found'
  | 'ticket_punch'
  | 'brass_speaker'
  | 'to_platform'
  | 'brass_clock'
  | 'old_suitcase'
  | 'paper_plane'
  | 'to_tower'
  | 'to_hall'
  | 'board_train'
  | 'track_map'
  | 'track_levers'
  | 'telegraph'
  | 'to_platform_from_tower'
  | 'sunset_sketchbook'
  | 'hot_cocoa'
  | 'birthday_picture'
  | 'depart_window';

interface Act3HotspotDef {
  readonly id: Act3HotspotId;
  readonly room: Act3RoomId;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly kind: 'interact' | 'nav';
}

export interface Act3SceneCallbacks {
  onInteract: (hotspotId: Act3HotspotId) => void;
  canInteract: () => boolean;
}

const LOGICAL_HEIGHT = 1080;

const MAISUI = 'assets/characters/maisui/';
const CHARACTER_TEXTURES = {
  idle: `${MAISUI}idle.png`,
  scarf: `${MAISUI}scarf_tail.png`, lantern: `${MAISUI}lantern.png`,
} as const;
const WALK_FRAMES = [1, 2, 3, 4].map(frame => `${MAISUI}walk_${frame}.png`);

/** Reference height for each fixed shot with a visible character. */
const CHARACTER_BLOCKING = {
  hall: 264, platform: 212,
} as const;

function hasWalkingCast(room: Act3RoomId): room is keyof typeof CHARACTER_BLOCKING {
  return room === 'hall' || room === 'platform';
}
const WALK_SPEED = .32;

type CastPose = 'idle' | 'walk';
interface CastPlacement { feet: Vec2; facing: 1 | -1; pose: CastPose }

class StillFrameMaisui extends Container {
  private readonly body = new Sprite(Texture.EMPTY);
  private readonly lamp = new Sprite(Texture.EMPTY);
  private readonly halo = new Sprite(Texture.EMPTY);
  private readonly shadow = new Graphics();
  private readonly points = Array.from({ length: 8 }, (_, i) => new Point(-i * 12, 0));
  private rope?: MeshRope;
  private action: CastPose = 'idle';

  constructor(private readonly textures: ReadonlyMap<string, Texture>, glow: Texture) {
    super();
    this.label = 'act3-maisui';
    this.eventMode = 'none';
    this.shadow.ellipse(0, -1, 24, 6).fill({ color: 0x33231f, alpha: .23 });
    this.body.anchor.set(.5, .987);
    this.body.tint = 0xfff1e4;
    this.lamp.anchor.set(.5, .26);
    this.lamp.texture = textures.get(CHARACTER_TEXTURES.lantern) ?? Texture.EMPTY;
    this.lamp.width = 41;
    this.lamp.height = 41;
    this.halo.anchor.set(.5);
    this.halo.texture = glow;
    this.halo.width = 154;
    this.halo.height = 154;
    this.addChild(this.halo, this.shadow);

    const scarf = textures.get(CHARACTER_TEXTURES.scarf);
    if (scarf) {
      this.rope = new MeshRope({ texture: scarf, points: this.points });
      this.rope.scale.set(9 / scarf.height);
      this.rope.tint = 0xf6dfcb;
      this.addChild(this.rope);
    }
    this.addChild(this.body, this.lamp);
    this.showPose('idle');
  }

  showPose(pose: CastPose): void {
    this.action = pose;
  }

  pose(time: number, walkingTime = 0): void {
    const walking = this.action === 'walk';
    const frame = walking ? WALK_FRAMES[Math.floor(walkingTime * 9) % WALK_FRAMES.length]
      : CHARACTER_TEXTURES.idle;
    const texture = this.textures.get(frame) ?? this.textures.get(CHARACTER_TEXTURES.idle) ?? Texture.EMPTY;
    if (this.body.texture !== texture) this.body.texture = texture;
    this.visible = texture !== Texture.EMPTY;
    const breath = Math.sin(time * 1.55);
    const bodyScale = 176 / this.body.texture.height;
    this.body.scale.set(bodyScale, bodyScale * (1 + breath * .008));
    const handX = 19 + (walking ? Math.sin(walkingTime * 14) * 4 : 0);
    const handY = -67 - breath * .55;
    this.lamp.position.set(handX, handY);
    this.lamp.rotation = Math.sin(time * 1.25) * .045;
    this.halo.position.set(handX, handY + 12);
    this.halo.alpha = .70 + breath * .09;
    if (!this.rope) return;
    const scale = this.rope.scale.x;
    this.points.forEach((point, i) => {
      const t = i / (this.points.length - 1);
      const x = -9 - t * (walking ? 60 : 51);
      const y = -113 - breath * .9 + t * (walking ? 12 : 19) + t * Math.sin(time * 2.1 - t * 3.7) * 3;
      point.set(x / scale, y / scale);
    });
  }
}

function makeLanternHalo(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.EMPTY;
  const light = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  light.addColorStop(0, 'rgba(255, 214, 131, .58)');
  light.addColorStop(.48, 'rgba(255, 166, 83, .21)');
  light.addColorStop(1, 'rgba(255, 140, 59, 0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 96, 96);
  return Texture.from(canvas);
}

/** 全部 16:9 归一化热点坐标（精确对齐 5 张实机水彩底图物件） */
const HOTSPOTS: readonly Act3HotspotDef[] = [
  // 镜一 · 暮色售票厅
  { id: 'departure_board', room: 'hall', x: 0.27, y: 0.21, label: '机械翻牌时刻表', kind: 'interact' },
  { id: 'lost_and_found', room: 'hall', x: 0.40, y: 0.56, label: '失物招领木柜', kind: 'interact' },
  { id: 'ticket_punch', room: 'hall', x: 0.22, y: 0.58, label: '复古售票窗与打孔机', kind: 'interact' },
  { id: 'brass_speaker', room: 'hall', x: 0.88, y: 0.20, label: '老式黄铜广播喇叭', kind: 'interact' },
  { id: 'to_platform', room: 'hall', x: 0.645, y: 0.59, label: '前往晚霞云轨月台', kind: 'nav' },

  // 镜二 · 晚霞云轨月台
  { id: 'brass_clock', room: 'platform', x: 0.39, y: 0.36, label: '双面黄铜老挂钟', kind: 'interact' },
  { id: 'old_suitcase', room: 'platform', x: 0.20, y: 0.65, label: '贴满邮票的旧皮箱', kind: 'interact' },
  { id: 'paper_plane', room: 'platform', x: 0.48, y: 0.60, label: '栏杆上的纸飞机', kind: 'interact' },
  { id: 'to_tower', room: 'platform', x: 0.92, y: 0.44, label: '前往信号塔控制室', kind: 'nav' },
  { id: 'to_hall', room: 'platform', x: 0.035, y: 0.55, label: '返回暮色售票厅', kind: 'nav' },
  { id: 'board_train', room: 'platform', x: 0.67, y: 0.56, label: '登上晚班云轨列车', kind: 'nav' },

  // 镜三 · 信号塔控制室
  { id: 'track_map', room: 'tower', x: 0.075, y: 0.37, label: '发光云轨线路图', kind: 'interact' },
  { id: 'track_levers', room: 'tower', x: 0.45, y: 0.53, label: '三根黄铜道岔拉杆', kind: 'interact' },
  { id: 'telegraph', room: 'tower', x: 0.145, y: 0.61, label: '老式黄铜发报机', kind: 'interact' },
  { id: 'to_platform_from_tower', room: 'tower', x: 0.79, y: 0.78, label: '返回晚霞云轨月台', kind: 'nav' },

  // 镜四 · 晚班云轨车厢内
  { id: 'sunset_sketchbook', room: 'carriage', x: 0.55, y: 0.67, label: '窗边晚霞速写本', kind: 'interact' },
  { id: 'hot_cocoa', room: 'carriage', x: 0.45, y: 0.62, label: '冒热气的热可可', kind: 'interact' },
  { id: 'birthday_picture', room: 'carriage', x: 0.858, y: 0.36, label: '看看车厢里的挂画', kind: 'interact' },
  { id: 'depart_window', room: 'carriage', x: 0.50, y: 0.42, label: '随晚霞启程', kind: 'nav' },
];

/**
 * 第三幕《暮云车站》16:9 纯定镜分镜场景
 * 零长卷滚动、零多边形穿模；支持 350ms 柔和切镜、列车进站无缝切换与纯视觉微光/波纹引导。
 */
export class Act3Scene extends Container {
  private readonly backdrop = new Graphics();
  private readonly outgoingSprite = new Sprite(Texture.EMPTY);
  private readonly currentSprite = new Sprite(Texture.EMPTY);
  private readonly atmosphere = new Graphics();
  private readonly fxLayer = new Graphics();
  private readonly castLayer = new Container();
  private readonly groundInput = new Graphics();
  private readonly currentOcclusion = new Sprite(Texture.EMPTY);
  private readonly outgoingOcclusion = new Sprite(Texture.EMPTY);
  private readonly currentMask = new Graphics();
  private readonly outgoingMask = new Graphics();
  private currentPlacement: CastPlacement = { feet: ACT3_WALK_START.hall, facing: 1, pose: 'idle' };
  private outgoingPlacement: CastPlacement = this.currentPlacement;
  private waypoints: Vec2[] = [];
  private arrival: Act3HotspotId | null = null;
  private walkingTime = 0;
  private outgoingMaisui?: StillFrameMaisui;
  private currentMaisui?: StillFrameMaisui;
  private outgoingRoom: Act3RoomId = 'hall';
  private drawnRoom: Act3RoomId = 'hall';
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  private readonly textures = new Map<string, Texture>();
  private readonly spotsHost = document.createElement('div');
  private readonly markers = new Map<Act3HotspotId, HTMLButtonElement>();
  private readonly motes = Array.from({ length: 28 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: 0.015 + Math.random() * 0.025,
    phase: Math.random() * Math.PI * 2,
    size: 2 + Math.random() * 3.5,
  }));

  private viewportWidth = 1920;
  private viewportScale = 1;
  private stage = { x: 0, y: 0, width: 1920, height: 1080 };
  private currentRoom: Act3RoomId = 'hall';
  private active = false;
  private elapsed = 0;
  private crossfade = 1;
  private paperPlaneProgress = -1;
  private telegraphFlash = 0;
  private cocoaSteamBoost = 0;
  private loading?: Promise<void>;

  constructor(
    host: HTMLElement,
    initialWidth: number,
    private readonly puzzle: Act3PuzzleEngine,
    private readonly callbacks: Act3SceneCallbacks,
  ) {
    super();
    this.viewportWidth = initialWidth;
    this.visible = false;

    this.addChild(this.backdrop, this.outgoingSprite, this.currentSprite, this.atmosphere, this.castLayer, this.fxLayer, this.groundInput);
    this.currentOcclusion.mask = this.currentMask;
    this.outgoingOcclusion.mask = this.outgoingMask;
    this.groundInput.eventMode = 'static';
    this.groundInput.on('pointertap', (event: FederatedPointerEvent) => {
      if (!this.active || !hasWalkingCast(this.currentRoom) || !this.callbacks.canInteract()) return;
      const local = event.getLocalPosition(this);
      this.walkTo({ x: (local.x - this.stage.x) / this.stage.width, y: (local.y - this.stage.y) / this.stage.height });
    });

    this.spotsHost.className = 'act3-hotspots';
    this.spotsHost.hidden = true;
    for (const def of HOTSPOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `act3-hotspot ${def.kind}`;
      btn.dataset.spot = def.id;
      btn.setAttribute('aria-label', def.label);
      if (def.id === 'depart_window') {
        btn.textContent = `✦ ${def.label}`;
      } else {
        btn.innerHTML = '<span class="act3-ripple" aria-hidden="true"></span><span class="act3-glow" aria-hidden="true"></span>';
      }
      btn.addEventListener('click', () => {
        if (!this.active || !this.callbacks.canInteract()) return;
        if (!hasWalkingCast(def.room) || def.id === 'birthday_picture') {
          this.callbacks.onInteract(def.id);
          return;
        }
        this.walkTo(ACT3_APPROACH[def.id], def.id);
      });
      this.markers.set(def.id, btn);
      this.spotsHost.append(btn);
    }
    host.append(this.spotsHost);
    this.resize(initialWidth, 1);
  }

  get room(): Act3RoomId {
    return this.currentRoom;
  }

  preload(): Promise<void> {
    return (this.loading ??= this.loadAssets());
  }

  private async loadAssets(): Promise<void> {
    const paths = [
      act3Config.assets.hall,
      act3Config.assets.platformEmpty,
      act3Config.assets.platformTrain,
      act3Config.assets.tower,
      act3Config.assets.carriage,
      ...Object.values(CHARACTER_TEXTURES),
      ...WALK_FRAMES,
    ];
    const loaded = await preloadTextures(paths);
    for (const [k, tex] of loaded) {
      this.textures.set(k, tex);
    }
    const halo = makeLanternHalo();
    this.outgoingMaisui = new StillFrameMaisui(this.textures, halo);
    this.currentMaisui = new StillFrameMaisui(this.textures, halo);
    this.castLayer.addChild(this.outgoingMaisui, this.outgoingOcclusion, this.outgoingMask,
      this.currentMaisui, this.currentOcclusion, this.currentMask);
    this.applyRoomTexture(this.currentRoom, true);
  }

  resize(logicalWidth: number, scale: number): void {
    this.viewportWidth = Math.max(logicalWidth, 1);
    this.viewportScale = Math.max(scale, 0.1);

    // 16:9 纯定镜自适应：电脑端满屏铺满，窄屏/手机端完整保留全部归一化热区不裁切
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

    this.backdrop.clear().rect(0, 0, this.viewportWidth, LOGICAL_HEIGHT).fill(0x1f1924);
    this.layoutSprite(this.outgoingSprite);
    this.layoutSprite(this.currentSprite);
    this.groundInput.hitArea = new Rectangle(this.stage.x, this.stage.y, this.stage.width, this.stage.height);
    this.layoutCast();
    this.positionMarkers();
  }

  present(room: Act3RoomId, active: boolean): void {
    this.active = active;
    this.visible = active;
    this.spotsHost.hidden = !active;
    this.setRoom(room, true);
    if (active) {
      this.positionMarkers();
    }
  }

  hide(): void {
    this.active = false;
    this.visible = false;
    this.spotsHost.hidden = true;
    this.stopWalking();
  }

  /** 350ms 柔和交叉淡入淡出切镜 */
  setRoom(room: Act3RoomId, immediate = false): void {
    if (room !== this.currentRoom) {
      this.stopWalking();
      this.outgoingPlacement = this.currentPlacement;
      this.currentPlacement = { feet: ACT3_WALK_START[room], facing: 1, pose: 'idle' };
    }
    this.currentRoom = room;
    this.applyRoomTexture(room, immediate);
    this.positionMarkers();
  }

  /** 列车进站后刷新月台底图（空月台 -> 列车进站版柔和过渡） */
  refreshPlatformTrain(immediate = false): void {
    if (this.currentRoom === 'platform') {
      this.applyRoomTexture('platform', immediate);
      this.positionMarkers();
    }
  }

  launchPaperPlane(): void {
    this.paperPlaneProgress = 0;
  }

  pulseTelegraph(): void {
    this.telegraphFlash = 1;
  }

  boostCocoaSteam(): void {
    this.cocoaSteamBoost = 2.6;
  }

  private walkTo(target: Vec2, callback: Act3HotspotId | null = null): void {
    const from = this.currentPlacement.feet;
    const path = findAct3Path(this.currentRoom, from, target);
    if (!path) return;
    this.currentPlacement = { ...this.currentPlacement, feet: from, pose: 'walk' };
    this.waypoints = path;
    this.arrival = callback;
  }

  private stopWalking(): void {
    this.waypoints = [];
    this.arrival = null;
    if (this.currentPlacement.pose === 'walk') this.currentPlacement = { ...this.currentPlacement, pose: 'idle' };
  }

  private advanceWalking(dt: number): Act3HotspotId | null {
    if (!this.active || !this.callbacks.canInteract() || !this.waypoints.length) return null;
    this.walkingTime += dt;
    let remaining = WALK_SPEED * dt;
    while (this.waypoints.length) {
      const next = this.waypoints[0];
      const { feet, facing } = this.currentPlacement;
      const dx = next.x - feet.x;
      const dy = next.y - feet.y;
      const distance = Math.hypot(dx * 16 / 9, dy);
      const direction = Math.abs(dx) < .001 ? facing : dx > 0 ? 1 : -1;
      if (distance > remaining) {
        const fraction = remaining / distance;
        this.currentPlacement = { feet: { x: feet.x + dx * fraction, y: feet.y + dy * fraction }, facing: direction, pose: 'walk' };
        return null;
      }
      this.currentPlacement = { feet: next, facing: direction, pose: 'walk' };
      remaining -= distance;
      this.waypoints.shift();
    }
    const arrived = this.arrival;
    this.stopWalking();
    return arrived;
  }

  update(dt: number): void {
    if (!this.visible) return;
    this.elapsed += dt;
    const arrived = this.advanceWalking(dt);

    if (this.crossfade < 1) {
      this.crossfade = Math.min(1, this.crossfade + dt / 0.35);
      this.currentSprite.alpha = this.crossfade;
      if (this.crossfade >= 1) {
        this.outgoingSprite.visible = false;
      }
    }

    const time = this.reducedMotion.matches ? 0 : this.elapsed;
    this.layoutCast();
    if (hasWalkingCast(this.drawnRoom)) this.currentMaisui?.pose(time, this.walkingTime);
    if (this.outgoingSprite.visible && hasWalkingCast(this.outgoingRoom)) this.outgoingMaisui?.pose(time);
    this.syncCastFade();

    this.drawAtmosphere(dt);
    this.drawRoomEffects(dt);
    if (arrived && this.active && this.callbacks.canInteract()) this.callbacks.onInteract(arrived);
  }

  private resolveTexturePath(room: Act3RoomId): string {
    switch (room) {
      case 'hall':
        return act3Config.assets.hall;
      case 'platform':
        return this.puzzle.trainArrived
          ? act3Config.assets.platformTrain
          : act3Config.assets.platformEmpty;
      case 'tower':
        return act3Config.assets.tower;
      case 'carriage':
        return act3Config.assets.carriage;
    }
  }

  private applyRoomTexture(room: Act3RoomId, immediate: boolean): void {
    const nextTex = this.textures.get(this.resolveTexturePath(room));
    if (!nextTex) return;

    const fade = !immediate && this.currentSprite.texture !== Texture.EMPTY && this.currentSprite.texture !== nextTex;
    if (fade) {
      this.outgoingSprite.texture = this.currentSprite.texture;
      this.outgoingSprite.alpha = 1;
      this.outgoingSprite.visible = true;
      this.layoutSprite(this.outgoingSprite);

      this.currentSprite.texture = nextTex;
      this.currentSprite.alpha = 0;
      this.crossfade = 0;
      this.outgoingRoom = this.drawnRoom;
    } else {
      this.outgoingSprite.visible = false;
      this.currentSprite.texture = nextTex;
      this.currentSprite.alpha = 1;
      this.crossfade = 1;
    }
    this.drawnRoom = room;
    this.layoutCast();
    this.syncCastFade();
    this.layoutSprite(this.currentSprite);
  }

  private layoutMaisui(actor: StillFrameMaisui | undefined, room: Act3RoomId, placement: CastPlacement): void {
    if (!actor || !hasWalkingCast(room)) return;
    const { feet, facing, pose } = placement;
    const depth = 1 + (feet.y - .85) * .82;
    const scale = CHARACTER_BLOCKING[room] / 176 * depth * this.stage.height / LOGICAL_HEIGHT;
    actor.position.set(this.stage.x + this.stage.width * feet.x, this.stage.y + this.stage.height * feet.y);
    actor.scale.set(scale * facing, scale);
    actor.showPose(pose);
  }

  private layoutCast(): void {
    this.layoutMaisui(this.currentMaisui, this.drawnRoom, this.currentPlacement);
    this.drawForeground(this.currentOcclusion, this.currentMask, this.currentSprite, this.drawnRoom, this.currentPlacement);
    if (this.outgoingSprite.visible) {
      this.layoutMaisui(this.outgoingMaisui, this.outgoingRoom, this.outgoingPlacement);
      this.drawForeground(this.outgoingOcclusion, this.outgoingMask, this.outgoingSprite, this.outgoingRoom, this.outgoingPlacement);
    }
  }

  private drawForeground(sprite: Sprite, mask: Graphics, background: Sprite, room: Act3RoomId, placement: CastPlacement): void {
    if (sprite.texture !== background.texture) sprite.texture = background.texture;
    this.layoutSprite(sprite);
    mask.clear();
    if (!hasWalkingCast(room)) return;
    for (const foreground of ACT3_FLOORS[room].foreground) {
      if (!isAct3ForegroundInFront(foreground, placement.feet)) continue;
      const points = foreground.shape.flatMap(([x, y]) => [this.stage.x + x * this.stage.width, this.stage.y + y * this.stage.height]);
      mask.poly(points).fill(0xffffff);
    }
  }

  private syncCastFade(): void {
    if (!this.currentMaisui || !this.outgoingMaisui) return;
    // The train uses the same platform shot, so only the background dissolves during arrival.
    const differentRoom = this.outgoingRoom !== this.drawnRoom && this.outgoingSprite.visible;
    this.currentMaisui.alpha = hasWalkingCast(this.drawnRoom) ? (differentRoom ? this.crossfade : 1) : 0;
    this.outgoingMaisui.alpha = differentRoom && hasWalkingCast(this.outgoingRoom) ? 1 - this.crossfade : 0;
    this.currentOcclusion.alpha = this.currentMaisui.alpha;
    this.outgoingOcclusion.alpha = this.outgoingMaisui.alpha;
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
      if (def.id === 'board_train' && !this.puzzle.trainArrived) show = false;
      btn.hidden = !show;
      if (!show) continue;

      const lx = this.stage.x + def.x * this.stage.width;
      const ly = this.stage.y + def.y * this.stage.height;
      btn.style.left = `${lx * this.viewportScale}px`;
      btn.style.top = `${ly * this.viewportScale}px`;

      // 信号塔未解锁前，楼梯入口微光保持更柔和暗淡；解锁后暖金提亮
      const dimmed = def.id === 'to_tower' && !this.puzzle.isTowerUnlocked;
      btn.classList.toggle('dimmed', dimmed);
    }
  }

  private drawAtmosphere(dt: number): void {
    const g = this.atmosphere;
    g.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;

    for (const m of this.motes) {
      m.x = (m.x + m.speed * dt * (this.currentRoom === 'carriage' ? 1.8 : 0.6)) % 1;
      const px = sx + m.x * sw;
      const py = sy + (m.y + Math.sin(this.elapsed * 0.9 + m.phase) * 0.025) * sh;
      const alpha = 0.22 + 0.36 * (0.5 + 0.5 * Math.sin(this.elapsed * 1.6 + m.phase));
      const color = this.currentRoom === 'tower' ? 0xffe0a6 : 0xffdf9c;
      g.circle(px, py, m.size * 2.2).fill({ color, alpha: alpha * 0.28 });
      g.circle(px, py, m.size).fill({ color: 0xfff8e2, alpha });
    }
  }

  private drawRoomEffects(dt: number): void {
    const g = this.fxLayer;
    g.clear();
    const { x: sx, y: sy, width: sw, height: sh } = this.stage;

    // 纸飞机顺晚风滑翔进橘粉色云海
    if (this.currentRoom === 'platform' && this.paperPlaneProgress >= 0) {
      this.paperPlaneProgress += dt * 0.42;
      if (this.paperPlaneProgress >= 1) {
        this.paperPlaneProgress = -1;
      } else {
        const t = this.paperPlaneProgress;
        const px = sx + (0.48 + t * 0.36) * sw;
        const py = sy + (0.60 - Math.sin(t * Math.PI * 0.85) * 0.22 - t * 0.14) * sh;
        const alpha = Math.sin(t * Math.PI);
        g.poly([px - 14, py + 4, px + 16, py - 5, px - 6, py + 10])
          .fill({ color: 0xfff8e8, alpha: 0.92 * alpha });
        g.circle(px - 18, py + 6, 6).fill({ color: 0xffdf9e, alpha: 0.32 * alpha });
      }
    }

    // 发报机摩尔斯微光回应
    if (this.currentRoom === 'tower' && this.telegraphFlash > 0) {
      this.telegraphFlash = Math.max(0, this.telegraphFlash - dt * 1.2);
      const px = sx + 0.145 * sw;
      const py = sy + 0.61 * sh;
      g.circle(px, py, 26 * (1.2 - this.telegraphFlash * 0.4)).fill({
        color: 0xffdf8c,
        alpha: 0.45 * this.telegraphFlash,
      });
    }

    // 车厢热可可袅袅白气
    if (this.currentRoom === 'carriage') {
      this.cocoaSteamBoost = Math.max(0, this.cocoaSteamBoost - dt);
      const cupX = sx + 0.445 * sw;
      const cupY = sy + 0.60 * sh;
      const strength = this.cocoaSteamBoost > 0 ? 0.55 : 0.28;
      for (let i = 0; i < 3; i++) {
        const p = (this.elapsed * 0.45 + i * 0.33) % 1;
        const wx = cupX + Math.sin(this.elapsed * 2 + i * 2) * 10;
        const wy = cupY - p * 62;
        g.circle(wx, wy, 5 + p * 12).fill({ color: 0xfff7ea, alpha: strength * (1 - p) });
      }
    }
  }
}
