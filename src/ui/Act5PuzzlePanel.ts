import type { AudioManager } from '../audio/AudioManager';
import {
  CHIME_TARGET_LEVELS,
  SUNDIAL_SLOTS,
  type Act5EmblemId,
  type Act5PuzzleEngine,
  type Act5TimeSlotId,
} from '../puzzles/Act5PuzzleEngine';

export type Act5PuzzleModalKind = 'wind_chimes' | 'stained_glass' | 'sundial_echo';

export interface Act5PuzzlePanelCallbacks {
  onChimesSolved: () => void;
  onGlassSolved: () => void;
  onSundialSolved: () => void;
  onWhisper: (title: string, body: string) => void;
}

const CHIME_META = [
  { name: '青叶', color: '#9ed1b5', icon: '🌿' },
  { name: '雨滴', color: '#9bc4e8', icon: '💧' },
  { name: '晚云', color: '#f2b8a2', icon: '☁️' },
  { name: '星芒', color: '#d4c3f5', icon: '✦' },
  { name: '麦穗', color: '#f5d78e', icon: '🌾' },
] as const;

const LEVEL_NAMES = ['低音', '中音', '高音'] as const;

const SLOT_LABELS: Record<Act5TimeSlotId, { title: string; hint: string }> = {
  morning: { title: '清晨', hint: '第一幕 · 青草旧驿' },
  rain: { title: '午后雨', hint: '第二幕 · 雨檐书屋' },
  dusk: { title: '黄昏', hint: '第三幕 · 暮云车站' },
  night: { title: '深夜', hint: '第四幕 · 观星旧台' },
};

const EMBLEMS: readonly { id: Act5EmblemId; icon: string; name: string }[] = [
  { id: 'act1', icon: '🌿', name: '晨风叶' },
  { id: 'act2', icon: '📖', name: '雨滴书' },
  { id: 'act3', icon: '🕰️', name: '暮云钟' },
  { id: 'act4', icon: '✦', name: '观星仪' },
];

/**
 * 终幕《微光归屿》三段式解谜特写弹窗：
 * 1. wind_chimes：晨风五音风铃（5 串琉璃风铃 3 档音高调音 + 视觉波纹提示）
 * 2. stained_glass：四季彩窗光影拼图（3 层同心圆彩绘玻璃环 45° 旋转对齐）
 * 3. sundial_echo：时光日晷四幕回响（按时间嵌入四幕徽章 + 指针归位破晓）
 */
export class Act5PuzzlePanel {
  private readonly dialog: HTMLDialogElement;
  private readonly contentEl: HTMLDivElement;
  private activeKind: Act5PuzzleModalKind | null = null;
  private selectedEmblem: Act5EmblemId | null = 'act1';
  private listeningIndex = -1;

