import type { AudioManager } from '../audio/AudioManager';
import {
  BOARD_TARGET,
  type Act3LeverColor,
  type Act3PuzzleEngine,
} from '../puzzles/Act3PuzzleEngine';

export type Act3PuzzleModalKind = 'departure_board' | 'brass_clock' | 'track_levers';

export interface Act3PuzzlePanelCallbacks {
  onBoardSolved: () => void;
  onClockSolved: () => void;
  onLeversSolved: () => void;
  onWhisper: (title: string, body: string) => void;
}

const LEVER_LABELS: Record<Act3LeverColor, { name: string; colorClass: string }> = {
  blue: { name: '蓝星道岔', colorClass: 'blue' },
  gold: { name: '金星道岔', colorClass: 'gold' },
  green: { name: '绿星道岔', colorClass: 'green' },
};

/**
 * 第三幕《暮云车站》三段式机械解谜特写弹窗：
 * 1. 机械翻牌时刻表（18:45 · 晚霞线）
 * 2. 双面黄铜老挂钟（+1小时 / +15分钟 -> 18:45）
 * 3. 信号塔三色黄铜道岔拉杆（蓝 -> 金 -> 绿）
 */
export class Act3PuzzlePanel {
  private readonly dialog: HTMLDialogElement;
  private readonly contentEl: HTMLDivElement;
  private activeKind: Act3PuzzleModalKind | null = null;

  constructor(
    host: HTMLElement,
    private readonly puzzle: Act3PuzzleEngine,
    private readonly audio: AudioManager,
    private readonly callbacks: Act3PuzzlePanelCallbacks,
  ) {
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'act3-puzzle';
    this.dialog.innerHTML = `
      <button type="button" class="act3-puzzle-close" aria-label="关闭">×</button>
      <div class="act3-puzzle-content"></div>
    `;
    this.contentEl = this.dialog.querySelector('.act3-puzzle-content') as HTMLDivElement;

    this.dialog.querySelector('.act3-puzzle-close')?.addEventListener('click', () => this.close());
    this.dialog.addEventListener('click', event => {
      if (event.target === this.dialog) this.close();
    });
    this.dialog.addEventListener('close', () => {
      this.activeKind = null;
    });

    host.append(this.dialog);
  }

  get visible(): boolean {
    return this.dialog.open;
  }

  open(kind: Act3PuzzleModalKind): void {
    this.activeKind = kind;
    this.render();
    if (!this.dialog.open) {
      this.dialog.showModal();
    }
  }

  close(): void {
    if (this.dialog.open) {
      this.dialog.close();
    }
    this.activeKind = null;
  }

  private render(): void {
    if (this.activeKind === 'departure_board') {
      this.renderBoard();
    } else if (this.activeKind === 'brass_clock') {
      this.renderClock();
    } else if (this.activeKind === 'track_levers') {
      this.renderLevers();
    }
  }

