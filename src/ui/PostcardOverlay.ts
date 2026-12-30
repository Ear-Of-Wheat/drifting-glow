import type { AudioManager } from '../audio/AudioManager';
import type { JournalStore } from '../core/JournalStore';
import act1Config from '../data/act1.json';
import { assetUrl } from '../scenes/assetPath';
import { isNativeCapacitor } from './platform';

export interface PostcardCallbacks {
  onReturnExplore: () => void;
  onNextAct: () => void;
  onReturnHome?: () => void;
}

export interface PostcardDesign {
  id: string;
  title: string;
  frontImage: string;
  emblem: string;
  signature: string;
  defaultMessage: string;
  caption: string;
  seal: readonly [string, string];
  number: string;
  nextLabel?: string;
  creditsText?: string;
}

const ACT1_DESIGN: PostcardDesign = {
  id: act1Config.id, title: act1Config.title, ...act1Config.postcard,
  emblem: 'assets/scenes/act1/postcard_emblem_act1.png',
  caption: '云桥已在风里铺开，这一程的微光已妥帖收藏。', seal: ['青草', '旧驿'], number: '01',
};

function formatRealDateTime(date: Date): { dateStr: string; timeStr: string } {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return { dateStr: `${y}.${m}.${d}`, timeStr: `${hh}:${mm}` };
}

function buildPostmarkSvg(dateStr: string, timeStr: string, design: PostcardDesign): string {
  return `
    <svg class="postcard-svg-postmark" viewBox="0 0 140 140" aria-label="${design.seal.join('')}复古邮戳">
      <circle cx="70" cy="70" r="64" fill="none" stroke="#8e6935" stroke-width="1.6" stroke-dasharray="4 3" />
      <circle cx="70" cy="70" r="56" fill="none" stroke="#8e6935" stroke-width="1" opacity="0.8" />
      <circle cx="70" cy="70" r="36" fill="none" stroke="#8e6935" stroke-width="0.9" opacity="0.65" />
      <!-- 顶部与底部弧形文字 -->
      <defs>
        <path id="pm-top-${design.id}" d="M 24,70 A 46,46 0 0,1 116,70" />
        <path id="pm-bottom-${design.id}" d="M 116,70 A 46,46 0 0,1 24,70" />
      </defs>
      <text fill="#7d5928" font-size="10.5" letter-spacing="3.5" font-family="Songti SC, serif">
        <textPath href="#pm-top-${design.id}" startOffset="50%" text-anchor="middle">${Array.from(design.seal.join('')).join(' ')}</textPath>
      </text>
      <text fill="#8e6935" font-size="8.5" letter-spacing="2" font-family="Georgia, serif">
        <textPath href="#pm-bottom-${design.id}" startOffset="50%" text-anchor="middle">DRIFTING GLOW</textPath>
      </text>
      <!-- 中央风灯/蒲公英简笔纹样 -->
      <g stroke="#8e6935" fill="none" stroke-width="1.1" opacity="0.85">
        <ellipse cx="70" cy="49" rx="5" ry="6.5" />
        <line x1="70" y1="39" x2="70" y2="42.5" />
        <line x1="63" y1="49" x2="60" y2="49" />
        <line x1="77" y1="49" x2="80" y2="49" />
      </g>
      <!-- 真实系统完成日期与时间 -->
      <line x1="36" y1="62" x2="104" y2="62" stroke="#8e6935" stroke-width="0.7" opacity="0.55" />
      <text x="70" y="75" text-anchor="middle" fill="#6f4e22" font-size="11.5" font-weight="600" font-family="Georgia, serif" letter-spacing="0.8">${dateStr}</text>
      <text x="70" y="88" text-anchor="middle" fill="#8e6935" font-size="9.5" font-family="Georgia, serif" letter-spacing="1.2">${timeStr}</text>
      <line x1="36" y1="93" x2="104" y2="93" stroke="#8e6935" stroke-width="0.7" opacity="0.55" />
    </svg>
  `;
}

/**
 * 通关结算明信片：
 * - 支持直接点击明信片本体平滑 3D 翻面
 * - 背面采用典雅书信排版：顶部信物插画、细线标题、正文与落款、SVG 复古邮戳（真实时间）+ 赭石方章
 * - 高清 PNG 导出包含正反面完整排版
 */
