/**
 * 底部无框独立绘本诗句 / 字幕式叙事文案（DialogueToast）
 * 彻底移除米色对话框、边框与关闭叉号，仅用柔和氛围阴影保证亮色草地上的清晰度。
 */
export class DialogueToast {
  private readonly caption: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly bodyEl: HTMLParagraphElement;
  private hideTimer: number | null = null;
  private isOpen = false;
  private ignoreNextClick = false;

  constructor(host: HTMLElement) {
    this.caption = document.createElement('div');
    this.caption.className = 'dialogue-caption';
    this.caption.setAttribute('role', 'status');
    this.caption.setAttribute('aria-live', 'polite');
    this.caption.innerHTML = `
      <div class="dialogue-caption-title"></div>
      <p class="dialogue-caption-body"></p>
    `;

    this.titleEl = this.caption.querySelector('.dialogue-caption-title') as HTMLDivElement;
    this.bodyEl = this.caption.querySelector('.dialogue-caption-body') as HTMLParagraphElement;

    host.appendChild(this.caption);

    // 轻触任意处柔和淡出当前字幕（忽略触发显示的那一次点击）
    window.addEventListener('pointerdown', () => {
      if (!this.isOpen) return;
      if (this.ignoreNextClick) {
        this.ignoreNextClick = false;
        return;
      }
      this.hide();
    });
  }

  show(title: string, body: string, autoHideMs = 6800): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }

    this.titleEl.textContent = title ? `✦ ${title} ✦` : '';
    this.titleEl.style.display = title ? 'block' : 'none';
    this.bodyEl.textContent = body;

    this.isOpen = true;
    this.ignoreNextClick = true;
    window.setTimeout(() => {
      this.ignoreNextClick = false;
    }, 180);

    this.caption.classList.add('open');

    if (autoHideMs > 0) {
      this.hideTimer = window.setTimeout(() => this.hide(), autoHideMs);
    }
  }

  hide(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.isOpen = false;
    this.caption.classList.remove('open');
  }
}
