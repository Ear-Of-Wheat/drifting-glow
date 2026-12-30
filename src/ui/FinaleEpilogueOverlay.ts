import act5Config from '../data/act5.json';
import { assetUrl } from '../scenes/assetPath';

/**
 * 终幕《微光归屿》全屏尾声独白演出：
 * - 以 act5_scene5_pavilion_lit.jpg 为底图，极慢微推（1.0 → 1.05）+ 暖调微暗遮罩 rgba(24, 20, 30, 0.48)
 * - 依次淡入/上浮 5 句独白（每句停留 3.2s，轻触任意处平滑切至下一句）
 * - 第 5 句淡出后浮现《微光归屿》 · 终 与 9 位首批同行旅人特别鸣谢（停留 2.5s）
 * - 随后淡入终幕结算明信片
 */
export class FinaleEpilogueOverlay {
  private readonly root: HTMLDivElement;
  private readonly bgEl: HTMLDivElement;
  private readonly lineEl: HTMLParagraphElement;
  private readonly finaleEndEl: HTMLDivElement;
  private readonly particlesEl: HTMLDivElement;

  private active = false;
  private step = 0; // 0..4 为 5 句独白，5 为落款鸣谢
  private timer: number | null = null;
  private onDone?: () => void;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'finale-epilogue hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', '终幕尾声独白');

    const bgSrc = assetUrl(act5Config.assets.pavilionLit);
    this.root.innerHTML = `
      <div class="finale-epilogue-bg" style="background-image:url('${bgSrc}')"></div>
      <div class="finale-epilogue-veil"></div>
      <div class="finale-epilogue-particles" aria-hidden="true"></div>
      <div class="finale-epilogue-stage">
        <p class="finale-epilogue-line"></p>
        <div class="finale-epilogue-ending hidden">
          <div class="finale-ending-ornament">✦</div>
          <h2>《微光归屿》 · 终</h2>
          <div class="finale-ending-rule"></div>
          <div class="finale-ending-credits-label">${act5Config.creditsLabel}</div>
          <div class="finale-ending-credits-names">${act5Config.creditsNames}</div>
        </div>
      </div>
      <div class="finale-epilogue-hint">轻触任意处继续 ✦</div>
    `;

    this.bgEl = this.root.querySelector('.finale-epilogue-bg') as HTMLDivElement;
    this.lineEl = this.root.querySelector('.finale-epilogue-line') as HTMLParagraphElement;
    this.finaleEndEl = this.root.querySelector('.finale-epilogue-ending') as HTMLDivElement;
    this.particlesEl = this.root.querySelector('.finale-epilogue-particles') as HTMLDivElement;

    // 上升的金色光尘与玫瑰金花瓣粒子
    for (let i = 0; i < 22; i++) {
      const dot = document.createElement('span');
      dot.className = i % 3 === 0 ? 'finale-petal' : 'finale-mote';
      dot.style.left = `${(i * 4.7 + (i % 5) * 3) % 100}%`;
      dot.style.animationDelay = `${(i * 0.45) % 7}s`;
      dot.style.animationDuration = `${7 + (i % 5) * 1.6}s`;
      this.particlesEl.append(dot);
    }

    this.root.addEventListener('click', () => {
      if (!this.active) return;
      this.advance();
    });

    host.append(this.root);
  }

  get visible(): boolean {
    return this.active;
  }

  play(onComplete: () => void): void {
    this.clearTimer();
    this.onDone = onComplete;
    this.active = true;
    this.step = 0;

    this.bgEl.classList.remove('pushing');
    void this.bgEl.offsetWidth;
    this.bgEl.classList.add('pushing');

    this.finaleEndEl.classList.add('hidden');
    this.finaleEndEl.classList.remove('visible');
    this.lineEl.classList.remove('visible');
    this.root.classList.remove('hidden', 'fade-out');
    this.showCurrentStep();
  }

  hide(): void {
    this.clearTimer();
    this.active = false;
    this.root.classList.add('hidden');
    this.root.classList.remove('fade-out');
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private showCurrentStep(): void {
    this.clearTimer();
    const lines = act5Config.epilogueLines;

    if (this.step < lines.length) {
      this.finaleEndEl.classList.add('hidden');
      this.lineEl.classList.remove('visible');
      this.lineEl.textContent = lines[this.step];
      window.requestAnimationFrame(() => {
        if (!this.active) return;
        this.lineEl.classList.add('visible');
      });
      // 淡入 + 停留约 3.2s 后自动进入下一句
      this.timer = window.setTimeout(() => this.advance(), 4100);
      return;
    }

    if (this.step === lines.length) {
      this.lineEl.classList.remove('visible');
      this.finaleEndEl.classList.remove('hidden');
      window.requestAnimationFrame(() => {
        if (!this.active) return;
        this.finaleEndEl.classList.add('visible');
      });
      // 落款与鸣谢停留约 2.5s 后平滑进入终幕结算明信片
      this.timer = window.setTimeout(() => this.finish(), 3400);
      return;
    }

    this.finish();
  }

  private advance(): void {
    this.clearTimer();
    if (this.step >= act5Config.epilogueLines.length) {
      this.finish();
      return;
    }
    this.lineEl.classList.remove('visible');
    this.step += 1;
    this.timer = window.setTimeout(() => {
      if (!this.active) return;
      this.showCurrentStep();
    }, 520);
  }

  private finish(): void {
    this.clearTimer();
    if (!this.active) return;
    this.root.classList.add('fade-out');
    const cb = this.onDone;
    this.onDone = undefined;
    window.setTimeout(() => {
      this.active = false;
      this.root.classList.add('hidden');
      this.root.classList.remove('fade-out');
      cb?.();
    }, 650);
  }
}