export class PostcardOverlay {
  private readonly backdrop: HTMLDivElement;
  private readonly cardEl: HTMLDivElement;
  private readonly textareaEl: HTMLTextAreaElement;
  private readonly flipBtn: HTMLButtonElement;
  private readonly postmarkSlot: HTMLDivElement;
  private flipped = false;
  private actId: string;
  private completedDate = { dateStr: '—', timeStr: '—' };

  constructor(
    host: HTMLElement,
    private readonly store: JournalStore,
    private readonly audio: AudioManager,
    private readonly callbacks: PostcardCallbacks,
    private readonly design: PostcardDesign = ACT1_DESIGN,
  ) {
    this.actId = design.id;
    const frontSrc = assetUrl(design.frontImage);
    const emblemSrc = assetUrl(design.emblem);
    const signature = design.signature;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop hidden';
    this.backdrop.dataset.postcard = design.id;
    this.backdrop.innerHTML = `
      <div class="postcard-shell" role="dialog" aria-modal="true" aria-label="旅途结算明信片">
        <div class="postcard-flip-hint">✦ 点击明信片翻面阅读 ✦</div>
        <div class="postcard-stage">
          <div class="postcard-card" title="点击明信片翻面">
            <!-- 正面：真实水彩插画 postcard_act1.jpg -->
            <div class="postcard-face postcard-front">
              <img class="postcard-front-img" src="${frontSrc}" alt="${design.seal.join('')}明信片" />
              <div class="postcard-front-overlay">
                <div class="postcard-front-title">
                  <h2>${design.title}</h2>
                  <p>${design.caption}</p>
                </div>
              </div>
            </div>

            <!-- 背面：典雅书信风排版 -->
            <div class="postcard-face postcard-back">
              <div class="postcard-back-inner">
                <!-- 顶部居中信物插画 -->
                <div class="postcard-emblem-wrap">
                  <img class="postcard-emblem-img" src="${emblemSrc}" alt="本幕信物" />
                </div>

                <!-- 上部细线标题 -->
                <div class="postcard-letter-header">
                  <span>麦穗的拾遗之旅 / ${design.number}</span>
                  <span class="postcard-letter-star">✦</span>
                </div>

                <!-- 中部正文与右侧邮戳/印章 -->
                <div class="postcard-letter-main">
                  <div class="postcard-letter-body-col">
                    <textarea
                      class="postcard-letter-editor"
                      maxlength="120"
                      rows="4"
                      aria-label="明信片寄语"
                      placeholder="写下一句给下一座浮屿的寄语……"
                    ></textarea>
                    <div class="postcard-signature">—— ${signature}</div>
                  </div>

                  <div class="postcard-stamps-col">
                    <div class="postcard-postmark-slot"></div>
                    <div class="postcard-ochre-seal" aria-label="${design.seal.join('')}印章">
                      <span>${design.seal[0]}</span>
                      <span>${design.seal[1]}</span>
                    </div>
                  </div>
                </div>

                <!-- 底部居中章节名 -->
                <div class="postcard-letter-footer">${design.title}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="postcard-actions">
          <button type="button" class="glow-btn" data-action="flip">↻ 翻转明信片</button>
          <button type="button" class="glow-btn" data-action="save">保存明信片</button>
          <button type="button" class="glow-btn" data-action="explore">收起返回本幕</button>
          ${callbacks.onReturnHome ? '<button type="button" class="glow-btn" data-action="home">返回主页</button>' : ''}
          <button type="button" class="glow-btn primary" data-action="next">${design.nextLabel ?? '✦ 前往下一幕'}</button>
        </div>
        ${design.creditsText ? `<div class="postcard-credits-bar">${design.creditsText}</div>` : ''}
      </div>
    `;

    this.cardEl = this.backdrop.querySelector('.postcard-card') as HTMLDivElement;
    this.textareaEl = this.backdrop.querySelector('.postcard-letter-editor') as HTMLTextAreaElement;
    this.flipBtn = this.backdrop.querySelector('[data-action="flip"]') as HTMLButtonElement;
    this.postmarkSlot = this.backdrop.querySelector('.postcard-postmark-slot') as HTMLDivElement;

    // 直接点击明信片本体平滑 3D 翻面（点击文本编辑区时不触发翻面）
    this.cardEl.addEventListener('click', event => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('textarea, input, button')) return;
      this.audio.playPageFlip();
      this.setFlipped(!this.flipped);
    });

    this.flipBtn.addEventListener('click', () => {
      this.audio.playPageFlip();
      this.setFlipped(!this.flipped);
    });

    this.textareaEl.addEventListener('input', () => {
      this.store.setPostcardMessage(this.actId, this.textareaEl.value);
    });

    this.backdrop.querySelector('[data-action="save"]')?.addEventListener('click', () => {
      void this.savePostcardImage();
    });

    this.backdrop.querySelector('[data-action="explore"]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onReturnExplore();
    });

    this.backdrop.querySelector('[data-action="home"]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onReturnHome?.();
    });

    this.backdrop.querySelector('[data-action="next"]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onNextAct();
    });

    host.appendChild(this.backdrop);
  }

  show(actId = this.design.id, review = false): void {
    const saved = this.store.getPostcard(actId);
    if (review && !saved.unlocked) return;
    if (!review) this.store.unlockPostcard(actId, Date.now());
    this.actId = actId;
    const unlockedAt = this.store.getPostcardUnlockedAt(actId);
    this.completedDate = unlockedAt === undefined ? { dateStr: '—', timeStr: '—' } : formatRealDateTime(new Date(unlockedAt));
    this.postmarkSlot.innerHTML = buildPostmarkSvg(
      this.completedDate.dateStr,
      this.completedDate.timeStr,
      this.design,
    );

    const nextButton = this.backdrop.querySelector<HTMLButtonElement>('[data-action="next"]');
    const closeButton = this.backdrop.querySelector<HTMLButtonElement>('[data-action="explore"]');
    if (nextButton) nextButton.hidden = review;
    if (closeButton) closeButton.textContent = review ? '返回明信片册' : '收起返回本幕';
    this.textareaEl.value = saved.message || this.design.defaultMessage;
    this.setFlipped(false);
    this.backdrop.classList.remove('hidden');
  }

  hide(): void {
    this.backdrop.classList.add('hidden');
  }

  get visible(): boolean {
    return !this.backdrop.classList.contains('hidden');
  }

  private setFlipped(flipped: boolean): void {
    this.flipped = flipped;
    this.cardEl.classList.toggle('flipped', flipped);
    this.flipBtn.textContent = flipped ? '↻ 翻回正面' : '↻ 翻转明信片';
  }

  private loadHtmlImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = src;
    });
  }

  /** 高清导出正反面完整明信片（含水彩正面、信物图、书信文案、复古邮戳真实时间与赭石方章） */
  private async savePostcardImage(): Promise<void> {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1860;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 整张暖水彩纸底色
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(0, 0, 1600, 1860);

    // ===== 上半幅：明信片正面 =====
    const frontX = 64;
    const frontY = 60;
    const frontW = 1472;
    const frontH = 820;
    try {
      const frontImg = await this.loadHtmlImage(assetUrl(this.design.frontImage));
      const scale = Math.max(frontW / frontImg.width, frontH / frontImg.height);
      const sw = frontW / scale;
      const sh = frontH / scale;
      ctx.drawImage(
        frontImg,
        (frontImg.width - sw) / 2,
        (frontImg.height - sh) / 2,
        sw,
        sh,
        frontX,
        frontY,
        frontW,
        frontH,
      );
    } catch {
      ctx.fillStyle = '#e7eedf';
      ctx.fillRect(frontX, frontY, frontW, frontH);
    }
    ctx.strokeStyle = '#c89d4c';
    ctx.lineWidth = 3;
    ctx.strokeRect(frontX, frontY, frontW, frontH);

    // ===== 下半幅：典雅书信风背面 =====
    const backX = 64;
    const backY = 930;
    const backW = 1472;
    const backH = 870;
    ctx.fillStyle = '#faf4e6';
    ctx.fillRect(backX, backY, backW, backH);
    ctx.strokeStyle = '#c89d4c';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(backX, backY, backW, backH);
    ctx.strokeStyle = 'rgba(200, 157, 76, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(backX + 18, backY + 18, backW - 36, backH - 36);

    // 顶部居中信物插画
    try {
      const emblem = await this.loadHtmlImage(assetUrl(this.design.emblem));
      const eh = 175;
      const ew = (emblem.width / emblem.height) * eh;
      ctx.drawImage(emblem, backX + (backW - ew) / 2, backY + 34, ew, eh);
    } catch {
      // 忽略
    }

    // 上部细线标题
    ctx.fillStyle = '#7d6236';
    ctx.font = '500 26px "Songti SC", "Microsoft YaHei", serif';
    ctx.textAlign = 'left';
    ctx.fillText(`麦穗的拾遗之旅 / ${this.design.number}`, backX + 76, backY + 258);
    ctx.strokeStyle = 'rgba(198, 159, 89, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(backX + 76, backY + 276);
    ctx.lineTo(backX + backW - 76, backY + 276);
    ctx.stroke();

    // 正文与落款
    ctx.fillStyle = '#3b352d';
    ctx.font = '32px "Songti SC", "Microsoft YaHei", serif';
    const message = this.textareaEl.value.trim() || this.design.defaultMessage;
    const maxChars = 24;
    let ty = backY + 356;
    for (let i = 0; i < message.length; i += maxChars) {
      ctx.fillText(message.slice(i, i + maxChars), backX + 76, ty);
      ty += 56;
    }

    ctx.fillStyle = '#6c5a44';
    ctx.font = '28px "Songti SC", "Microsoft YaHei", serif';
    ctx.textAlign = 'right';
    ctx.fillText(`—— ${this.design.signature}`, backX + 940, backY + 690);

    // 右侧复古圆形邮戳（含真实日期与时间）
    const cx = backX + 1230;
    const cy = backY + 435;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#8e6935';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 94, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#7d5928';
    ctx.textAlign = 'center';
    ctx.font = '600 22px "Songti SC", "Microsoft YaHei", serif';
    ctx.fillText(Array.from(this.design.seal.join('')).join(' '), 0, -44);
    ctx.font = '600 24px Georgia, serif';
    ctx.fillText(this.completedDate.dateStr, 0, 4);
    ctx.font = '20px Georgia, serif';
    ctx.fillText(this.completedDate.timeStr, 0, 34);
    ctx.font = '15px Georgia, serif';
    ctx.fillText('DRIFTING GLOW', 0, 68);
    ctx.restore();

    // 赭石红方章
    const sx = backX + 1185;
    const sy = backY + 595;
    ctx.fillStyle = 'rgba(176, 72, 54, 0.9)';
    ctx.fillRect(sx, sy, 86, 86);
    ctx.strokeStyle = '#faf4e6';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 6, sy + 6, 74, 74);
    ctx.fillStyle = '#faf4e6';
    ctx.textAlign = 'center';
    ctx.font = '600 24px "Songti SC", "Microsoft YaHei", serif';
    ctx.fillText(this.design.seal[0], sx + 43, sy + 39);
    ctx.fillText(this.design.seal[1], sx + 43, sy + 69);

    // 底部居中章节名
    ctx.fillStyle = '#8c7654';
    ctx.textAlign = 'center';
    ctx.font = '26px "Songti SC", "Microsoft YaHei", serif';
    ctx.fillText(this.design.title, backX + backW / 2, backY + backH - 46);

    const fileName = `drifting-glow-${this.actId}-postcard.png`;
    const dataUrl = canvas.toDataURL('image/png');

    // Capacitor 原生端（Android/iOS）：写入缓存并唤起系统保存/分享面板
    if (isNativeCapacitor()) {
      try {
        const [{ Filesystem, Directory }, { Share }] = await Promise.all([
          import('@capacitor/filesystem'),
          import('@capacitor/share'),
        ]);
        const base64Data = dataUrl.split(',')[1] ?? '';
        const written = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: Directory.Cache,
        });
        await Share.share({
          title: this.design.title,
          text: '《微光拾遗 · Drifting Glow》旅途明信片',
          url: written.uri,
          dialogTitle: '保存或分享明信片',
        });
        return;
      } catch {
        // 若用户取消分享或插件异常，静默降级不报错
        return;
      }
    }

    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
  }
}
