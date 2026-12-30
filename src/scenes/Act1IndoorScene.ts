import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '../audio/AudioManager';
import type { JournalStore } from '../core/JournalStore';
import type { PuzzleEngine } from '../core/PuzzleEngine';
import act1Config from '../data/act1.json';
import { preloadTextures } from './assetPath';

export interface Act1IndoorCallbacks {
  onExitIndoor: () => void;
  onShowDialogue: (title: string, body: string) => void;
  onOpenKeepsake: (keepsakeId: string) => void;
  onJournalUpdated: () => void;
}

const LOGICAL_HEIGHT = act1Config.logicalHeight;

function getInteraction(id: string) {
  return act1Config.interactions.find(item => item.id === id);
}

/**
 * 青草邮亭室内单屏探索场景（加载 ./assets/scenes/act1/act1_indoor_post.jpg）
 */
export class Act1IndoorScene {
  public readonly container = new Container();

  private readonly roomRoot = new Container();
  private readonly bgLayer = new Container();
  private readonly hotspotLayer = new Container();
  private readonly pulseRings: { g: Graphics; phase: number; active: () => boolean }[] = [];
  private bgSprite: Sprite | null = null;
  private logicalWidth = 1920;
  private time = 0;
  private preloaded = false;

  constructor(
    private readonly puzzleEngine: PuzzleEngine,
    private readonly journalStore: JournalStore,
    private readonly audio: AudioManager,
    private readonly callbacks: Act1IndoorCallbacks,
    initialLogicalWidth: number,
  ) {
    this.logicalWidth = initialLogicalWidth;
    this.roomRoot.addChild(this.bgLayer, this.hotspotLayer);
    this.container.addChild(this.roomRoot);

    this.buildHotspots();
    this.resize(initialLogicalWidth);
  }

  /** 进入室内前显式预加载邮亭底图 */
  async preload(): Promise<void> {
    if (this.preloaded) return;
    this.preloaded = true;

    const textures = await preloadTextures([act1Config.assets.indoorBackground]);
    const tex = textures.get(act1Config.assets.indoorBackground);
    this.bgLayer.removeChildren();
    if (tex) {
      const sprite = new Sprite(tex);
      sprite.anchor.set(0.5, 0.5);
      this.bgSprite = sprite;
      this.bgLayer.addChild(sprite);
      this.layoutBackground();
    } else {
      const fallback = new Graphics();
      fallback.rect(-1400, 0, 2800, LOGICAL_HEIGHT).fill(0xebe0cc);
      this.bgLayer.addChild(fallback);
    }
  }

  resize(logicalWidth: number): void {
    this.logicalWidth = Math.max(logicalWidth, 960);
    this.roomRoot.x = this.logicalWidth / 2;
    this.roomRoot.y = 0;
    this.layoutBackground();
  }

  update(dt: number): void {
    this.time += dt;
    for (const ring of this.pulseRings) {
      const strong = ring.active();
      const wave = 0.5 + 0.5 * Math.sin(this.time * 2.8 + ring.phase);
      ring.g.alpha = strong ? 0.35 + 0.45 * wave : 0.14 + 0.16 * wave;
      ring.g.scale.set(0.95 + 0.12 * wave);
    }
  }

  private layoutBackground(): void {
    if (!this.bgSprite) return;
    const tex = this.bgSprite.texture;
    if (!tex.width || !tex.height) return;
    // 定高 1080px + 21:9 居中出血，宽屏与 4:3 均零黑边
    const scale = Math.max(LOGICAL_HEIGHT / tex.height, this.logicalWidth / tex.width);
    this.bgSprite.scale.set(scale);
    this.bgSprite.x = 0;
    this.bgSprite.y = LOGICAL_HEIGHT / 2;
  }

