import { Container, Graphics, MeshRope, Point, Rectangle, Sprite, Texture, type FederatedPointerEvent } from 'pixi.js';
import type { AudioManager } from '../audio/AudioManager';
import type { Act2PuzzleEngine } from '../core/Act2PuzzleEngine';
import { CameraController } from '../core/CameraController';
import { LanternFollow } from '../core/LanternFollow';
import { ScarfPhysics } from '../core/ScarfPhysics';
import type { FacingDirection, Vec2 } from '../core/types';
import act2 from '../data/act2.json';
import { ACT2_HEIGHT, ACT2_START, ACT2_WIDTH, INDOOR_SPOTS, OUTDOOR_SPOTS, clampAct2Walk, type Act2Progress } from '../data/act2World';
import { assetUrl, preloadTextures } from './assetPath';

export type Act2Interaction = typeof act2.interactions[number];

interface Act2SceneCallbacks {
  onInteract(interaction: Act2Interaction): void;
  canInteract(): boolean;
}

const CHARACTER = 'assets/characters/maisui/';
const SOLVED_SHELF_PATH = 'assets/scenes/act2/act2_bookshelf_solved.png';
const WALK_FRAMES = ['walk_1', 'walk_2', 'walk_3', 'walk_4'] as const;
const POSES = ['idle', 'inspect', 'raise_lantern', ...WALK_FRAMES] as const;
type Pose = typeof POSES[number];

// 基于 151px 基准身高的领口相对偏移（渲染时按 depthScale 等比放大）
const NECK: Record<'idle' | 'walk' | 'inspect' | 'raise_lantern', Vec2> = {
  idle: { x: 10, y: 105 },
  walk: { x: 12, y: 103 },
  inspect: { x: -4, y: 70 },
  raise_lantern: { x: 13, y: 104 },
};

// 书屋室内 2×2 空木书格在 4:3 画面中的精确归一化区域
const SOLVED_SHELF_RECT = { x: 0.371, y: 0.36, w: 0.135, h: 0.178 } as const;

/**
 * 第二幕室外严格可行走视觉多边形（直接对应 4320×1080 画面脚底 Y 坐标）：
 * - 左侧雨巷至书屋正门木阶（x: 160 → 1580）：青石板宽路 + 正门木阶凸起可站立区
 * - 正门木阶右缘至连廊石阶左缘（x: 1630 → 1980）：上边界压低至 y = 922 ~ 934，
 *   严格绕行于竹筒流水石水池与石砌矮墙正前方的青石板路，严禁踩上石墙与水池
 * - 右侧连廊入口石阶（x: 2060 → 2320）：第二处向上凸起可站立区，连廊门口封死上边界
 * - 右侧通往渡口仅允许走下方宽木栈桥板面（x: 2480 → 3940）
 */
const VISUAL_WALK_BAND = [
  [160, 855, 955],   // 左侧竹林雨巷青石板
  [900, 850, 965],   // 油纸伞架与橘猫长凳前
  [1260, 845, 972],  // 书屋正门木阶左缘
  [1580, 840, 972],  // 书屋正门木阶（凸起可站立区 1）
  [1630, 932, 982],  // 木阶右缘压低：绕行至竹筒石水池正前方青石板（严禁踩水池）
  [1790, 934, 986],  // 石水池前缘正下方湿润青石板路
  [1980, 922, 982],  // 石砌矮墙与室外矮书架底座正前方青石板（严禁踩墙）
  [2060, 865, 978],  // 踏上右侧连廊入口石阶下缘
  [2190, 812, 975],  // 右侧连廊入口石阶（凸起可站立区 2）
  [2320, 818, 985],  // 连廊门口处封死上边界（门口隐藏书签仍可顺手拾取）
  [2480, 960, 1016], // 转向画面下方宽木栈桥入口
  [2880, 902, 954],  // 宽木栈桥中段板面
  [3300, 836, 882],  // 宽木栈桥右上段板面
  [3660, 778, 818],  // 渡口引桥板面
  [3940, 766, 804],  // 临雨渡口纸灯小舟旁（严格锁死于水面之前）
] as const;

