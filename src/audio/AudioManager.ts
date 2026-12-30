/**
 * 极简 Web Audio API 氛围混音与拟音合成器
 * 在无外部音频资源时，使用 OscillatorNode / BiquadFilterNode 实时合成温柔水彩声景。
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private lanternHumGain: GainNode | null = null;
  private muted = false;
  private started = false;
  private suspendedByBackground = false;
  private autoUnlockBound = false;
  private chimeLoopTimer: number | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainEnabled = false;
  private indoorMode = false;
  private rainIntensity = 1;

  get isMuted(): boolean {
    return this.muted;
  }

  /** 在 window 绑定首次 pointerdown / keydown 自动解锁音频上下文并淡入环境音 */
  bindAutoUnlock(): void {
    if (this.autoUnlockBound || typeof window === 'undefined') return;
    this.autoUnlockBound = true;

    const onFirstGesture = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', onFirstGesture, true);
        window.removeEventListener('keydown', onFirstGesture, true);
      }
    };

    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
  }

  /** 必须在首次用户手势后调用，唤醒 AudioContext 并淡入春风与轻柔风铃 */
  unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
    } catch {
      return;
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    if (!this.muted) {
      this.masterGain.gain.exponentialRampToValueAtTime(0.78, this.ctx.currentTime + 1.2);
    }
    this.masterGain.connect(this.ctx.destination);

    this.startAmbientWind();
    this.startLanternHum();
    this.updateRainMix();
    this.started = true;

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (!this.muted && !this.rainEnabled) {
          this.playAmbientChimePhrase();
        }
      }).catch(() => {});
    } else if (!this.muted && !this.rainEnabled) {
      this.playAmbientChimePhrase();
    }

    this.startAmbientChimeLoop();
  }

  /** App 切入后台或标签页隐藏时挂起音频上下文（仅在运行中挂起） */
  suspendForBackground(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.suspendedByBackground = true;
    void this.ctx.suspend().catch(() => {});
  }

  /** App 回到前台时恢复因后台挂起的音频上下文 */
  resumeFromBackground(): void {
    if (!this.suspendedByBackground || !this.ctx) return;
    this.suspendedByBackground = false;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  toggleMute(): boolean {
    this.unlock();
    this.muted = !this.muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.78, now, 0.08);
    }
    return this.muted;
  }

  setRainAmbience(enabled: boolean): void {
    this.rainEnabled = enabled;
    this.updateRainMix();
  }

  setIndoorMode(indoor: boolean): void {
    this.indoorMode = indoor;
    this.updateRainMix();
  }

  setRainIntensity(intensity: number): void {
    if (!Number.isFinite(intensity)) return;
    this.rainIntensity = Math.max(0, Math.min(1, intensity));
    this.updateRainMix();
  }

  /** A single glass strike, with a random pitch and a quiet inharmonic overtone. */
  playGlassChime(): void {
    const notes = [784, 880, 1046.5, 1174.7, 1318.5];
    const pitch = notes[Math.floor(Math.random() * notes.length)];
    this.playShortTone(pitch, pitch, .046, 1.1, 0);
    this.playShortTone(pitch * 2.63, pitch * 2.6, .009, .37, 0);
  }

  playPuddleStep(): void {
    this.playFilteredNoise(.19, 1180 + Math.random() * 290, .095, 'bandpass');
    this.playShortTone(185, 82, .023, .1, 0);
  }

  playTeaSimmer(): void {
    this.playFilteredNoise(1.9, 600, .065, 'lowpass');
    for (let i = 0; i < 6; i++) {
      const pitch = 235 + Math.random() * 135;
      this.playShortTone(pitch, pitch * .64, .014, .095, i * .24 + Math.random() * .1);
    }
  }

  playBookFlip(): void {
    this.playPageFlip();
  }

  playBookAligned(): void {
    this.playFilteredNoise(.095, 630, .047, 'bandpass');
    this.playShortTone(267, 147, .029, .16, .025);
  }

  playCatPurr(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const voice = ctx.createOscillator();
    const flutter = ctx.createOscillator();
    const excursion = ctx.createGain();
    const vibration = ctx.createGain();
    const envelope = ctx.createGain();
    voice.type = 'triangle';
    voice.frequency.value = 57;
    flutter.frequency.value = 23;
    excursion.gain.value = .46;
    vibration.gain.value = .53;
    envelope.gain.setValueAtTime(.0001, now);
    envelope.gain.linearRampToValueAtTime(.075, now + .24);
    envelope.gain.exponentialRampToValueAtTime(.0001, now + 2.1);
    flutter.connect(excursion).connect(vibration.gain);
    voice.connect(vibration).connect(envelope).connect(this.masterGain);
    voice.start(now);
    flutter.start(now);
    voice.stop(now + 2.1);
    flutter.stop(now + 2.1);
  }

  /** 调整风灯微嗡音量（举灯或拖拽靠近石碑时增强） */
  setLanternHumIntensity(intensity: number): void {
    if (!this.ctx || !this.lanternHumGain) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    this.lanternHumGain.gain.setTargetAtTime(clamped * 0.065, now, 0.12);
  }

  /** 柔和脚步声 */
  playStep(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.055);

    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** 邮亭风铃清响 */
  playWindChime(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const notes = [1046.5, 1318.5, 1567.98, 2093.0];
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.095;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08 / (1 + idx * 0.2), t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 1.4);
    });
  }

  /** 小云雀清啼 */
  playSkylarkChirp(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    [0, 0.16].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + offset;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 1580 : 1820, t);
      osc.frequency.exponentialRampToValueAtTime(i === 0 ? 2280 : 2540, t + 0.07);
      osc.frequency.exponentialRampToValueAtTime(1750, t + 0.14);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.07, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  /** 木算盘拨珠清脆木击声（嗒，嗒嗒） */
  playAbacusClick(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    [0, 0.14, 0.24].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + offset;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + idx * 65, t);
      osc.frequency.exponentialRampToValueAtTime(190, t + 0.045);

      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.06);
    });
  }

  /** 翻页 / 手账轻响 */
  playPageFlip(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  /** 石碑星纹显影光辉 */
  playLanternReveal(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const freqs = [392.0, 493.88, 587.33, 783.99, 987.77];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.08;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.07, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 1.55);
    });
  }

  /** 路牌转动与归位和弦 */
  playSignpostTurn(aligned: boolean): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    // 木质拨动声
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(240, now);
    clickOsc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
    clickGain.gain.setValueAtTime(0.08, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    clickOsc.connect(clickGain);
    clickGain.connect(this.masterGain);
    clickOsc.start(now);
    clickOsc.stop(now + 0.1);

    if (aligned) {
      const chord = [523.25, 659.25, 783.99];
      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + 0.04 + idx * 0.05;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.065, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        osc.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 1.15);
      });
    }
  }

  /** 三座路牌全部归位：微光云桥共鸣和弦 */
  playBridgeResonance(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    // 温暖的 Cmaj9 铺底共鸣
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.09;

      osc.type = idx < 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075 / (1 + idx * 0.12), t + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 2.9);
    });
  }

  /** 第三幕：机械翻牌时刻表清脆咔嗒声 */
  playSplitFlap(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [0, 0.045].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + offset;
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 480 : 320, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.032);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.042);
    });
  }

  /** 第三幕：黄铜打孔机“咔嚓”金属脆响 */
  playTicketPunch(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.055);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** 第三幕：老式站台黄铜广播报时和弦 */
  playBroadcastChime(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.18;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  /** 第三幕：双面黄铜老挂钟 3 声温润报时 */
  playClockChime(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [0, 0.42, 0.84].forEach((offset, idx) => {
      const t = now + offset;
      const base = idx === 2 ? 440 : 392;
      [base, base * 2.01].forEach((freq, h) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(h === 0 ? 0.09 : 0.03, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        osc.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 1.55);
      });
    });
  }

  /** 第三幕：信号塔黄铜道岔拉杆厚重机械落位声 */
  playLeverPull(reset = false): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(reset ? 260 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(reset ? 130 : 72, now + 0.14);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** 第三幕：老式黄铜发报机“嘀—嗒—”摩尔斯电码 */
  playMorseBeep(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const pattern = [
      { start: 0, dur: 0.07 },
      { start: 0.12, dur: 0.18 },
      { start: 0.36, dur: 0.07 },
    ];
    for (const p of pattern) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + p.start;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + p.dur + 0.02);
    }
  }

  /** 第三幕：云端晚班蒸汽列车悠远汽笛声 */
  playTrainWhistle(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const freqs = [311.13, 392.0, 466.16]; // 温暖的 Eb 大三和弦汽笛
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.985, now);
      osc.frequency.linearRampToValueAtTime(freq, now + 0.25);
      osc.frequency.linearRampToValueAtTime(freq * 0.992, now + 2.1);

      filter.type = 'lowpass';
      filter.frequency.value = 950;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065 / (1 + idx * 0.25), now + 0.28);
      gain.gain.setValueAtTime(0.055 / (1 + idx * 0.25), now + 1.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 2.5);
    });
  }

  /** 第四幕：钢片琴星光单音（用于折射镜、连星与月相石盘） */
  playCelestaNote(step = 0): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const freq = scale[((step % scale.length) + scale.length) % scale.length];
    const now = ctx.currentTime;
    [freq, freq * 2].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.08 : 0.025, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  }

  /** 第四幕：复古月光八音盒星空旋律 */
  playMusicBoxMelody(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const notes = [659.25, 783.99, 1046.5, 987.77, 783.99, 880.0, 659.25, 523.25];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const t = now + i * 0.24;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.072, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }

  /** 第四幕：石廊小猫头鹰轻柔“咕咕”声 */
  playOwlHoot(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [
      { start: 0, dur: 0.22, f0: 460, f1: 370 },
      { start: 0.3, dur: 0.32, f0: 440, f1: 340 },
    ].forEach(h => {
      const t = now + h.start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(h.f0, t);
      osc.frequency.exponentialRampToValueAtTime(h.f1, t + h.dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + h.dur + 0.04);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + h.dur + 0.06);
    });
  }

  /** 第四幕：流星划过许愿星芒音效 */
  playMeteorWish(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [1318.5, 1567.98, 2093.0].forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 1.15);
    });
  }

  /** 第四幕：黄铜浑天仪星环转动卡扣声 */
  playArmillaryClick(aligned: boolean): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.07);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);

    if (aligned) {
      this.playCelestaNote(5);
    }
  }

  /** 第四幕：浑天仪三环咬合空灵天体星轨共鸣 */
  playArmillaryResonance(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const chord = [220.0, 329.63, 440.0, 554.37, 659.25, 880.0, 1108.73];
    chord.forEach((freq, idx) => {
      const t = now + idx * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.07 / (1 + idx * 0.14), t + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.0);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 3.1);
    });
  }

  /** 终幕：琉璃风铃单音（五声音阶：index 0..4 × level 0..2） */
  playChimeNote(chimeIndex: number, level: number): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0];
    const base = pentatonic[Math.abs(chimeIndex) % pentatonic.length];
    const mult = level === 0 ? 0.75 : level === 1 ? 1 : 1.25;
    const freq = base * mult;
    const now = ctx.currentTime;
    [freq, freq * 2.02].forEach((f, h) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(h === 0 ? 0.085 : 0.025, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (h === 0 ? 1.55 : 0.85));
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.6);
    });
  }

  /** 终幕：五音风铃齐鸣和弦（晨雾散开） */
  playChimeChord(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 880.0, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.85);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 1.9);
    });
  }

  /** 终幕：四季彩窗玻璃环清脆卡合声 */
  playGlassRingClick(aligned: boolean): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(aligned ? 1174.66 : 698.46, now);
    osc.frequency.exponentialRampToValueAtTime(aligned ? 1567.98 : 523.25, now + 0.12);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  /** 终幕：浇水绽放与晨风小纸风车轻柔风声 */
  playPinwheelWhoosh(): void {
    this.playFilteredNoise(0.55, 1650, 0.065, 'bandpass');
  }

  playWateringBloom(): void {
    this.playFilteredNoise(0.75, 2200, 0.06, 'bandpass');
    window.setTimeout(() => this.playChimeNote(3, 1), 160);
    window.setTimeout(() => this.playChimeNote(4, 2), 340);
  }

  /** 终幕：钟亭铜钟悠扬轻鸣 */
  playBellToll(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [293.66, 440.0, 587.33, 880.0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.085 / (1 + i * 0.55), now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2 - i * 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 3.3);
    });
  }

  /** 终幕：破晓微光终曲（灯塔点亮与尾声独白） */
  playDawnFinaleTheme(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const melody = [
      { t: 0.0, f: 523.25 },
      { t: 0.45, f: 659.25 },
      { t: 0.9, f: 783.99 },
      { t: 1.45, f: 1046.5 },
      { t: 2.05, f: 880.0 },
      { t: 2.55, f: 783.99 },
      { t: 3.15, f: 659.25 },
      { t: 3.75, f: 1046.5 },
    ];
    melody.forEach(({ t, f }) => {
      const start = now + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.068, start + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.1);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 2.2);
    });
  }

  /** 手账中播放声音标本 */
  playSpecimen(entryId: string): void {
    this.unlock();
    switch (entryId) {
      case 'act5_sound_chimes':
        this.playChimeChord();
        break;
      case 'act5_sound_dawn':
        this.playBellToll();
        window.setTimeout(() => this.playDawnFinaleTheme(), 350);
        break;
      case 'act4_sound_musicbox':
        this.playMusicBoxMelody();
        break;
      case 'act4_sound_armillary':
        this.playArmillaryResonance();
        break;
      case 'act3_sound_flap':
        this.playSplitFlap();
        window.setTimeout(() => this.playSplitFlap(), 120);
        window.setTimeout(() => this.playSplitFlap(), 240);
        break;
      case 'act3_sound_whistle':
        this.playTrainWhistle();
        break;
      case 'act2_sound_roof_rain':
        this.playFilteredNoise(2.2, 2900, .13, 'lowpass');
        break;
      case 'act2_sound_tea_stove':
        this.playTeaSimmer();
        break;
      case 'sound_skylark':
        this.playSkylarkChirp();
        break;
      case 'sound_chime':
        this.playWindChime();
        break;
      case 'sound_bridge_chord':
        this.playBridgeResonance();
        break;
      default:
        this.playMeadowBreezePreview();
        break;
    }
  }

  private playMeadowBreezePreview(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 1.4);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.5;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.linearRampToValueAtTime(640, now + 0.7);
    filter.frequency.linearRampToValueAtTime(340, now + 1.4);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  private ensureReady(): AudioContext | null {
    if (!this.started) {
      this.unlock();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private updateRainMix(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    if (this.rainEnabled && !this.rainGain) {
      const source = this.createRainNoise(ctx, 4);
      source.loop = true;
      this.rainFilter = ctx.createBiquadFilter();
      this.rainFilter.type = 'lowpass';
      this.rainFilter.Q.value = .65;
      this.rainFilter.frequency.value = this.indoorMode ? 710 : 4200;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      source.connect(this.rainFilter).connect(this.rainGain).connect(this.masterGain);
      source.start();
    }
    const now = ctx.currentTime;
    this.rainFilter?.frequency.setTargetAtTime(this.indoorMode ? 710 : 4200, now, .28);
    this.rainGain?.gain.setTargetAtTime(this.rainEnabled ? this.rainIntensity * (this.indoorMode ? .16 : .3) : 0, now, .4);
    if (this.rainGain && this.windGain) {
      this.windGain.gain.cancelScheduledValues(now);
      this.windGain.gain.setTargetAtTime(this.rainEnabled ? .025 : .14, now, .4);
    }
  }

  private createRainNoise(ctx: AudioContext, seconds: number): AudioBufferSourceNode {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      previous = previous * .7 + white * .3;
      samples[i] = previous * .7 + white * .3;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  private playFilteredNoise(seconds: number, cutoff: number, level: number, type: BiquadFilterType): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const source = this.createRainNoise(ctx, seconds);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + Math.min(.14, seconds * .18));
    gain.gain.exponentialRampToValueAtTime(.0001, now + seconds);
    source.connect(filter).connect(gain).connect(this.masterGain);
    source.start(now);
  }

  private playShortTone(from: number, to: number, level: number, seconds: number, delay: number): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const start = ctx.currentTime + delay;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + seconds);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.linearRampToValueAtTime(level, start + .014);
    gain.gain.exponentialRampToValueAtTime(.0001, start + seconds);
    tone.connect(gain).connect(this.masterGain);
    tone.start(start);
    tone.stop(start + seconds);
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.masterGain) return;

    const duration = 4;
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 580;
    filter.Q.value = 0.7;

    // 缓慢起伏的春风风速 LFO
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 210;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    this.windGain = this.ctx.createGain();
    this.windGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    this.windGain.gain.linearRampToValueAtTime(0.14, this.ctx.currentTime + 1.6);

    noise.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    noise.start();
    lfo.start();
  }

  /** 稀疏温柔的春风风铃背景音循环 */
  private startAmbientChimeLoop(): void {
    if (this.chimeLoopTimer !== null) return;
    const scheduleNext = () => {
      const delay = 6500 + Math.random() * 5500;
      this.chimeLoopTimer = window.setTimeout(() => {
        if (!this.rainEnabled && !this.muted && this.ctx && this.ctx.state === 'running') {
          this.playAmbientChimePhrase();
        }
        scheduleNext();
      }, delay);
    };
    scheduleNext();
  }

  private playAmbientChimePhrase(): void {
    if (!this.ctx || !this.masterGain) return;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const now = this.ctx.currentTime;
    const count = 2 + Math.floor(Math.random() * 2);

    for (let i = 0; i < count; i++) {
      const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
      const t = now + i * (0.28 + Math.random() * 0.22);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 2.2);
    }
  }

  private startLanternHum(): void {
    if (!this.ctx || !this.masterGain) return;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.value = 220;
    osc2.frequency.value = 330;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;

    this.lanternHumGain = this.ctx.createGain();
    this.lanternHumGain.gain.value = 0.012;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(this.lanternHumGain);
    this.lanternHumGain.connect(this.masterGain);

    osc1.start();
    osc2.start();
  }
}
