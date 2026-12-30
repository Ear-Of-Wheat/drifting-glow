import { Container, Graphics, Sprite, Text, Texture, type FederatedPointerEvent } from 'pixi.js';
import type { AudioManager } from '../audio/AudioManager';
import type { PuzzleEngine } from '../core/PuzzleEngine';
import type { SignpostId } from '../core/types';
import act1Config from '../data/act1.json';
import { formatAngleDirection } from '../data/act1Data';
import { preloadTextures } from './assetPath';

export interface Act1PuzzleCallbacks {
  onClose: () => void;
  onCompleted: () => void;
  onWhisper: (text: string) => void;
  onJournalUpdated: () => void;
}

interface SignpostWidget {
  id: SignpostId;
  root: Container;
  pivotContainer: Container;
  postSprite: Sprite;
  plaqueSprite: Sprite;
  halo: Graphics;
  angleText: Text;
  currentVisualRad: number;
  targetVisualRad: number;
}

const LOGICAL_HEIGHT = act1Config.logicalHeight;
const SIGNPOST_SYMBOLS: Record<SignpostId, { roman: string; symbol: string; targetText: string }> = {
  signpost_1: { roman: 'Ⅰ', symbol: act1Config.puzzle.stele.symbols[0] ?? '太阳', targetText: '北 · 0°' },
  signpost_2: { roman: 'Ⅱ', symbol: act1Config.puzzle.stele.symbols[1] ?? '飞鸟', targetText: '东 · 90°' },
  signpost_3: { roman: 'Ⅲ', symbol: act1Config.puzzle.stele.symbols[2] ?? '八角星', targetText: '南 · 180°' },
};

/**
 * 将引擎角度（0°=北/上, 90°=东/右, 180°=南/下, 270°=西/左）转换为木牌弧度。
 * signpost_plaque.png 原图箭头向右（东=90°），故减去 90°。
 */
function angleToPlaqueRad(deg: number): number {
  return ((deg - 90) * Math.PI) / 180;
}

function snapAngleToRightAngles(deg: number): number {
  const norm = ((deg % 360) + 360) % 360;
  return (Math.round(norm / 90) * 90) % 360;
}

/**
 * 石碑显影与三座路牌归位水彩特写机关
 */
export class Act1PuzzleOverlay {
  public readonly container = new Container();

  private readonly stageRoot = new Container();
  private readonly steleContainer = new Container();
  private readonly steleSprite = new Sprite(Texture.EMPTY);
  private readonly steleRuneGlow = new Container();
  private readonly bridgeCelebration = new Graphics();

  private readonly lanternGroup = new Container();
  private readonly lanternGlow = new Graphics();
  private readonly lanternSprite = new Sprite(Texture.EMPTY);
  private readonly statusText: Text;

  private readonly signposts: SignpostWidget[] = [];
  private draggingLantern = false;
  private draggingSignpost: { widget: SignpostWidget; startPointerAngle: number; startAngleDeg: number; moved: boolean } | null = null;

  private viewportScale = 1;
  private logicalWidth = 1920;
  private time = 0;
  private runeRevealAlpha = 0;
  private celebrationTimer = -1;

  private readonly steleCenter = { x: -345, y: 525 };
  private preloaded = false;

  constructor(
    private readonly puzzleEngine: PuzzleEngine,
    private readonly audio: AudioManager,
    private readonly callbacks: Act1PuzzleCallbacks,
    initialLogicalWidth: number,
  ) {
    this.logicalWidth = initialLogicalWidth;

    this.statusText = new Text({
      text: '',
      style: {
        fontFamily: '"Songti SC", "PingFang SC", serif',
        fontSize: 25,
        fill: 0xfff5dc,
        fontWeight: '500',
        letterSpacing: 1.5,
      },
    });
    this.statusText.anchor.set(0.5);

    this.container.addChild(this.stageRoot);
    this.buildScene();
    this.resize(initialLogicalWidth, 1);
    this.syncFromEngine();
  }

  /** 进入解谜特写前显式预加载石碑、路牌与风灯贴图 */
  async preload(): Promise<void> {
    if (this.preloaded) return;
    this.preloaded = true;
    await this.loadAssets();
  }

  resize(logicalWidth: number, scale: number): void {
    this.logicalWidth = Math.max(logicalWidth, 960);
    this.viewportScale = Math.max(scale, 0.1);
    this.stageRoot.x = this.logicalWidth / 2;
    this.stageRoot.y = 0;
  }