/** 限制室外脚底坐标严格落在青石板路、书屋石阶前与下方宽木栈桥板面上 */
function clampVisualWalk(x: number, y: number): Vec2 {
  const minX = VISUAL_WALK_BAND[0][0];
  const maxX = VISUAL_WALK_BAND[VISUAL_WALK_BAND.length - 1][0];
  const cx = Math.max(minX, Math.min(maxX, x));
  const idx = VISUAL_WALK_BAND.findIndex(([edge], i) => i > 0 && cx <= edge);
  const [x0, top0, bot0] = VISUAL_WALK_BAND[Math.max(0, idx - 1)];
  const [x1, top1, bot1] = VISUAL_WALK_BAND[Math.max(1, idx)];
  const t = x1 === x0 ? 0 : (cx - x0) / (x1 - x0);
  const top = top0 + (top1 - top0) * t;
  const bottom = bot0 + (bot1 - bot0) * t;
  return { x: cx, y: Math.max(top, Math.min(bottom, y)) };
}

/** 2.5D 近大远小缩放倍率：后方石阶/连廊口约 1.25x，前景青石板与宽木栈桥约 1.45x ~ 1.52x */
function computeDepthMultiplier(footY: number): number {
  const t = Math.max(0, Math.min(1, (footY - 785) / (985 - 785)));
  return 1.25 + t * 0.27;
}

/** 各室外交互点在 4320×1080 实景中的微光锚点坐标（对应雨伞、橘猫、门廊、书签与小舟） */
const VISUAL_OUTDOOR_MARKERS: Record<keyof typeof OUTDOOR_SPOTS, { x: number; y: number; walkX: number; walkY: number }> = {
  old_umbrella: { x: 675, y: 735, walkX: 675, walkY: 888 },
  eaves_cat: { x: 895, y: 745, walkX: 895, walkY: 885 },
  alley_bookmark: { x: 1035, y: 805, walkX: 1035, walkY: 882 },
  wet_tiles: { x: 1185, y: 745, walkX: 1185, walkY: 878 },
  bookshop_door: { x: 1525, y: 690, walkX: 1525, walkY: 855 },
  corridor_bookmark: { x: 2245, y: 725, walkX: 2245, walkY: 825 },
  paper_boat: { x: 3960, y: 755, walkX: 3920, walkY: 785 },
};

export class Act2Scene extends Container {
  private readonly outside = new Container();
  private readonly inside = new Container();
  private readonly landscape = new Container();
  private readonly coverSides = new Graphics();
  private readonly weather = new Graphics();
  private readonly light = new Graphics();
  private readonly pointer = new Graphics();
  private readonly playerSprite = new Sprite();
  private readonly lampSprite = new Sprite();
  private readonly boat = new Sprite();
  private readonly indoorArt = new Sprite();
  private readonly solvedShelfGlow = new Graphics();
  private readonly solvedShelfSprite = new Sprite();
  private readonly scarf = new ScarfPhysics();
  private readonly lantern = new LanternFollow();
  private readonly camera: CameraController;
  private readonly ropePoints = Array.from({ length: 7 }, (_, index) => new Point(index * 12, 0));
  private scarfMesh?: MeshRope;
  private scarfTexHeight = 1;
  private readonly frames = new Map<Pose, Texture>();
  private readonly keys = new Set<string>();
  private readonly spots = document.createElement('div');
  private readonly markers = new Map<string, HTMLButtonElement>();
  private readonly rain = Array.from({ length: 176 }, () => ({ x: Math.random(), y: Math.random(), depth: .5 + Math.random() * .6 }));
  private readonly ripples = Array.from({ length: 38 }, () => ({ x: Math.random() * ACT2_WIDTH, phase: Math.random() }));
  private viewportWidth: number;
  private viewportScale = 1;
  private room = { x: 0, y: 0, width: 0, height: 0 };
  private player: Vec2 = clampVisualWalk(ACT2_START.x, 895);
  private facing: FacingDirection = 1;
  private target: Vec2 | null = null;
  private arrival: Act2Interaction | null = null;
  private location: Act2Progress['location'] = 'outdoor';
  private active = false;
  private elapsed = 0;
  private crouch = 0;
  private stepTimer = 0;
  private rainLevel = 1;
  private solvedShelfAlpha = 0;
  private loading?: Promise<void>;

