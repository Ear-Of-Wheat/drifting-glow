import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { LOGICAL_HEIGHT } from '../data/act1Data';
import { preloadTextures } from './assetPath';

interface FloatingMote {
  graphic: Graphics;
  baseX: number;
  baseY: number;
  speed: number;
  phase: number;
  ampX: number;
  ampY: number;
}

interface DandelionFluff {
  graphic: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  rotSpeed: number;
}

const TITLE_BG_PATH = 'assets/scenes/title_bg.jpg';

/**
 * 首页水彩实机背景场景（先显式预加载 title_bg.jpg 再创建 Sprite + 暖金光点 + 蒲公英绒毛）
 */
export class TitleScene {
  public readonly container = new Container();

  private readonly fallbackBg = new Graphics();
  private readonly bgLayer = new Container();
  private readonly atmosphereLayer = new Container();
  private readonly fluffLayer = new Container();

  private bgSprite: Sprite | null = null;
  private readonly motes: FloatingMote[] = [];
  private readonly fluffs: DandelionFluff[] = [];
  private logicalWidth = 1920;
  private time = 0;
  private loaded = false;

  constructor(initialLogicalWidth: number) {
    this.logicalWidth = initialLogicalWidth;
    this.container.addChild(this.fallbackBg, this.bgLayer, this.atmosphereLayer, this.fluffLayer);

    this.drawFallback();
    this.initMotes();
    this.initDandelionFluff();
    this.resize(initialLogicalWidth);
  }

  /** 进入场景前显式预加载所有贴图 */
  async preload(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;

    const textures = await preloadTextures([TITLE_BG_PATH]);
    const texture: Texture | undefined = textures.get(TITLE_BG_PATH);
    if (!texture) return;

    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    this.bgSprite = sprite;
    this.bgLayer.removeChildren();
    this.bgLayer.addChild(sprite);
    this.layoutBackground();
  }

  resize(logicalWidth: number): void {
    this.logicalWidth = Math.max(logicalWidth, 1080);
    this.drawFallback();
    this.layoutBackground();
  }

  update(dt: number): void {
    this.time += dt;

    for (const mote of this.motes) {
      mote.graphic.x = mote.baseX + Math.sin(this.time * mote.speed + mote.phase) * mote.ampX;
      mote.graphic.y = mote.baseY + Math.cos(this.time * mote.speed * 0.8 + mote.phase) * mote.ampY;
      mote.graphic.alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * 1.7 + mote.phase));
    }

    for (const fluff of this.fluffs) {
      fluff.x += fluff.vx * dt;
      fluff.y += (fluff.vy + Math.sin(this.time * 1.4 + fluff.phase) * 14) * dt;
      fluff.graphic.x = fluff.x;
      fluff.graphic.y = fluff.y;
      fluff.graphic.rotation += fluff.rotSpeed * dt;

      if (fluff.x > this.logicalWidth + 80 || fluff.y < -60) {
        fluff.x = this.logicalWidth * (0.34 + Math.random() * 0.25);
        fluff.y = 460 + Math.random() * 240;
      }
    }
  }

  private layoutBackground(): void {
    if (!this.bgSprite) return;
    const tex = this.bgSprite.texture;
    if (!tex.width || !tex.height) return;

    // 定高 1080px + 居中 cover 裁切，21:9 / 16:9 / 4:3 均零拉伸、零黑边
    const scale = Math.max(this.logicalWidth / tex.width, LOGICAL_HEIGHT / tex.height);
    this.bgSprite.scale.set(scale);
    this.bgSprite.x = this.logicalWidth / 2;
    this.bgSprite.y = LOGICAL_HEIGHT / 2;
  }

  private drawFallback(): void {
    this.fallbackBg.clear();
    this.fallbackBg.rect(0, 0, this.logicalWidth, LOGICAL_HEIGHT).fill(0xf6f1e7);
  }

  private initMotes(): void {
    for (let i = 0; i < 32; i++) {
      const g = new Graphics();
      const r = 2 + Math.random() * 4.2;
      g.circle(0, 0, r * 2.8).fill({ color: 0xffe49e, alpha: 0.2 });
      g.circle(0, 0, r).fill({ color: 0xfff8dc, alpha: 0.88 });
      const baseX = Math.random() * 2400;
      const baseY = 120 + Math.random() * 820;
      g.x = baseX;
      g.y = baseY;
      this.atmosphereLayer.addChild(g);
      this.motes.push({
        graphic: g,
        baseX,
        baseY,
        speed: 0.38 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        ampX: 16 + Math.random() * 26,
        ampY: 12 + Math.random() * 22,
      });
    }
  }

  private initDandelionFluff(): void {
    for (let i = 0; i < 14; i++) {
      const g = new Graphics();
      g.moveTo(0, 0).lineTo(0, 14).stroke({ width: 1.4, color: 0xfff9e6, alpha: 0.85 });
      g.moveTo(0, 0).lineTo(-7, -6).stroke({ width: 1.2, color: 0xfffdf5, alpha: 0.8 });
      g.moveTo(0, 0).lineTo(0, -8).stroke({ width: 1.2, color: 0xfffdf5, alpha: 0.85 });
      g.moveTo(0, 0).lineTo(7, -6).stroke({ width: 1.2, color: 0xfffdf5, alpha: 0.8 });
      g.circle(0, 15, 2.2).fill({ color: 0xffe9a8, alpha: 0.9 });
      g.circle(0, 0, 12).fill({ color: 0xfff2c2, alpha: 0.16 });

      const x = 680 + Math.random() * 1400;
      const y = 120 + Math.random() * 480;
      g.x = x;
      g.y = y;
      this.fluffLayer.addChild(g);

      this.fluffs.push({
        graphic: g,
        x,
        y,
        vx: 26 + Math.random() * 28,
        vy: -14 - Math.random() * 16,
        phase: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.5,
      });
    }
  }
}