  syncFromEngine(): void {
    const state = this.puzzleEngine.state;
    this.runeRevealAlpha = state.steleRevealed ? 1 : 0;
    this.steleRuneGlow.alpha = this.runeRevealAlpha;
    this.steleSprite.tint = state.steleRevealed ? 0xffffff : 0x9aa4a4;

    for (const sp of this.signposts) {
      const deg = state.signposts[sp.id].angle;
      const rad = angleToPlaqueRad(deg);
      sp.targetVisualRad = rad;
      sp.currentVisualRad = rad;
      sp.plaqueSprite.rotation = rad;
      sp.angleText.text = formatAngleDirection(deg);
      sp.halo.alpha = this.puzzleEngine.isSignpostAligned(sp.id) ? 0.95 : 0;
    }

    this.refreshInstruction();
  }

  update(dt: number): void {
    this.time += dt;

    // 路牌木牌平滑插值旋转
    for (const sp of this.signposts) {
      if (this.draggingSignpost?.widget === sp) continue;
      let diff = sp.targetVisualRad - sp.currentVisualRad;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      sp.currentVisualRad += diff * Math.min(1, dt * 12);
      sp.plaqueSprite.rotation = sp.currentVisualRad;
    }

    // 风灯靠近石碑距离检测
    const dist = Math.hypot(
      this.lanternGroup.x - this.steleCenter.x,
      this.lanternGroup.y - this.steleCenter.y,
    );
    const proximity = Math.max(0, 1 - dist / 290);
    this.audio.setLanternHumIntensity(0.2 + proximity * 0.8);

    const pulse = 1 + 0.06 * Math.sin(this.time * 2.8);
    this.lanternGlow.scale.set(pulse);

    if (this.puzzleEngine.state.steleRevealed) {
      this.runeRevealAlpha = Math.min(1, this.runeRevealAlpha + dt * 2.2);
      this.steleRuneGlow.alpha = this.runeRevealAlpha * (0.82 + 0.18 * Math.sin(this.time * 2.4));
      this.steleSprite.tint = 0xffffff;
    } else if (proximity > 0.45 && this.puzzleEngine.state.windLogRead) {
      if (this.puzzleEngine.revealStele(true)) {
        this.audio.playLanternReveal();
        this.callbacks.onJournalUpdated();
        this.callbacks.onWhisper(act1Config.puzzle.stele.revealText);
        this.refreshInstruction();
      }
    } else if (proximity > 0.4 && !this.puzzleEngine.state.windLogRead && this.draggingLantern) {
      this.steleRuneGlow.alpha = 0.2;
    } else {
      this.steleRuneGlow.alpha = 0.02;
    }

    // 通关金色光丝汇向断桥演出
    if (this.celebrationTimer >= 0) {
      this.celebrationTimer += dt;
      this.drawCelebration(Math.min(1, this.celebrationTimer / 1.8));
      if (this.celebrationTimer >= 2.2) {
        this.celebrationTimer = -1;
        this.audio.setLanternHumIntensity(0.16);
        this.callbacks.onCompleted();
      }
    }
  }

  private async loadAssets(): Promise<void> {
    const paths = [
      act1Config.assets.stele,
      act1Config.assets.signpost.post,
      act1Config.assets.signpost.plaque,
      act1Config.assets.lantern,
    ];
    const textures = await preloadTextures(paths);

    const steleTex = textures.get(act1Config.assets.stele);
    if (steleTex) {
      this.steleSprite.texture = steleTex;
      const steleScale = 640 / Math.max(steleTex.height, 1);
      this.steleSprite.scale.set(steleScale);
    }

    const lanternTex = textures.get(act1Config.assets.lantern);
    if (lanternTex) {
      this.lanternSprite.texture = lanternTex;
      const lanternScale = 112 / Math.max(lanternTex.height, 1);
      this.lanternSprite.scale.set(lanternScale);
    }

    const postTex = textures.get(act1Config.assets.signpost.post);
    const plaqueTex = textures.get(act1Config.assets.signpost.plaque);
    if (postTex && plaqueTex) {
      const postScale = 390 / Math.max(postTex.height, 1);
      const plaqueScale = 195 / Math.max(plaqueTex.width, 1);
      const nailOffsetY = -postTex.height * postScale * (0.5 - 0.21);

      for (const sp of this.signposts) {
        sp.postSprite.texture = postTex;
        sp.postSprite.scale.set(postScale);

        sp.plaqueSprite.texture = plaqueTex;
        sp.plaqueSprite.anchor.set(0.44, 0.2);
        sp.plaqueSprite.scale.set(plaqueScale);
        sp.pivotContainer.y = nailOffsetY;
      }
    }
  }