  constructor(host: HTMLElement, width: number, private readonly puzzle: Act2PuzzleEngine,
    private readonly audio: AudioManager, private readonly callbacks: Act2SceneCallbacks) {
    super();
    this.viewportWidth = width;
    this.camera = new CameraController(ACT2_WIDTH, width);
    this.visible = false;
    this.addChild(this.outside, this.inside);
    this.outside.addChild(this.landscape, this.weather, this.pointer);
    this.landscape.addChild(this.boat, this.light, this.playerSprite, this.lampSprite);
    this.inside.addChild(this.coverSides, this.indoorArt, this.solvedShelfGlow, this.solvedShelfSprite);
    this.playerSprite.anchor.set(.5, .987);
    this.lampSprite.anchor.set(.5);
    this.boat.anchor.set(.5, .65);
    this.solvedShelfSprite.alpha = 0;
    this.pointer.eventMode = 'static';
    this.pointer.on('pointertap', (event: FederatedPointerEvent) => {
      if (!this.canControl()) return;
      const point = event.getLocalPosition(this.landscape);
      this.target = clampVisualWalk(point.x, point.y);
      this.arrival = null;
    });
    this.spots.className = 'act2-hotspots';
    this.spots.hidden = true;
    for (const item of act2.interactions) {
      const isOutdoor = item.locationId !== 'bookshop';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `act2-hotspot ${isOutdoor ? 'outdoor' : 'indoor'}`;
      button.dataset.spot = item.id;
      button.setAttribute('aria-label', item.label);
      // 彻底移除常驻悬浮长句，改为纯视觉呼吸微光点 + 缓慢扩散波纹（室外靠近时仅浮现极小 [E] 圆点）
      button.innerHTML = isOutdoor
        ? '<span class="act2-ripple" aria-hidden="true"></span><span class="act2-glow" aria-hidden="true"></span><span class="act2-key-dot" aria-hidden="true">E</span>'
        : '<span class="act2-ripple" aria-hidden="true"></span><span class="act2-glow" aria-hidden="true"></span>';
      button.addEventListener('click', () => this.selectInteraction(item));
      this.markers.set(item.id, button);
      this.spots.append(button);
    }
    host.append(this.spots);
    this.resize(width, 1);
  }

  preload(): Promise<void> {
    return this.loading ??= this.load();
  }

  private async load(): Promise<void> {
    const scarfPath = CHARACTER + 'scarf_tail.png';
    const lampPath = CHARACTER + 'lantern.png';
    const textures = await preloadTextures([
      act2.assets.outdoor,
      act2.assets.indoor,
      SOLVED_SHELF_PATH,
      act2.assets.boat,
      scarfPath,
      lampPath,
      ...POSES.map(pose => `${CHARACTER}${pose}.png`),
    ]);
    const outdoor = textures.get(act2.assets.outdoor);
    if (outdoor) {
      const panorama = new Sprite(outdoor);
      panorama.width = ACT2_WIDTH;
      panorama.height = ACT2_HEIGHT;
      this.landscape.addChildAt(panorama, 0);
    }
    this.indoorArt.texture = textures.get(act2.assets.indoor) ?? Texture.EMPTY;
    this.solvedShelfSprite.texture = textures.get(SOLVED_SHELF_PATH) ?? Texture.EMPTY;
    this.boat.texture = textures.get(act2.assets.boat) ?? Texture.EMPTY;
    this.boat.width = 480;
    this.boat.height = 235;
    this.boat.position.set(4000, 859);
    this.lampSprite.texture = textures.get(lampPath) ?? Texture.EMPTY;
    for (const pose of POSES) {
      const texture = textures.get(`${CHARACTER}${pose}.png`);
      if (texture) this.frames.set(pose, texture);
    }
    const scarfTexture = textures.get(scarfPath);
    if (scarfTexture) {
      this.scarfTexHeight = Math.max(scarfTexture.height, 1);
      this.scarfMesh = new MeshRope({ texture: scarfTexture, points: this.ropePoints });
      this.landscape.addChildAt(this.scarfMesh, this.landscape.getChildIndex(this.playerSprite));
    }
    this.resize(this.viewportWidth, this.viewportScale);
  }