  private buildHotspots(): void {
    // 1. 桌上木算盘 (abacus)
    const abacusInfo = getInteraction('abacus');
    this.addHotspot({
      x: -205,
      y: 700,
      radius: 68,
      label: abacusInfo?.label ?? '拨一拨木算盘',
      tagOffsetY: -86,
      phase: 0.4,
      isImportant: () => false,
      onClick: () => {
        this.audio.unlock();
        this.audio.playAbacusClick();
        const text = abacusInfo?.dialogue.join('\n') ?? '算珠一颗颗碰到横梁上，嗒，嗒嗒。';
        this.callbacks.onShowDialogue('旧木算盘', text);
      },
    });

    // 2. 桌上摊开的《旧驿风向日志》(wind_log)
    const windLogInfo = getInteraction('wind_log');
    this.addHotspot({
      x: 72,
      y: 745,
      radius: 92,
      label: windLogInfo?.label ?? '查看《旧驿风向日志》',
      tagOffsetY: -98,
      phase: 1.2,
      isImportant: () => !this.puzzleEngine.state.windLogRead,
      onClick: () => {
        this.audio.unlock();
        this.audio.playPageFlip();
        this.puzzleEngine.readWindLog();
        this.journalStore.unlockEntry('sketch_postbox');
        this.journalStore.unlockEntry('memory_wind_log');
        this.callbacks.onJournalUpdated();
        this.callbacks.onOpenKeepsake('keepsake_02');
      },
    });

    // 3. 墙上软木板《云海早班车票》(wall_ticket)
    const ticketInfo = getInteraction('wall_ticket');
    this.addHotspot({
      x: 415,
      y: 445,
      radius: 82,
      label: ticketInfo?.label ?? '查看墙上的《云海早班车票》',
      tagOffsetY: 96,
      phase: 2.1,
      isImportant: () => !(this.journalStore.getEntry('memory_ticket')?.unlocked ?? false),
      onClick: () => {
        this.audio.unlock();
        this.audio.playPageFlip();
        this.journalStore.unlockEntry('memory_ticket');
        this.callbacks.onJournalUpdated();
        this.callbacks.onOpenKeepsake('keepsake_03');
      },
    });

    // 4. 返回室外按钮（底部左侧柔和按钮，保证 4:3 安全区内可见）
    const exitBtn = new Container();
    exitBtn.x = -440;
    exitBtn.y = 950;
    exitBtn.eventMode = 'static';
    exitBtn.cursor = 'pointer';

    const labelText = new Text({
      text: '← 推门回到青草旧驿',
      style: {
        fontFamily: '"Songti SC", "PingFang SC", serif',
        fontSize: 23,
        fill: 0x3b352d,
        fontWeight: '600',
      },
    });
    labelText.anchor.set(0.5);
    const w = labelText.width + 44;
    const h = 54;
    const bg = new Graphics();
    bg.roundRect(-w / 2, -h / 2, w, h, 27).fill({ color: 0xfbf5e8, alpha: 0.94 });
    bg.roundRect(-w / 2, -h / 2, w, h, 27).stroke({ width: 2.5, color: 0xc8a35f });

    exitBtn.addChild(bg, labelText);
    exitBtn.on('pointertap', () => {
      this.audio.unlock();
      this.audio.playWindChime();
      this.callbacks.onExitIndoor();
    });
    this.hotspotLayer.addChild(exitBtn);
  }

  private addHotspot(opts: {
    x: number;
    y: number;
    radius: number;
    label: string;
    tagOffsetY: number;
    phase: number;
    isImportant: () => boolean;
    onClick: () => void;
  }): void {
    const spot = new Container();
    spot.x = opts.x;
    spot.y = opts.y;
    spot.eventMode = 'static';
    spot.cursor = 'pointer';

    const hit = new Graphics();
    hit.circle(0, 0, opts.radius).fill({ color: 0x000000, alpha: 0.001 });

    const ring = new Graphics();
    ring.circle(0, 0, opts.radius * 0.72).fill({ color: 0xffe49c, alpha: 0.24 });
    ring.circle(0, 0, opts.radius * 0.44).stroke({ width: 2.5, color: 0xfff3c8, alpha: 0.85 });
    ring.circle(0, 0, 7).fill({ color: 0xfff9e2, alpha: 0.95 });

    const tag = this.createTag(`✦ ${opts.label}`, 0, opts.tagOffsetY);
    spot.addChild(hit, ring, tag);
    spot.on('pointertap', opts.onClick);

    this.hotspotLayer.addChild(spot);
    this.pulseRings.push({ g: ring, phase: opts.phase, active: opts.isImportant });
  }

  private createTag(label: string, x: number, y: number): Container {
    const tag = new Container();
    tag.x = x;
    tag.y = y;
    const text = new Text({
      text: label,
      style: {
        fontFamily: '"Songti SC", "Noto Serif SC", "PingFang SC", serif',
        fontSize: 22,
        fill: 0xfffcf2,
        fontWeight: '500',
        letterSpacing: 1.2,
        dropShadow: {
          color: 0x241b12,
          blur: 8,
          distance: 2,
          alpha: 0.85,
        },
      },
    });
    text.anchor.set(0.5);
    tag.addChild(text);
    return tag;
  }
}