  private buildScene(): void {
    // 21:9 暮色水彩薄雾背景
    const backdrop = new Graphics();
    backdrop.rect(-1450, 0, 2900, LOGICAL_HEIGHT).fill({ color: 0x26312d, alpha: 0.92 });
    backdrop.circle(-345, 520, 420).fill({ color: 0x4c5d54, alpha: 0.32 });
    backdrop.circle(260, 520, 440).fill({ color: 0x5c5746, alpha: 0.26 });
    this.stageRoot.addChild(backdrop);

    this.statusText.x = 0;
    this.statusText.y = 104;
    this.stageRoot.addChild(this.statusText);

    // 1. 左侧真实石碑特写
    this.steleContainer.x = this.steleCenter.x;
    this.steleContainer.y = this.steleCenter.y;
    this.steleSprite.anchor.set(0.5);
    this.steleContainer.addChild(this.steleSprite, this.steleRuneGlow);

    // 太阳 / 飞鸟 / 八角星三层暖金显影光晕与风向提示标
    const runeMarks = [
      { y: -158, text: 'Ⅰ 太阳 · 北 0°' },
      { y: -22, text: 'Ⅱ 飞鸟 · 东 90°' },
      { y: 112, text: 'Ⅲ 八角星 · 南 180°' },
    ];
    for (const mark of runeMarks) {
      const glow = new Graphics();
      glow.circle(0, mark.y, 68).fill({ color: 0xffdf82, alpha: 0.28 });
      glow.circle(0, mark.y, 36).fill({ color: 0xfff6d2, alpha: 0.34 });

      const tagBg = new Graphics();
      tagBg.roundRect(102, mark.y - 18, 178, 36, 18).fill({ color: 0x352c22, alpha: 0.8 });
      tagBg.roundRect(102, mark.y - 18, 178, 36, 18).stroke({ width: 1.5, color: 0xe6be6a });

      const tagText = new Text({
        text: mark.text,
        style: { fontFamily: '"Songti SC", "PingFang SC", serif', fontSize: 19, fill: 0xfff2c6 },
      });
      tagText.anchor.set(0.5);
      tagText.x = 191;
      tagText.y = mark.y;

      this.steleRuneGlow.addChild(glow, tagBg, tagText);
    }
    this.stageRoot.addChild(this.steleContainer);

    // 2. 右侧三座真实木柱 + 铁钉孔轴心木牌
    const ids: SignpostId[] = ['signpost_1', 'signpost_2', 'signpost_3'];
    ids.forEach((id, idx) => {
      const root = new Container();
      root.x = 135 + idx * 235;
      root.y = 575;

      const postSprite = new Sprite(Texture.EMPTY);
      postSprite.anchor.set(0.5);

      const pivotContainer = new Container();
      pivotContainer.y = -110;
      pivotContainer.eventMode = 'static';
      pivotContainer.cursor = 'pointer';

      const halo = new Graphics();
      halo.circle(0, 0, 102).fill({ color: 0xffe28f, alpha: 0.25 });
      halo.circle(0, 0, 74).stroke({ width: 3, color: 0xffe9a6, alpha: 0.92 });
      halo.alpha = 0;

      const plaqueSprite = new Sprite(Texture.EMPTY);
      plaqueSprite.anchor.set(0.44, 0.2);

      // 扩大铁钉轴心点击/拖拽热区
      const hitCircle = new Graphics();
      hitCircle.circle(0, 0, 96).fill({ color: 0x000000, alpha: 0.001 });

      pivotContainer.addChild(halo, plaqueSprite, hitCircle);

      const meta = SIGNPOST_SYMBOLS[id];
      const title = new Text({
        text: `${meta.roman} · ${meta.symbol}`,
        style: { fontFamily: '"Songti SC", serif', fontSize: 23, fill: 0xf9efd8, fontWeight: '600' },
      });
      title.anchor.set(0.5);
      title.y = -245;

      const angleText = new Text({
        text: '',
        style: { fontFamily: '"PingFang SC", sans-serif', fontSize: 20, fill: 0xffe8b0 },
      });
      angleText.anchor.set(0.5);
      angleText.y = 225;

      root.addChild(postSprite, pivotContainer, title, angleText);
      this.stageRoot.addChild(root);

      const widget: SignpostWidget = {
        id,
        root,
        pivotContainer,
        postSprite,
        plaqueSprite,
        halo,
        angleText,
        currentVisualRad: 0,
        targetVisualRad: 0,
      };
      this.signposts.push(widget);

      pivotContainer.on('pointerdown', (e: FederatedPointerEvent) => {
        e.stopPropagation();
        this.startSignpostInteract(widget, e);
      });
    });

    // 3. 金色光丝汇向断桥动画层
    this.stageRoot.addChild(this.bridgeCelebration);

    // 4. 可拖拽真实麦苞风灯
    this.lanternGroup.x = -590;
    this.lanternGroup.y = 755;
    this.lanternGroup.eventMode = 'static';
    this.lanternGroup.cursor = 'grab';

    this.lanternGlow.circle(0, 0, 165).fill({ color: 0xffc864, alpha: 0.16 });
    this.lanternGlow.circle(0, 0, 96).fill({ color: 0xffdf88, alpha: 0.28 });
    this.lanternGlow.circle(0, 0, 48).fill({ color: 0xfff5d4, alpha: 0.44 });

    this.lanternSprite.anchor.set(0.5);

    const dragHint = new Text({
      text: '拖动风灯照亮石碑',
      style: { fontFamily: '"Songti SC", "PingFang SC", serif', fontSize: 19, fill: 0xffe8b2 },
    });
    dragHint.anchor.set(0.5);
    dragHint.y = 78;

    this.lanternGroup.addChild(this.lanternGlow, this.lanternSprite, dragHint);
    this.stageRoot.addChild(this.lanternGroup);

    this.bindPointerInteractions();

    // 5. 底部返回按钮
    const closeBtn = new Container();
    closeBtn.x = 0;
    closeBtn.y = 960;
    closeBtn.eventMode = 'static';
    closeBtn.cursor = 'pointer';

    const closeBg = new Graphics();
    closeBg.roundRect(-125, -27, 250, 54, 27).fill({ color: 0xf8f1e4, alpha: 0.94 });
    closeBg.roundRect(-125, -27, 250, 54, 27).stroke({ width: 2.5, color: 0xc9a563 });
    const closeText = new Text({
      text: '返回青草旧驿',
      style: { fontFamily: '"Songti SC", "PingFang SC", serif', fontSize: 22, fill: 0x3b352d, fontWeight: '600' },
    });
    closeText.anchor.set(0.5);
    closeBtn.addChild(closeBg, closeText);
    closeBtn.on('pointertap', () => {
      if (this.celebrationTimer >= 0) return;
      this.audio.setLanternHumIntensity(0.16);
      this.callbacks.onClose();
    });
    this.stageRoot.addChild(closeBtn);
  }

