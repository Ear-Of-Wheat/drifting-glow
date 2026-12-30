import type { AudioManager } from '../audio/AudioManager';
import {
  CONSTELLATION_IDS,
  PRISM_BENCH,
  type Act4ConstellationId,
  type Act4PuzzleEngine,
} from '../puzzles/Act4PuzzleEngine';

export type Act4PuzzleModalKind = 'moonlight_prism' | 'telescope_stars' | 'armillary_rings';

export interface Act4PuzzlePanelCallbacks {
  onPrismSolved: () => void;
  onTelescopeSolved: () => void;
  onArmillarySolved: () => void;
  onWhisper: (title: string, body: string) => void;
}

const CONSTELLATION_META: Record<
  Act4ConstellationId,
  { name: string; subtitle: string; stars: readonly { x: number; y: number }[] }
> = {
  wheat: {
    name: '麦穗座',
    subtitle: '初春草坡上轻轻摇晃的四颗晨星',
    stars: [
      { x: 64, y: 158 },
      { x: 96, y: 124 },
      { x: 130, y: 92 },
      { x: 164, y: 64 },
    ],
  },
  lantern: {
    name: '风灯座',
    subtitle: '悬在雨檐与暮云之间的菱形暖灯',
    stars: [
      { x: 112, y: 52 },
      { x: 160, y: 110 },
      { x: 112, y: 168 },
      { x: 64, y: 110 },
    ],
  },
  boat: {
    name: '归舟座',
    subtitle: '顺着银色星河驶向浮屿的小舟',
    stars: [
      { x: 52, y: 122 },
      { x: 96, y: 156 },
      { x: 152, y: 152 },
      { x: 174, y: 110 },
    ],
  },
};

const RING_LABELS = [
  { name: '外环 · 麦穗符文', symbol: '🌾' },
  { name: '中环 · 风灯符文', symbol: '🏮' },
  { name: '内环 · 归舟符文', symbol: '⛵' },
] as const;

/**
 * 第四幕《观星旧台》三段式光学与天文解谜特写弹窗：
 * 1. 月光棱镜折射（3 面黄铜反射镜 45° 旋转）
 * 2. 圆形黄铜望远镜寻星连线（麦穗座 / 风灯座 / 归舟座）
 * 3. 三层黄铜浑天仪星环校准（外/中/内三环对齐顶部 12 点星芒）
 */
export class Act4PuzzlePanel {
  private readonly dialog: HTMLDialogElement;
  private readonly contentEl: HTMLDivElement;
  private activeKind: Act4PuzzleModalKind | null = null;
  private activeConstellation: Act4ConstellationId = 'wheat';