  constructor(
    host: HTMLElement,
    private readonly puzzle: Act5PuzzleEngine,
    private readonly audio: AudioManager,
    private readonly callbacks: Act5PuzzlePanelCallbacks,
  ) {
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'act5-puzzle';
    this.dialog.innerHTML = `
      <button type="button" class="act5-puzzle-close" aria-label="关闭">×</button>
      <div class="act5-puzzle-content"></div>
    `;
    this.contentEl = this.dialog.querySelector('.act5-puzzle-content') as HTMLDivElement;
    // 阻断弹窗内所有指针事件向下穿透到底层画布，避免“关了又开”
    this.dialog.addEventListener('pointerdown', event => event.stopPropagation());
    this.dialog.addEventListener('pointerup', event => event.stopPropagation());
    this.dialog.querySelector('.act5-puzzle-close')?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });
    this.dialog.addEventListener('click', event => {
      event.stopPropagation();
      if (event.target === this.dialog) {
        event.preventDefault();
        this.close();
      }
    });
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.close();
    });
    host.append(this.dialog);
  }

  private safeAudio(fn: () => void): void {
    try {
      this.audio.unlock();
      fn();
    } catch {
      // 浏览器音频未解锁或异常时绝不中断交互与关闭
    }
  }

  get visible(): boolean {
    return this.dialog.open;
  }

  open(kind: Act5PuzzleModalKind): void {
    this.activeKind = kind;
    this.listeningIndex = -1;
    if (kind === 'sundial_echo') {
      const placed = Object.values(this.puzzle.currentSundialSlots);
      this.selectedEmblem = EMBLEMS.find(e => !placed.includes(e.id))?.id ?? null;
    }
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
    this.activeKind = null;
  }

  private render(): void {
    if (!this.activeKind) return;
    if (this.activeKind === 'wind_chimes') {
      this.renderChimes();
    } else if (this.activeKind === 'stained_glass') {
      this.renderStainedGlass();
    } else {
      this.renderSundial();
    }
  }

  private renderChimes(): void {
    const levels = this.puzzle.currentChimeLevels;
    const solved = this.puzzle.isChimesSolved;
    const targets = CHIME_TARGET_LEVELS;

    this.contentEl.innerHTML = `
      <header class="act5-puzzle-header">
        <span class="act5-eyebrow">镜一 · 浅滩渡口</span>
        <h3>晨风五音风铃</h3>
        <p>${
          solved
            ? '五串琉璃风铃齐声共鸣，晨雾散开，你获得了「琉璃花瓣匙」。'
            : '点击每串风铃调节音高（低 / 中 / 高），使五串风铃与晨风波纹共鸣。'
        }</p>
      </header>
      <div class="act5-chime-targets">
        ${CHIME_META.map(
          (m, i) => `
          <div class="act5-chime-target ${this.listeningIndex === i ? 'pulsing' : ''} ${this.puzzle.isChimeAligned(i) ? 'aligned' : ''}" style="--chime-c:${m.color}">
            <span class="act5-target-ring"></span>
            <small>${LEVEL_NAMES[targets[i]]}</small>
          </div>
        `,
        ).join('')}
      </div>
      <div class="act5-chimes-row">
        ${CHIME_META.map((m, i) => {
          const lv = levels[i];
          const aligned = this.puzzle.isChimeAligned(i);
          const padTop = lv === 2 ? 8 : lv === 1 ? 26 : 44;
          return `
            <button type="button" class="act5-chime-btn ${aligned ? 'aligned' : ''}" data-chime="${i}" style="--chime-c:${m.color}" ${solved ? 'disabled' : ''}>
              <span class="act5-chime-cord" style="height:${padTop}px"></span>
              <span class="act5-chime-bell">${m.icon}</span>
              <span class="act5-chime-name">${m.name}</span>
              <span class="act5-chime-level">${LEVEL_NAMES[lv]}</span>
            </button>
          `;
        }).join('')}
      </div>
      <div class="act5-puzzle-actions">
        <button type="button" class="act5-btn" data-action="listen">✦ 倾听晨风示范</button>
      </div>
    `;

    this.contentEl.querySelector('[data-action="listen"]')?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      CHIME_TARGET_LEVELS.forEach((lv, i) => {
        window.setTimeout(() => {
          if (this.activeKind !== 'wind_chimes') return;
          this.listeningIndex = i;
          this.safeAudio(() => this.audio.playChimeNote(i, lv));
          this.renderChimes();
        }, i * 320);
      });
      window.setTimeout(() => {
        if (this.activeKind !== 'wind_chimes') return;
        this.listeningIndex = -1;
        this.renderChimes();
      }, CHIME_TARGET_LEVELS.length * 320 + 400);
    });

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-chime]').forEach(btn => {
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const idx = Number(btn.dataset.chime);
        const res = this.puzzle.cycleChime(idx);
        this.safeAudio(() => this.audio.playChimeNote(idx, res.level));
        this.renderChimes();
        if (res.justSolved) {
          this.safeAudio(() => this.audio.playChimeChord());
          window.setTimeout(() => {
            this.close();
            this.callbacks.onChimesSolved();
          }, 800);
        }
      });
    });
  }

  private renderStainedGlass(): void {
    const angles = this.puzzle.currentGlassAngles;
    const solved = this.puzzle.isGlassSolved;

    this.contentEl.innerHTML = `
      <header class="act5-puzzle-header">
        <span class="act5-eyebrow">镜三 · 记忆温室花房</span>
        <h3>四季彩窗 · 光影拼图</h3>
        <p>${
          solved
            ? '三层彩绘玻璃环严丝合缝，朝阳投下四色虹光，凝出了「破晓棱镜芯」。'
            : '旋转外、中、内三层彩绘玻璃环，让顶部金色破晓光束线对齐归位。'
        }</p>
      </header>
      <div class="act5-glass-stage ${solved ? 'solved' : ''}">
        <svg viewBox="0 0 280 280" class="act5-glass-svg" aria-label="四季彩绘玻璃花窗">
          <defs>
            <radialGradient id="act5DawnSun" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#fffdf4" stop-opacity="${solved ? '0.95' : '0.45'}" />
              <stop offset="55%" stop-color="#ffd995" stop-opacity="${solved ? '0.55' : '0.18'}" />
              <stop offset="100%" stop-color="#f2b2c6" stop-opacity="0" />
            </radialGradient>
          </defs>
          <circle cx="140" cy="140" r="126" fill="url(#act5DawnSun)" />
          <!-- 顶部 12 点对齐准星 -->
          <polygon points="140,8 134,20 146,20" fill="#e2a84b" />
          ${[
            { r: 108, w: 20, colors: ['#9dd2b5', '#9bc5e8', '#f2b8a2', '#b8b2eb'], angle: angles[0], aligned: this.puzzle.isGlassRingAligned(0) },
            { r: 78, w: 20, colors: ['#b7dec4', '#b4d6f2', '#f7cbb2', '#cec6f7'], angle: angles[1], aligned: this.puzzle.isGlassRingAligned(1) },
            { r: 48, w: 18, colors: ['#d8ebd9', '#d2e7fa', '#fce1c5', '#e4ddf9'], angle: angles[2], aligned: this.puzzle.isGlassRingAligned(2) },
          ]
            .map(
              ring => `
            <g transform="rotate(${ring.angle} 140 140)">
              <circle cx="140" cy="140" r="${ring.r}" fill="none" stroke="${ring.aligned ? '#e8b34b' : '#b79c7e'}" stroke-width="${ring.w}" stroke-dasharray="60 6" opacity="0.32" />
              <path d="M 140 ${140 - ring.r} A ${ring.r} ${ring.r} 0 0 1 ${140 + ring.r} 140" fill="none" stroke="${ring.colors[0]}" stroke-width="${ring.w - 4}" opacity="0.82" />
              <path d="M ${140 + ring.r} 140 A ${ring.r} ${ring.r} 0 0 1 140 ${140 + ring.r}" fill="none" stroke="${ring.colors[1]}" stroke-width="${ring.w - 4}" opacity="0.82" />
              <path d="M 140 ${140 + ring.r} A ${ring.r} ${ring.r} 0 0 1 ${140 - ring.r} 140" fill="none" stroke="${ring.colors[2]}" stroke-width="${ring.w - 4}" opacity="0.82" />
              <path d="M ${140 - ring.r} 140 A ${ring.r} ${ring.r} 0 0 1 140 ${140 - ring.r}" fill="none" stroke="${ring.colors[3]}" stroke-width="${ring.w - 4}" opacity="0.82" />
              <circle cx="140" cy="${140 - ring.r}" r="6.5" fill="${ring.aligned ? '#fff7d6' : '#f4e8d2'}" stroke="#8a6234" stroke-width="2" />
            </g>
          `,
            )
            .join('')}
          <circle cx="140" cy="140" r="20" fill="#fff7e2" stroke="#d59e48" stroke-width="2" />
          <text x="140" y="146" text-anchor="middle" fill="#b47a2c" font-size="18">✦</text>
        </svg>
      </div>
      <div class="act5-puzzle-actions">
        ${['外环', '中环', '内环']
          .map(
            (name, idx) => `
          <button type="button" class="act5-btn ${this.puzzle.isGlassRingAligned(idx) ? 'aligned' : ''}" data-ring="${idx}" ${solved ? 'disabled' : ''}>
            ↻ 旋转${name} (${angles[idx]}°)
          </button>
        `,
          )
          .join('')}
      </div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-ring]').forEach(btn => {
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const idx = Number(btn.dataset.ring);
        const res = this.puzzle.rotateGlassRing(idx, 45);
        this.safeAudio(() => this.audio.playGlassRingClick(res.aligned));
        this.renderStainedGlass();
        if (res.justSolved) {
          this.safeAudio(() => this.audio.playChimeChord());
          window.setTimeout(() => {
            this.close();
            this.callbacks.onGlassSolved();
          }, 850);
        }
      });
    });
  }

  private renderSundial(): void {
    const slots = this.puzzle.currentSundialSlots;
    const allPlaced = this.puzzle.areAllEmblemsPlaced();
    const pointer = this.puzzle.currentSundialPointer;
    const solved = this.puzzle.isSundialSolved;

    this.contentEl.innerHTML = `
      <header class="act5-puzzle-header">
        <span class="act5-eyebrow">镜四 · 归屿钟亭</span>
        <h3>时光日晷 · 四幕回响</h3>
        <p>${
          solved
            ? '四幕微光汇入破晓棱镜芯，晨光灯塔被彻底点亮。'
            : allPlaced
              ? '四枚徽章已归位！旋转中央指针指向顶部「破晓 (0°)」唤醒灯塔。'
              : '先点选下方徽章，再按时间顺序嵌入「清晨 → 午后雨 → 黄昏 → 深夜」槽位。'
        }</p>
      </header>

      <div class="act5-sundial-grid">
        ${SUNDIAL_SLOTS.map(slotId => {
          const placedId = slots[slotId];
          const emblem = EMBLEMS.find(e => e.id === placedId);
          return `
            <button type="button" class="act5-slot-btn ${placedId ? 'filled' : ''}" data-slot="${slotId}" ${solved ? 'disabled' : ''}>
              <span class="act5-slot-time">${SLOT_LABELS[slotId].title}</span>
              <span class="act5-slot-icon">${emblem ? `${emblem.icon} ${emblem.name}` : '待嵌入'}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="act5-emblem-tray">
        ${EMBLEMS.map(e => {
          const used = Object.values(slots).includes(e.id);
          const selected = this.selectedEmblem === e.id && !used;
          return `
            <button type="button" class="act5-emblem-btn ${selected ? 'selected' : ''} ${used ? 'used' : ''}" data-emblem="${e.id}" ${used || solved ? 'disabled' : ''}>
              <span>${e.icon}</span>
              <span>${e.name}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="act5-sundial-pointer-row">
        <div class="act5-dial-mini">
          <div class="act5-dial-dawn-mark">破晓 ✦</div>
          <div class="act5-dial-needle" style="transform: rotate(${pointer}deg)"></div>
        </div>
        <button type="button" class="act5-btn primary" data-action="rotate-pointer" ${!allPlaced || solved ? 'disabled' : ''}>
          ↻ 拨动指针 (${pointer}°)
        </button>
      </div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-emblem]').forEach(btn => {
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        this.selectedEmblem = btn.dataset.emblem as Act5EmblemId;
        this.safeAudio(() => this.audio.playCelestaNote(2));
        this.renderSundial();
      });
    });

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(btn => {
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.selectedEmblem) return;
        const slotId = btn.dataset.slot as Act5TimeSlotId;
        const res = this.puzzle.placeEmblem(slotId, this.selectedEmblem);
        if (res.correct) {
          const step = SUNDIAL_SLOTS.indexOf(slotId);
          this.safeAudio(() => this.audio.playChimeNote(step, 2));
          const placed = Object.values(this.puzzle.currentSundialSlots);
          this.selectedEmblem = EMBLEMS.find(e => !placed.includes(e.id))?.id ?? null;
          this.renderSundial();
        } else {
          this.safeAudio(() => this.audio.playArmillaryClick(false));
          this.callbacks.onWhisper('时光回响', '这枚徽章似乎属于另一段时辰，回想一下旅程的先后顺序吧。');
        }
      });
    });

    this.contentEl.querySelector('[data-action="rotate-pointer"]')?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const res = this.puzzle.rotateSundialPointer(45);
      this.safeAudio(() => this.audio.playArmillaryClick(res.atDawn));
      this.renderSundial();
      if (res.justSolved) {
        this.safeAudio(() => {
          this.audio.playBellToll();
          this.audio.playDawnFinaleTheme();
        });
        window.setTimeout(() => {
          this.close();
          this.callbacks.onSundialSolved();
        }, 900);
      }
    });
  }
}