  private startSignpostInteract(widget: SignpostWidget, event: FederatedPointerEvent): void {
    this.audio.unlock();
    if (this.celebrationTimer >= 0) return;

    const state = this.puzzleEngine.state;
    if (!state.windLogRead) {
      this.callbacks.onWhisper('路牌在风里微微发锈，先去邮亭翻翻桌上的《旧驿风向日志》再来看看吧。');
      return;
    }
    if (!state.steleRevealed) {
      this.callbacks.onWhisper('先把左下角的麦苞风灯拖近石碑，照亮太阳、飞鸟与八角星纹路吧。');
      return;
    }
    if (state.act1_completed) return;

    const localX = event.global.x / this.viewportScale - this.logicalWidth / 2;
    const localY = event.global.y / this.viewportScale;
    const pivotX = widget.root.x;
    const pivotY = widget.root.y + widget.pivotContainer.y;
    const pointerAngle = Math.atan2(localY - pivotY, localX - pivotX);

    this.draggingSignpost = {
      widget,
      startPointerAngle: pointerAngle,
      startAngleDeg: state.signposts[widget.id].angle,
      moved: false,
    };
  }

  private bindPointerInteractions(): void {
    this.lanternGroup.on('pointerdown', (e: FederatedPointerEvent) => {
      e.stopPropagation();
      this.audio.unlock();
      this.draggingLantern = true;
      this.lanternGroup.cursor = 'grabbing';

      if (!this.puzzleEngine.state.windLogRead) {
        this.callbacks.onWhisper('石碑上的刻痕晦暗难辨，也许该先去邮亭读一读桌上的《旧驿风向日志》。');
      }
    });

    this.stageRoot.eventMode = 'static';
    this.stageRoot.on('globalpointermove', (e: FederatedPointerEvent) => {
      const localX = e.global.x / this.viewportScale - this.logicalWidth / 2;
      const localY = e.global.y / this.viewportScale;

      if (this.draggingLantern) {
        this.lanternGroup.x = Math.max(-700, Math.min(700, localX));
        this.lanternGroup.y = Math.max(140, Math.min(915, localY));
        return;
      }

      if (this.draggingSignpost) {
        const { widget, startPointerAngle, startAngleDeg } = this.draggingSignpost;
        const pivotX = widget.root.x;
        const pivotY = widget.root.y + widget.pivotContainer.y;
        const curPointerAngle = Math.atan2(localY - pivotY, localX - pivotX);
        const deltaDeg = ((curPointerAngle - startPointerAngle) * 180) / Math.PI;
        if (Math.abs(deltaDeg) > 10) {
          this.draggingSignpost.moved = true;
        }
        const liveDeg = ((startAngleDeg + deltaDeg) % 360 + 360) % 360;
        widget.currentVisualRad = angleToPlaqueRad(liveDeg);
        widget.plaqueSprite.rotation = widget.currentVisualRad;
        widget.angleText.text = formatAngleDirection(snapAngleToRightAngles(liveDeg));
      }
    });

    const handlePointerUp = () => {
      if (this.draggingLantern) {
        this.draggingLantern = false;
        this.lanternGroup.cursor = 'grab';
      }

      if (this.draggingSignpost) {
        const { widget, startAngleDeg, moved } = this.draggingSignpost;
        this.draggingSignpost = null;

        const nextAngle = moved
          ? snapAngleToRightAngles(((widget.currentVisualRad * 180) / Math.PI + 90 + 360) % 360)
          : (startAngleDeg + 90) % 360;

        this.commitSignpostAngle(widget, nextAngle);
      }
    };

    this.stageRoot.on('pointerup', handlePointerUp);
    this.stageRoot.on('pointerupoutside', handlePointerUp);
  }