  resize(width: number, scale: number): void {
    this.viewportWidth = width;
    this.viewportScale = scale;
    this.camera.setViewportWidth(width);
    const roomWidth = Math.min(1440, width);
    this.room = { x: (width - roomWidth) / 2, y: (1080 - roomWidth * .75) / 2, width: roomWidth, height: roomWidth * .75 };
    this.coverSides.clear().rect(0, 0, width, 1080).fill(0x282a25);
    this.indoorArt.position.set(this.room.x, this.room.y);
    this.indoorArt.width = this.room.width;
    this.indoorArt.height = this.room.height;

    // 精确对齐书屋室内正中 2×2 空木书格
    this.solvedShelfSprite.position.set(
      this.room.x + this.room.width * SOLVED_SHELF_RECT.x,
      this.room.y + this.room.height * SOLVED_SHELF_RECT.y,
    );
    this.solvedShelfSprite.width = this.room.width * SOLVED_SHELF_RECT.w;
    this.solvedShelfSprite.height = this.room.height * SOLVED_SHELF_RECT.h;

    this.pointer.hitArea = new Rectangle(0, 0, width, 1080);
  }

  checkpoint(): Act2Progress {
    return {
      location: this.location,
      player: { position: clampAct2Walk(this.player.x, 640), facing: this.facing },
      puzzle: this.puzzle.serialize(),
    };
  }

  restore(saved: Act2Progress | undefined, resume: boolean): void {
    if (saved) this.puzzle.restore(saved.puzzle);
    const startX = resume && saved ? saved.player.position.x : ACT2_START.x;
    this.player = clampVisualWalk(startX, 895);
    this.facing = resume && saved ? saved.player.facing : 1;
    this.camera.snapToPlayer(this.player.x, this.facing);
    this.location = resume && saved ? saved.location : 'outdoor';
    this.crouch = 0;
    this.lantern.setRaised(false);
    // 存档恢复时若已通关，直接保持书格已归位状态
    this.solvedShelfAlpha = this.puzzle.act2Solved ? 1 : 0;
    this.solvedShelfSprite.alpha = this.solvedShelfAlpha;
    this.solvedShelfGlow.clear();
    this.stopInput();
  }

  present(location: Act2Progress['location'], active: boolean): void {
    this.location = location;
    this.active = active;
    this.inside.visible = location === 'indoor';
    this.outside.visible = location === 'outdoor';
    this.spots.hidden = !active;
    this.stopInput();
    if (active) this.update(0);
  }

  hide(): void {
    this.active = false;
    this.spots.hidden = true;
    this.stopInput();
  }

  stopInput(): void {
    this.keys.clear();
    this.target = null;
    this.arrival = null;
  }

  petCat(): void {
    this.crouch = 2.5;
    this.lantern.setRaised(false);
  }

