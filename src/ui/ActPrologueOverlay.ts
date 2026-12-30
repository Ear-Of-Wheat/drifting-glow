export interface PrologueContent {
  readonly chapterLabel: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly footerHint: string;
}

const LINE_INTERVAL_MS = 1650;

/**
 * 幕前诗词扉页（ActPrologueOverlay）
 * 每行 1.2s 柔和淡入，行间隔 1.65s；轻触可立即显示下一句，全部显示后轻触翻页。
 */
export class ActPrologueOverlay {
  private readonly root: HTMLDivElement;
  private onCompleteCallback: (() => void) | null = null;
  private visible = false;
  private finishing = false;
  private lineEls: HTMLElement[] = [];
  private footerEl: HTMLElement | null = null;
  private revealedCount = 0;
  private nextTimer: number | null = null;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'prologue-overlay hidden';
    this.root.tabIndex = -1;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', '幕前序诗');
    host.appendChild(this.root);

    this.root.addEventListener('click', () => {
      if (!this.visible || this.finishing) return;
      if (this.revealedCount < this.lineEls.length) {
        this.revealNextLine();
        this.scheduleNextLine();
        return;
      }
      this.finishing = true;
      this.clearTimer();
      const cb = this.onCompleteCallback;
      this.onCompleteCallback = null;
      this.root.classList.add('leaving');
      window.setTimeout(() => {
        this.hide();
        cb?.();
      }, 320);
    });
    this.root.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.root.click();
      }
    });
  }

  show(content: PrologueContent, onComplete: () => void): void {
    this.clearTimer();
    this.onCompleteCallback = onComplete;
    this.visible = true;
    this.finishing = false;
    this.revealedCount = 0;

    const linesHtml = content.lines
      .map(line => `<p class="prologue-line">${line}</p>`)
      .join('');

    this.root.innerHTML = `
      <div class="prologue-book">
        <div class="prologue-chapter">${content.chapterLabel}</div>
        <div class="prologue-rule"><span>✦</span></div>
        <h1 class="prologue-title">${content.title}</h1>
        <div class="prologue-lines">${linesHtml}</div>
        <div class="prologue-rule"><span>✦</span></div>
        <div class="prologue-footer">${content.footerHint}</div>
      </div>
    `;

    this.lineEls = Array.from(this.root.querySelectorAll<HTMLElement>('.prologue-line'));
    this.footerEl = this.root.querySelector<HTMLElement>('.prologue-footer');
    this.root.classList.remove('hidden', 'leaving');
    this.root.focus({ preventScroll: true });

    // 首句 400ms 后轻柔浮现，随后每 1.65s 出现一句
    this.nextTimer = window.setTimeout(() => {
      this.revealNextLine();
      this.scheduleNextLine();
    }, 400);
  }

  hide(): void {
    this.clearTimer();
    this.visible = false;
    this.finishing = false;
    this.root.classList.add('hidden');
    this.root.classList.remove('leaving');
  }

  private revealNextLine(): void {
    if (this.revealedCount >= this.lineEls.length) return;
    this.lineEls[this.revealedCount].classList.add('revealed');
    this.revealedCount += 1;

    if (this.revealedCount >= this.lineEls.length) {
      this.clearTimer();
      this.footerEl?.classList.add('revealed');
    }
  }

  private scheduleNextLine(): void {
    this.clearTimer();
    if (this.revealedCount >= this.lineEls.length) return;
    this.nextTimer = window.setTimeout(() => {
      this.revealNextLine();
      this.scheduleNextLine();
    }, LINE_INTERVAL_MS);
  }

  private clearTimer(): void {
    if (this.nextTimer !== null) {
      window.clearTimeout(this.nextTimer);
      this.nextTimer = null;
    }
  }
}