  private commitSignpostAngle(widget: SignpostWidget, nextAngle: number): void {
    const updated = this.puzzleEngine.setSignpostAngle(widget.id, nextAngle);
    if (!updated) return;

    const aligned = this.puzzleEngine.isSignpostAligned(widget.id);
    this.audio.playSignpostTurn(aligned);

    widget.targetVisualRad = angleToPlaqueRad(nextAngle);
    widget.angleText.text = formatAngleDirection(nextAngle);
    widget.halo.alpha = aligned ? 0.95 : 0;

    if (this.puzzleEngine.state.act1_completed) {
      this.audio.playBridgeResonance();
      this.callbacks.onJournalUpdated();
      this.statusText.text = `✦ ${act1Config.puzzle.completionText} ✦`;
      this.celebrationTimer = 0;
    } else {
      this.refreshInstruction();
    }
  }

  private drawCelebration(progress: number): void {
    const g = this.bridgeCelebration;
    g.clear();

    // 温柔的水彩演出：三缕极细暖金光丝从路牌柔缓汇向石碑，取消刺眼白光
    const targetX = this.steleCenter.x;
    const targetY = this.steleCenter.y - 30;
    const fade = Math.sin(progress * Math.PI);

    this.signposts.forEach((sp, idx) => {
      const sx = sp.root.x;
      const sy = sp.root.y + sp.pivotContainer.y;
      const cx = (sx + targetX) * 0.5;
      const cy = Math.min(sy, targetY) - 90 - idx * 24;
      const curX = sx + (targetX - sx) * progress;
      const curY = sy + (targetY - sy) * progress;

      g.moveTo(sx, sy)
        .quadraticCurveTo(cx, cy, curX, curY)
        .stroke({ width: 5, color: 0xe6be68, alpha: 0.22 * fade, cap: 'round' });
      g.moveTo(sx, sy)
        .quadraticCurveTo(cx, cy, curX, curY)
        .stroke({ width: 1.8, color: 0xfae3a2, alpha: 0.78 * fade, cap: 'round' });
    });
  }

  private refreshInstruction(): void {
    const state = this.puzzleEngine.state;
    if (!state.windLogRead) {
      this.statusText.text = '✦ 石碑上的刻痕尚未看清（先去邮亭翻翻《旧驿风向日志》吧） ✦';
    } else if (!state.steleRevealed) {
      this.statusText.text = '✦ 按住左下角的麦苞风灯，贴近石碑照亮太阳、飞鸟与八角星 ✦';
    } else if (!state.act1_completed) {
      this.statusText.text = '✦ 星纹已现，点击或拖动旋转右侧三座路牌指向对应风向 ✦';
    } else {
      this.statusText.text = '✦ 微光云桥已经浮现，返回青草旧驿即可踏上云桥 ✦';
    }
  }
}