  keyDown(code: string): boolean {
    if (!this.canControl() || this.location === 'indoor') return false;
    if (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) {
      this.keys.add(code);
      this.target = null;
      this.arrival = null;
      return true;
    }
    if (code === 'KeyL') {
      this.lantern.setRaised(!this.lantern.state.isRaised);
      return true;
    }
    if (code !== 'KeyE') return false;
    const closest = (Object.entries(VISUAL_OUTDOOR_MARKERS) as [keyof typeof OUTDOOR_SPOTS, { x: number; y: number; walkX: number; walkY: number }][])
      .filter(([id]) => !this.wasCollected(id))
      .map(([id, spot]) => ({ id, distance: Math.hypot(spot.walkX - this.player.x, (spot.walkY - this.player.y) * 1.1) }))
      .sort((a, b) => a.distance - b.distance)[0];
    const interaction = closest?.distance <= 155 ? act2.interactions.find(item => item.id === closest.id) : undefined;
    if (interaction) this.callbacks.onInteract(interaction);
    return true;
  }

  keyUp(code: string): void { this.keys.delete(code); }

  private canControl(): boolean { return this.active && this.callbacks.canInteract(); }

  private selectInteraction(item: Act2Interaction): void {
    if (!this.canControl()) return;
    const spot = VISUAL_OUTDOOR_MARKERS[item.id as keyof typeof OUTDOOR_SPOTS];
    if (this.location === 'outdoor' && spot && Math.hypot(spot.walkX - this.player.x, spot.walkY - this.player.y) > 130) {
      this.target = clampVisualWalk(spot.walkX, spot.walkY);
      this.arrival = item;
      return;
    }
    this.stopInput();
    this.callbacks.onInteract(item);
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.location === 'indoor') {
      this.updateSolvedShelf(dt);
      this.positionMarkers();
      return;
    }
    this.crouch = Math.max(0, this.crouch - dt);
    const oldX = this.player.x;
    const oldY = this.player.y;
    if (this.canControl()) this.walk(dt);
    const moved = this.player.x !== oldX || this.player.y !== oldY;
    const vx = dt > 0 ? (this.player.x - oldX) / dt : 0;
    if (Math.abs(vx) > 1) this.facing = vx > 0 ? 1 : -1;
    if (moved) this.crouch = 0;
    this.landscape.x = -this.camera.update(dt, this.player.x, this.facing).x;
    this.updatePlayer(dt, moved, vx);
    this.drawRain(dt);
    this.positionMarkers();
  }

  private updateSolvedShelf(dt: number): void {
    const solved = this.puzzle.act2Solved;
    if (!solved) {
      this.solvedShelfAlpha = 0;
      this.solvedShelfSprite.alpha = 0;
      this.solvedShelfGlow.clear();
      return;
    }

    if (this.solvedShelfAlpha < 1) {
      this.solvedShelfAlpha = Math.min(1, this.solvedShelfAlpha + dt * 0.9);
      this.solvedShelfSprite.alpha = this.solvedShelfAlpha;
    } else {
      this.solvedShelfSprite.alpha = 1;
    }

    // 淡入与归位后极淡暖金微光呼吸
    const cx = this.solvedShelfSprite.x + this.solvedShelfSprite.width * 0.5;
    const cy = this.solvedShelfSprite.y + this.solvedShelfSprite.height * 0.5;
    const radius = Math.max(this.solvedShelfSprite.width, this.solvedShelfSprite.height) * 0.72;
    const pulse = 0.08 + 0.04 * Math.sin(this.elapsed * 1.9);
    const fadeInBoost = (1 - this.solvedShelfAlpha) * 0.18;
    const strength = (pulse + fadeInBoost) * this.solvedShelfAlpha;

    this.solvedShelfGlow.clear();
    this.solvedShelfGlow.circle(cx, cy, radius).fill({ color: 0xffd888, alpha: strength * 0.5 });
    this.solvedShelfGlow.circle(cx, cy, radius * 0.62).fill({ color: 0xffe9b0, alpha: strength });
  }

  private walk(dt: number): void {
    const direction = (...codes: string[]) => Number(codes.some(code => this.keys.has(code)));
    let x = direction('KeyD', 'ArrowRight') - direction('KeyA', 'ArrowLeft');
    let y = direction('KeyS', 'ArrowDown') - direction('KeyW', 'ArrowUp');
    if (this.target) {
      x = this.target.x - this.player.x;
      y = this.target.y - this.player.y;
      if (Math.hypot(x, y) <= Math.max(6, 310 * dt)) {
        this.player = clampVisualWalk(this.target.x, this.target.y);
        const item = this.arrival;
        this.target = null;
        this.arrival = null;
        if (item) this.callbacks.onInteract(item);
        return;
      }
    }
    const distance = Math.hypot(x, y);
    if (distance > 0) {
      this.player = clampVisualWalk(
        this.player.x + (x / distance) * 310 * dt,
        this.player.y + (y / distance) * 185 * dt,
      );
    }
  }

  private updatePlayer(dt: number, moved: boolean, vx: number): void {
    const x = this.player.x;
    const footY = this.player.y;
    const depthMul = computeDepthMultiplier(footY);
    const playerHeight = 151 * depthMul;

    const pose = this.crouch ? 'inspect' : this.lantern.state.isRaised ? 'raise_lantern' : moved ? 'walk' : 'idle';
    const texture = this.frames.get(pose === 'walk' ? WALK_FRAMES[Math.floor(this.elapsed * 8.5) % WALK_FRAMES.length] : pose);
    if (texture) {
      this.playerSprite.texture = texture;
      const s = playerHeight / texture.height;
      this.playerSprite.scale.set(s * this.facing, s);
    }
    this.playerSprite.position.set(x, footY);

    // 同步按 depthMul 适配围巾领口锚点与 MeshRope 宽度
    const neck = NECK[pose];
    const anchorX = x - neck.x * depthMul * this.facing;
    const anchorY = footY - neck.y * depthMul;
    this.scarf.update(dt, { x: anchorX, y: anchorY }, pose === 'inspect' ? 0 : vx, this.facing);
    if (this.scarfMesh) {
      const ropeScale = (14 * depthMul) / this.scarfTexHeight;
      this.scarfMesh.scale.set(ropeScale);
      const inverseScale = 1 / Math.max(ropeScale, 0.0001);
      this.scarf.nodes.forEach(({ position }, i) => {
        if (pose === 'inspect') {
          const restX = anchorX - this.facing * (4 + i * 4.5) * depthMul;
          const restY = anchorY + i * 9 * depthMul;
          this.ropePoints[i].set(
            (position.x * 0.2 + restX * 0.8) * inverseScale,
            (position.y * 0.2 + restY * 0.8) * inverseScale,
          );
        } else {
          this.ropePoints[i].set(position.x * inverseScale, position.y * inverseScale);
        }
      });
    }

    // 同步按 depthMul 适配风灯尺寸与悬浮高度
    const lamp = this.lantern.update(dt, { x: x - this.facing * 20 * depthMul, y: footY - 12 * depthMul }, this.facing);
    this.lampSprite.position.copyFrom(lamp.position);
    if (this.lampSprite.texture.height > 0) {
      const lampScale = (48 * depthMul) / this.lampSprite.texture.height;
      this.lampSprite.scale.set(lampScale);
    }

    this.boat.alpha = this.puzzle.act2Solved ? 1 : .38;
    this.boat.tint = this.puzzle.act2Solved ? 0xffffff : 0x87959c;
    this.light.clear();
    this.warmLight(lamp.position.x, lamp.position.y, lamp.glowRadius * .72 * (depthMul / 1.35), .095);
    if (this.puzzle.act2Solved) this.warmLight(3960, 810, 95 + 9 * Math.sin(this.elapsed * 2), .11);
    this.stepTimer -= dt;
    if (moved && this.stepTimer <= 0) {
      this.audio.playPuddleStep();
      this.stepTimer = .43;
    }
  }

  private warmLight(x: number, y: number, radius: number, strength: number): void {
    for (let i = 5; i >= 1; i--) {
      this.light.circle(x, y, radius * i / 5).fill({ color: 0xffc76c, alpha: strength * (6 - i) / 5 });
    }
  }

  private drawRain(dt: number): void {
    this.rainLevel += ((this.puzzle.act2Solved ? .24 : 1) - this.rainLevel) * (1 - Math.exp(-2 * dt));
    this.weather.clear();
    const { position: lamp, glowRadius } = this.lantern.state;
    const screenLampX = lamp.x + this.landscape.x;
    for (let i = 0; i < this.rain.length; i++) {
      const drop = this.rain[i];
      drop.y = (drop.y + dt * .55 * drop.depth) % 1;
      drop.x = (drop.x - dt * .15 * drop.depth + 1) % 1;
      const x = drop.x * this.viewportWidth;
      const y = drop.y * 1080;
      if (i > this.rain.length * this.rainLevel || Math.hypot(x - screenLampX, y - lamp.y) < glowRadius * .66) continue;
      this.weather.moveTo(x, y).lineTo(x - 8 * drop.depth, y + 25 * drop.depth);
    }
    this.weather.stroke({ color: 0xc8deea, alpha: .37, width: 1.3 });
    for (const ripple of this.ripples) {
      const x = ripple.x + this.landscape.x;
      const p = (this.elapsed * .73 + ripple.phase) % 1;
      if (x < 0 || x > this.viewportWidth || (p > .5 && this.puzzle.act2Solved)) continue;
      const wx = Math.max(160, Math.min(3940, ripple.x));
      const band = clampVisualWalk(wx, 920);
      const y = band.y + 8 * Math.sin(ripple.phase * 20);
      if (Math.hypot(x - screenLampX, y - lamp.y) < glowRadius) continue;
      this.weather.ellipse(x, y, 4 + p * 21, 1 + p * 4).stroke({ color: 0xb9d6e0, width: 1, alpha: .29 * (1 - p) * this.rainLevel });
    }
  }

  private wasCollected(id: string): boolean {
    const bookmark = act2.hiddenBookmarks.find(item => item.interactionId === id);
    return Boolean(bookmark && this.puzzle.serialize().bookmarks.some(collected => collected === bookmark.id));
  }

  private positionMarkers(): void {
    if (!this.active) return;
    const bookmarks = this.puzzle.serialize().bookmarks;
    for (const [id, marker] of this.markers) {
      const outside = this.location === 'outdoor';
      const outdoorSpot = outside ? VISUAL_OUTDOOR_MARKERS[id as keyof typeof OUTDOOR_SPOTS] : undefined;
      const indoorSpot = !outside ? INDOOR_SPOTS[id as keyof typeof INDOOR_SPOTS] : undefined;
      const bookmark = act2.hiddenBookmarks.find(item => item.interactionId === id);

      if ((!outdoorSpot && !indoorSpot) || (bookmark && bookmarks.some(collected => collected === bookmark.id))) {
        marker.hidden = true;
        continue;
      }

      const x = outdoorSpot ? outdoorSpot.x + this.landscape.x : this.room.x + indoorSpot!.x * this.room.width;
      const y = outdoorSpot ? outdoorSpot.y : this.room.y + indoorSpot!.y * this.room.height;
      marker.hidden = outside && (x < 24 || x > this.viewportWidth - 24);
      if (marker.hidden) continue;

      marker.style.left = `${x * this.viewportScale}px`;
      marker.style.top = `${y * this.viewportScale}px`;
      const isNear = outdoorSpot
        ? Math.hypot(outdoorSpot.walkX - this.player.x, outdoorSpot.walkY - this.player.y) <= 155
        : false;
      marker.classList.toggle('near', isNear);

      if (bookmark && !marker.style.getPropertyValue('--bookmark')) {
        marker.style.setProperty('--bookmark', `url("${assetUrl(`assets/items/act2/${bookmark.id}.png`)}")`);
      }
    }
  }
}