  private renderBoard(): void {
    const values = this.puzzle.currentBoardValues;
    const solved = this.puzzle.isBoardSolved;
    this.contentEl.innerHTML = `
      <h2>✦ 机械翻牌时刻表</h2>
      <p class="act3-puzzle-sub">${solved ? '晚班车时刻已锁定：18:45 · 晚霞线' : '轻触牌面翻动数字与线路，拼出晚班云轨的发车时刻'}</p>
      <div class="act3-flap-row">
        ${[0, 1].map(i => this.flapButtonHtml(i, values[i], this.puzzle.isBoardSlotAligned(i), solved)).join('')}
        <span class="act3-flap-colon">:</span>
        ${[2, 3].map(i => this.flapButtonHtml(i, values[i], this.puzzle.isBoardSlotAligned(i), solved)).join('')}
        ${this.flapButtonHtml(4, values[4], this.puzzle.isBoardSlotAligned(4), solved, true)}
      </div>
      <div class="act3-puzzle-hint">${solved ? '清脆的翻牌声落定，月台老挂钟似乎也该校准了。' : `提示：共 ${BOARD_TARGET.length} 格，翻对的牌面会泛起极轻的暖金边。`}</div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-flap]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.flap);
        this.audio.playSplitFlap();
        const res = this.puzzle.cycleBoardSlot(idx);
        this.renderBoard();
        if (res.solvedNow) {
          this.audio.playBroadcastChime();
          this.callbacks.onBoardSolved();
        }
      });
    });
  }

  private flapButtonHtml(index: number, val: string, aligned: boolean, solved: boolean, wide = false): string {
    return `<button type="button" class="act3-flap-card${wide ? ' wide' : ''}${aligned ? ' aligned' : ''}" data-flap="${index}" ${solved ? 'disabled' : ''}><span>${val}</span></button>`;
  }

  private renderClock(): void {
    const { hour, minute } = this.puzzle.currentClock;
    const solved = this.puzzle.isClockSolved;
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    const minuteAngle = (minute / 60) * 360;
    const hourAngle = ((hour % 12) + minute / 60) * 30;

    this.contentEl.innerHTML = `
      <h2>✦ 双面黄铜老挂钟</h2>
      <p class="act3-puzzle-sub">${solved ? '指针已温柔停在 18:45，远处的信号塔灯亮了' : '拨动时针与分针，将老挂钟校准至晚班车时刻'}</p>
      <div class="act3-clock-wrap">
        <svg class="act3-clock-svg" viewBox="0 0 220 220" aria-label="黄铜挂钟表盘">
          <circle cx="110" cy="110" r="102" fill="#fbf4e2" stroke="#b58943" stroke-width="6" />
          <circle cx="110" cy="110" r="92" fill="none" stroke="#cfb074" stroke-width="1.5" />
          ${['XII', 'III', 'VI', 'IX'].map((num, idx) => {
            const ang = (idx * 90 - 90) * (Math.PI / 180);
            const tx = 110 + Math.cos(ang) * 73;
            const ty = 110 + Math.sin(ang) * 73 + 5;
            return `<text x="${tx}" y="${ty}" text-anchor="middle" fill="#6b512c" font-size="15" font-family="Georgia, serif" font-weight="600">${num}</text>`;
          }).join('')}
          <line x1="110" y1="110" x2="110" y2="58" stroke="#473620" stroke-width="5.5" stroke-linecap="round" transform="rotate(${hourAngle} 110 110)" />
          <line x1="110" y1="110" x2="110" y2="38" stroke="#78582c" stroke-width="3.4" stroke-linecap="round" transform="rotate(${minuteAngle} 110 110)" />
          <circle cx="110" cy="110" r="6.5" fill="#b8883b" />
        </svg>
        <div class="act3-clock-readout">${hh}:${mm}</div>
      </div>
      <div class="act3-clock-controls">
        <button type="button" class="glow-btn" data-clock="hour" ${solved ? 'disabled' : ''}>拨动时针 (+1小时)</button>
        <button type="button" class="glow-btn" data-clock="minute" ${solved ? 'disabled' : ''}>拨动分针 (+15分钟)</button>
      </div>
    `;

    this.contentEl.querySelector('[data-clock="hour"]')?.addEventListener('click', () => {
      this.audio.playSplitFlap();
      const res = this.puzzle.advanceClockHour();
      this.renderClock();
      if (res.solvedNow) {
        this.audio.playClockChime();
        this.callbacks.onClockSolved();
      }
    });

    this.contentEl.querySelector('[data-clock="minute"]')?.addEventListener('click', () => {
      this.audio.playSplitFlap();
      const res = this.puzzle.advanceClockMinute();
      this.renderClock();
      if (res.solvedNow) {
        this.audio.playClockChime();
        this.callbacks.onClockSolved();
      }
    });
  }

  private renderLevers(): void {
    const pulled = this.puzzle.currentPulledLevers;
    const solved = this.puzzle.isLeversSolved;
    const order: Act3LeverColor[] = ['blue', 'gold', 'green'];

    this.contentEl.innerHTML = `
      <h2>✦ 信号塔道岔拉杆</h2>
      <p class="act3-puzzle-sub">${solved ? '三根道岔全部落位，晚班云轨正在驶入月台！' : '照着云轨线路图的星标顺序，依次拉下三根黄铜拉杆'}</p>
      <div class="act3-levers-row">
        ${order.map(color => {
          const isDown = pulled.includes(color);
          const meta = LEVER_LABELS[color];
          return `
            <button type="button" class="act3-lever-btn ${meta.colorClass}${isDown ? ' pulled' : ''}" data-lever="${color}" ${solved || isDown ? 'disabled' : ''}>
              <span class="act3-lever-lamp"></span>
              <span class="act3-lever-track"><span class="act3-lever-knob"></span></span>
              <span class="act3-lever-name">${meta.name}</span>
            </button>
          `;
        }).join('')}
      </div>
      <div class="act3-puzzle-hint">${solved ? '绿金信号灯已点亮，即将返回月台迎接列车……' : '提示：顺序有误时拉杆会柔和弹回原位，不妨看看左墙的云轨线路图。'}</div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-lever]').forEach(btn => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.lever as Act3LeverColor;
        const res = this.puzzle.pullLever(color);
        this.audio.playLeverPull(res.reset);
        this.renderLevers();
        if (res.reset) {
          this.callbacks.onWhisper('道岔弹回', '顺序似乎不太对，三根黄铜拉杆轻轻弹回了原位。');
        } else if (res.solvedNow) {
          this.audio.playTrainWhistle();
          this.callbacks.onLeversSolved();
          window.setTimeout(() => this.close(), 1150);
        }
      });
    });
  }
}