  constructor(
    host: HTMLElement,
    private readonly puzzle: Act4PuzzleEngine,
    private readonly audio: AudioManager,
    private readonly callbacks: Act4PuzzlePanelCallbacks,
  ) {
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'act4-puzzle';
    this.dialog.innerHTML = `
      <button type="button" class="act4-puzzle-close" aria-label="关闭">×</button>
      <div class="act4-puzzle-content"></div>
    `;
    this.contentEl = this.dialog.querySelector('.act4-puzzle-content') as HTMLDivElement;

    this.dialog.querySelector('.act4-puzzle-close')?.addEventListener('click', () => this.close());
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

  open(kind: Act4PuzzleModalKind): void {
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
    if (this.activeKind === 'moonlight_prism') {
      this.renderPrism();
    } else if (this.activeKind === 'telescope_stars') {
      this.renderTelescope();
    } else if (this.activeKind === 'armillary_rings') {
      this.renderArmillary();
    }
  }

  private renderPrism(): void {
    const angles = this.puzzle.currentMirrorAngles;
    const trace = this.puzzle.getPrismTrace();
    const solved = this.puzzle.isPrismSolved;
    const { width, height, emitter, mirrors, chart } = PRISM_BENCH;

    const polyPoints = trace.points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const outerColor = solved ? '#f7cf78' : '#8cbcff';
    const coreColor = solved ? '#fff9e6' : '#f0f7ff';

    // 沿活跃光束散布细碎星尘粒子
    const stardust: string[] = [];
    for (let i = 0; i < trace.points.length - 1; i++) {
      const a = trace.points[i];
      const b = trace.points[i + 1];
      for (const t of [0.22, 0.5, 0.78]) {
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        stardust.push(
          `<circle class="prism-dust" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${t === 0.5 ? 2.1 : 1.4}" fill="${coreColor}" style="animation-delay:${(i * 0.35 + t).toFixed(2)}s" />`,
        );
      }
    }

    this.contentEl.innerHTML = `
      <h2>✦ 月光棱镜折射</h2>
      <p class="act4-puzzle-sub">${
        solved
          ? '星金月光直击羊皮纸卷轴，麦穗座 · 风灯座 · 归舟座已依次显影'
          : '转动三面黄铜水晶镜，借助真实反射光路将穹顶月光引向右侧星图卷轴'
      }</p>
      <div class="act4-optical-bench astrolabe ${solved ? 'solved' : ''}">
        <svg class="act4-prism-svg" viewBox="0 0 ${width} ${height}" aria-label="水彩天文月光折射盘">
          <defs>
            <radialGradient id="astrolabeBg" cx="50%" cy="46%" r="68%">
              <stop offset="0%" stop-color="#1e2b4b" />
              <stop offset="68%" stop-color="#131c33" />
              <stop offset="100%" stop-color="#0d1426" />
            </radialGradient>
            <radialGradient id="moonEmitterGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
              <stop offset="45%" stop-color="#b9d8ff" stop-opacity="0.45" />
              <stop offset="100%" stop-color="#8bb8ff" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="scrollPaper" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${solved ? '#fbf0d4' : '#354059'}" />
              <stop offset="100%" stop-color="${solved ? '#edd8a8' : '#263046'}" />
            </linearGradient>
            <filter id="beamSoftGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <!-- 深靛蓝星空羊皮纸盘面 + 烫金细框 -->
          <rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="14" fill="url(#astrolabeBg)" stroke="#c7a05d" stroke-width="1.4" opacity="0.96" />
          <rect x="9" y="9" width="${width - 18}" height="${height - 18}" rx="10" fill="none" stroke="#c7a05d" stroke-width="0.7" opacity="0.42" />

          <!-- 烫金星轨同心圆与黄道刻度线 -->
          <g stroke="#d2ae6d" fill="none" opacity="0.22">
            <circle cx="210" cy="114" r="96" stroke-width="0.8" stroke-dasharray="3 4" />
            <circle cx="210" cy="114" r="64" stroke-width="0.7" />
            <circle cx="210" cy="114" r="34" stroke-width="0.6" stroke-dasharray="2 3" />
            <line x1="114" y1="114" x2="306" y2="114" stroke-width="0.6" />
            <line x1="210" y1="18" x2="210" y2="210" stroke-width="0.6" />
          </g>

          <!-- 四角星纹点缀 -->
          <g fill="#e0be7c" font-size="10" opacity="0.62" text-anchor="middle">
            <text x="22" y="25">✦</text>
            <text x="${width - 22}" y="25">✦</text>
            <text x="22" y="${height - 15}">✦</text>
            <text x="${width - 22}" y="${height - 15}">✦</text>
          </g>

          <!-- 顶部穹顶月光入射口 -->
          <circle cx="${emitter.x}" cy="${emitter.y}" r="18" fill="url(#moonEmitterGlow)" />
          <circle cx="${emitter.x}" cy="${emitter.y}" r="4.5" fill="#ffffff" />

          <!-- 右侧微缩展开的羊皮纸星图卷轴（与镜 III 严格水平对齐 y=68） -->
          <g class="prism-scroll ${solved ? 'lit' : ''}">
            <!-- 上下木质卷轴杆 -->
            <rect x="${chart.x - 4}" y="${chart.y - 4}" width="${chart.width + 8}" height="7" rx="3.5" fill="${solved ? '#c7974f' : '#65728c'}" />
            <rect x="${chart.x - 4}" y="${chart.y + chart.height - 3}" width="${chart.width + 8}" height="7" rx="3.5" fill="${solved ? '#c7974f' : '#65728c'}" />
            <!-- 羊皮纸卷面 -->
            <rect x="${chart.x}" y="${chart.y}" width="${chart.width}" height="${chart.height}" rx="4" fill="url(#scrollPaper)" stroke="${solved ? '#e4b862' : '#6b7b99'}" stroke-width="1.4" />
            ${
              solved
                ? `
                  <!-- 水彩晕染依次亮起的麦穗座 / 风灯座 / 归舟座微缩星线 -->
                  <g stroke="#b87c24" stroke-width="1.2" fill="none" opacity="0.9">
                    <polyline points="${chart.x + 12},${chart.y + 34} ${chart.x + 20},${chart.y + 24} ${chart.x + 28},${chart.y + 16}" />
                    <polygon points="${chart.x + 54},${chart.y + 14} ${chart.x + 63},${chart.y + 25} ${chart.x + 54},${chart.y + 36} ${chart.x + 45},${chart.y + 25}" />
                    <polyline points="${chart.x + 76},${chart.y + 26} ${chart.x + 85},${chart.y + 34} ${chart.x + 96},${chart.y + 22}" />
                  </g>
                  <g fill="#fff8d6" stroke="#b87c24" stroke-width="0.8">
                    <circle cx="${chart.x + 12}" cy="${chart.y + 34}" r="2" />
                    <circle cx="${chart.x + 28}" cy="${chart.y + 16}" r="2" />
                    <circle cx="${chart.x + 54}" cy="${chart.y + 14}" r="2" />
                    <circle cx="${chart.x + 54}" cy="${chart.y + 36}" r="2" />
                    <circle cx="${chart.x + 85}" cy="${chart.y + 34}" r="2" />
                    <circle cx="${chart.x + 96}" cy="${chart.y + 22}" r="2" />
                  </g>
                  <text x="${chart.x + chart.width / 2}" y="${chart.y + 56}" text-anchor="middle" fill="#6b4514" font-size="9.5" letter-spacing="1.2" font-family="Songti SC, serif">麦穗 · 风灯 · 归舟</text>
                `
                : `
                  <line x1="${chart.x + 16}" y1="${chart.y + 26}" x2="${chart.x + chart.width - 16}" y2="${chart.y + 26}" stroke="#7f8fae" stroke-width="0.8" stroke-dasharray="3 3" opacity="0.55" />
                  <line x1="${chart.x + 22}" y1="${chart.y + 42}" x2="${chart.x + chart.width - 22}" y2="${chart.y + 42}" stroke="#7f8fae" stroke-width="0.8" stroke-dasharray="3 3" opacity="0.45" />
                  <text x="${chart.x + chart.width / 2}" y="${chart.y + 38}" text-anchor="middle" fill="#b4c3de" font-size="11" letter-spacing="2" font-family="Songti SC, serif">星图卷轴</text>
                `
            }
          </g>

          <!-- 双层真实向量反射月光光束：外层柔光光晕 + 内层银白细光芯 + 星尘粒子 -->
          <polyline points="${polyPoints}" fill="none" stroke="${outerColor}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" opacity="0.34" filter="url(#beamSoftGlow)" />
          <polyline points="${polyPoints}" fill="none" stroke="${coreColor}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />
          ${stardust.join('')}

          <!-- 三面可直接点击旋转的精致黄铜水晶小镜子 -->
          ${mirrors
            .map((m, idx) => {
              const aligned = this.puzzle.isMirrorAligned(idx);
              const hit = trace.hitMirrors.includes(idx);
              return `
                <g class="prism-mirror-node ${aligned ? 'aligned' : ''} ${hit ? 'lit' : ''}" data-mirror="${idx}" role="button" tabindex="0" aria-label="旋转${m.label}，当前 ${angles[idx]} 度" transform="translate(${m.x} ${m.y})">
                  <circle class="prism-mirror-hit" cx="0" cy="0" r="28" fill="transparent" />
                  <circle class="prism-mirror-halo" cx="0" cy="0" r="22" fill="none" stroke="${aligned ? '#ffe399' : '#c9a35f'}" stroke-width="1.1" stroke-dasharray="3 3" />
                  <circle cx="0" cy="0" r="15" fill="rgba(22, 34, 62, 0.72)" stroke="${aligned ? '#f6d180' : '#a8874d'}" stroke-width="1.3" />
                  <g transform="rotate(${angles[idx]})">
                    <line x1="-19" y1="0" x2="19" y2="0" stroke="${aligned ? '#f7d382' : '#c79e54'}" stroke-width="5.2" stroke-linecap="round" />
                    <line x1="-16" y1="0" x2="16" y2="0" stroke="#e4f3ff" stroke-width="2.1" stroke-linecap="round" />
                  </g>
                  <circle cx="0" cy="0" r="3.4" fill="#fff2cc" stroke="#855f25" stroke-width="1.2" />
                  <text x="0" y="33" text-anchor="middle" fill="${aligned ? '#ffe6a8' : '#b7c4dc'}" font-size="10" font-family="Songti SC, serif">${m.label}</text>
                </g>
              `;
            })
            .join('')}
        </svg>
      </div>
      <p class="act4-prism-hint">${solved ? '✦ 月光星轨已贯通 ✦' : '轻点盘面上的黄铜镜面转动角度（每次 45°）'}</p>
    `;

    this.contentEl.querySelectorAll<SVGGElement>('[data-mirror]').forEach(node => {
      const rotate = () => {
        if (this.puzzle.isPrismSolved) return;
        const idx = Number(node.dataset.mirror);
        const res = this.puzzle.rotateMirror(idx);
        this.audio.playArmillaryClick(res.aligned);
        this.renderPrism();
        if (res.solvedNow) {
          this.audio.playMusicBoxMelody();
          this.callbacks.onPrismSolved();
        }
      };
      node.addEventListener('click', rotate);
      node.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          rotate();
        }
      });
    });
  }

  private renderTelescope(): void {
    const meta = CONSTELLATION_META[this.activeConstellation];
    const lit = this.puzzle.getLitStars(this.activeConstellation);
    const solved = this.puzzle.isTelescopeSolved;

    // 依次连接已点亮的主星形成金色星线
    const lines: string[] = [];
    for (let i = 0; i < lit.length - 1; i++) {
      const a = meta.stars[lit[i]];
      const b = meta.stars[lit[i + 1]];
      lines.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#ffe08c" stroke-width="2.4" stroke-linecap="round" opacity="0.92" />`,
      );
    }
    if (this.activeConstellation === 'lantern' && lit.length === 4) {
      const a = meta.stars[3];
      const b = meta.stars[0];
      lines.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#ffe08c" stroke-width="2.4" stroke-linecap="round" opacity="0.92" />`,
      );
    }

    this.contentEl.innerHTML = `
      <h2>✦ 黄铜望远镜 · 寻星连线</h2>
      <p class="act4-puzzle-sub">${solved ? '三组星座已全部连成，去校准露台上的黄铜浑天仪吧' : `${meta.name}：${meta.subtitle}（依次轻触 4 颗主星）`}</p>
      <div class="act4-constellation-tabs">
        ${CONSTELLATION_IDS.map(cid => {
          const done = this.puzzle.isConstellationComplete(cid);
          const active = cid === this.activeConstellation;
          return `<button type="button" class="act4-ctab${active ? ' active' : ''}${done ? ' done' : ''}" data-cid="${cid}">${done ? '✦ ' : ''}${CONSTELLATION_META[cid].name}</button>`;
        }).join('')}
      </div>
      <div class="act4-eyepiece">
        <svg class="act4-eyepiece-svg" viewBox="0 0 224 224" aria-label="望远镜目镜星空">
          <defs>
            <radialGradient id="skyGrad" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stop-color="#1e2d4f" />
              <stop offset="78%" stop-color="#10182d" />
              <stop offset="100%" stop-color="#090d1a" />
            </radialGradient>
          </defs>
          <circle cx="112" cy="112" r="108" fill="url(#skyGrad)" stroke="#c79b4b" stroke-width="5" />
          <circle cx="112" cy="112" r="96" fill="none" stroke="rgba(230,196,120,0.3)" stroke-dasharray="3 5" />
          ${lines.join('')}
          ${meta.stars
            .map((st, idx) => {
              const isLit = lit.includes(idx);
              return `
                <g class="act4-star-node${isLit ? ' lit' : ''}" data-star="${idx}" style="cursor: pointer;">
                  <circle cx="${st.x}" cy="${st.y}" r="18" fill="transparent" />
                  <circle cx="${st.x}" cy="${st.y}" r="${isLit ? 11 : 8}" fill="${isLit ? 'rgba(255,224,136,0.35)' : 'rgba(216,232,255,0.2)'}" />
                  <circle cx="${st.x}" cy="${st.y}" r="${isLit ? 5.5 : 4}" fill="${isLit ? '#fff5cc' : '#dbe8ff'}" />
                </g>
              `;
            })
            .join('')}
        </svg>
      </div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-cid]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.audio.playPageFlip();
        this.activeConstellation = btn.dataset.cid as Act4ConstellationId;
        this.renderTelescope();
      });
    });

    this.contentEl.querySelectorAll<SVGGElement>('[data-star]').forEach(node => {
      node.addEventListener('click', () => {
        const starIdx = Number(node.dataset.star);
        const res = this.puzzle.connectStar(this.activeConstellation, starIdx);
        if (!res.added) return;
        this.audio.playCelestaNote(starIdx + 2);
        this.renderTelescope();
        if (res.allSolvedNow) {
          this.audio.playMusicBoxMelody();
          this.callbacks.onTelescopeSolved();
        } else if (res.constellationCompletedNow) {
          this.audio.playCelestaNote(6);
          const next = CONSTELLATION_IDS.find(cid => !this.puzzle.isConstellationComplete(cid));
          if (next) {
            window.setTimeout(() => {
              if (this.activeKind === 'telescope_stars') {
                this.activeConstellation = next;
                this.renderTelescope();
              }
            }, 650);
          }
        }
      });
    });
  }

  private renderArmillary(): void {
    const unlocked = this.puzzle.isTelescopeSolved;
    const angles = this.puzzle.currentRingAngles;
    const solved = this.puzzle.isArmillarySolved;

    if (!unlocked) {
      this.contentEl.innerHTML = `
        <h2>✦ 大型黄铜浑天仪</h2>
        <p class="act4-puzzle-sub">三层黄铜星环上的符文尚未被星光唤醒。</p>
        <p class="act4-puzzle-hint">先透过露台上的黄铜望远镜连出麦穗座、风灯座与归舟座吧。</p>
      `;
      return;
    }

    const radii = [92, 68, 44];
    this.contentEl.innerHTML = `
      <h2>✦ 校准黄铜浑天仪</h2>
      <p class="act4-puzzle-sub">${solved ? '三层星环精准咬合，银河星轨已全面点亮！' : '拨动外、中、内三层星环，使三枚星座符文全部对齐顶部 12 点星芒指针'}</p>
      <div class="act4-armillary-wrap">
        <svg class="act4-armillary-svg" viewBox="0 0 220 220" aria-label="黄铜浑天仪三环">
          <circle cx="110" cy="110" r="105" fill="#131c31" stroke="#8a6c39" stroke-width="2" />
          <text x="110" y="18" text-anchor="middle" fill="#ffe394" font-size="14">✦</text>
          ${radii
            .map((r, idx) => {
              const aligned = this.puzzle.isRingAligned(idx);
              const rad = ((angles[idx] - 90) * Math.PI) / 180;
              const mx = 110 + Math.cos(rad) * r;
              const my = 110 + Math.sin(rad) * r;
              return `
                <circle cx="110" cy="110" r="${r}" fill="none" stroke="${aligned ? '#ffe08a' : '#b78d48'}" stroke-width="${aligned ? 4 : 3}" />
                <circle cx="${mx}" cy="${my}" r="10" fill="${aligned ? '#ffe9a8' : '#323f5e'}" stroke="${aligned ? '#fff8df' : '#d2a95f'}" stroke-width="2" />
                <text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="10">${RING_LABELS[idx].symbol}</text>
              `;
            })
            .join('')}
          <circle cx="110" cy="110" r="12" fill="${solved ? '#ffe69c' : '#c69948'}" />
        </svg>
      </div>
      <div class="act4-ring-controls">
        ${RING_LABELS.map((meta, idx) => {
          const aligned = this.puzzle.isRingAligned(idx);
          return `
            <div class="act4-ring-row${aligned ? ' aligned' : ''}">
              <span>${meta.name} (${angles[idx]}°)</span>
              <div class="act4-ring-btns">
                <button type="button" class="glow-btn" data-ring="${idx}" data-dir="-45" ${solved ? 'disabled' : ''}>⟲</button>
                <button type="button" class="glow-btn" data-ring="${idx}" data-dir="45" ${solved ? 'disabled' : ''}>⟳</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-ring]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ring);
        const dir = Number(btn.dataset.dir) as 45 | -45;
        const res = this.puzzle.rotateRing(idx, dir);
        this.audio.playArmillaryClick(res.aligned);
        this.renderArmillary();
        if (res.solvedNow) {
          this.audio.playArmillaryResonance();
          this.callbacks.onArmillarySolved();
          window.setTimeout(() => this.close(), 1200);
        }
      });
    });
  }
}
