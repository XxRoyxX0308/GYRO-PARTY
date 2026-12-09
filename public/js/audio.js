/* Web Audio 合成音效（不需要音檔） */
(function () {
  'use strict';

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let recent = [];

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    master.connect(comp);
    comp.connect(ctx.destination);
    const len = ctx.sampleRate;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  function ok() {
    if (!ctx || ctx.state !== 'running') return false;
    if (document.hidden) return false;
    const now = ctx.currentTime;
    recent = recent.filter((t) => now - t < 0.06);
    if (recent.length > 7) return false; // 同時太多音效就略過
    recent.push(now);
    return true;
  }

  function noise({ dur = 0.2, type = 'bandpass', freq = 2000, to = null, q = 1, gain = 0.5, attack = 0.005, delay = 0 }) {
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  function tone(freq, dur, { type = 'sine', gain = 0.3, to = null, delay = 0, attack = 0.005 } = {}) {
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  const SFX = {
    unlock() {
      init();
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    },
    isOn() {
      return !!ctx && ctx.state === 'running';
    },
    slice() {
      if (!ok()) return;
      const p = 0.85 + Math.random() * 0.3;
      noise({ dur: 0.14, type: 'bandpass', freq: 7000 * p, to: 1400 * p, q: 0.9, gain: 0.45 });
      noise({ dur: 0.16, type: 'lowpass', freq: 900 * p, to: 300, q: 2, gain: 0.5, delay: 0.015 });
    },
    swish() {
      if (!ok()) return;
      noise({ dur: 0.18, type: 'bandpass', freq: 1800, to: 5000, q: 2.5, gain: 0.12 });
    },
    golden() {
      if (!ok()) return;
      [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.35, { type: 'triangle', gain: 0.18, delay: i * 0.05 }));
    },
    bomb() {
      if (!ctx || ctx.state !== 'running') return;
      noise({ dur: 1.1, type: 'lowpass', freq: 1800, to: 80, q: 0.7, gain: 0.95, attack: 0.002 });
      tone(140, 0.8, { type: 'sine', gain: 0.8, to: 30 });
      tone(70, 1.0, { type: 'triangle', gain: 0.5, to: 25 });
    },
    combo(n) {
      if (!ctx || ctx.state !== 'running') return;
      const base = 523;
      const steps = Math.min(n, 7);
      for (let i = 0; i < steps; i++) {
        tone(base * Math.pow(2, (i * 2) / 12) * (1 + i * 0.06), 0.22, { type: 'square', gain: 0.07, delay: i * 0.055 });
      }
      tone(base * 2, 0.5, { type: 'triangle', gain: 0.18, delay: steps * 0.055 });
    },
    tick() {
      if (!ok()) return;
      tone(660, 0.18, { type: 'square', gain: 0.12 });
    },
    go() {
      if (!ok()) return;
      tone(990, 0.45, { type: 'square', gain: 0.14 });
      tone(1320, 0.45, { type: 'triangle', gain: 0.12, delay: 0.02 });
    },
    end() {
      if (!ctx || ctx.state !== 'running') return;
      [784, 659, 523, 392].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.2, delay: i * 0.12 }));
    },
    fanfare() {
      if (!ctx || ctx.state !== 'running') return;
      [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.3, { type: 'square', gain: 0.08, delay: i * 0.11 }));
    },
    join() {
      if (!ok()) return;
      tone(520, 0.12, { type: 'sine', gain: 0.25 });
      tone(780, 0.18, { type: 'sine', gain: 0.25, delay: 0.08 });
    },
    frenzy() {
      if (!ctx || ctx.state !== 'running') return;
      for (let i = 0; i < 6; i++) tone(400 + i * 120, 0.15, { type: 'sawtooth', gain: 0.06, delay: i * 0.06 });
    },

    /* ---- 寶箱果 / 道具 ---- */
    chestAppear() {
      if (!ok()) return;
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, { type: 'triangle', gain: 0.12, delay: i * 0.07 }));
    },
    chestHit(k) {
      // k: 0→1 越接近打開音越高
      if (!ok()) return;
      noise({ dur: 0.09, type: 'bandpass', freq: 2400, to: 900, q: 3, gain: 0.35 });
      tone(330 + k * 500, 0.16, { type: 'square', gain: 0.08 });
      tone(1200 + k * 900, 0.12, { type: 'triangle', gain: 0.07, delay: 0.01 });
    },
    chestOpen() {
      if (!ctx || ctx.state !== 'running') return;
      noise({ dur: 0.5, type: 'highpass', freq: 3000, to: 9000, q: 0.7, gain: 0.25 });
      tone(120, 0.4, { type: 'sine', gain: 0.5, to: 50 });
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.14, delay: 0.05 + i * 0.06 }));
    },
    item() {
      if (!ok()) return;
      [880, 1175, 1760].forEach((f, i) => tone(f, 0.22, { type: 'square', gain: 0.07, delay: i * 0.06 }));
      tone(2349, 0.4, { type: 'triangle', gain: 0.1, delay: 0.18 });
    },
    freeze() {
      if (!ctx || ctx.state !== 'running') return;
      noise({ dur: 0.7, type: 'highpass', freq: 6000, to: 2500, q: 1, gain: 0.25 });
      [2093, 1760, 1568, 1318].forEach((f, i) => tone(f, 0.3, { type: 'sine', gain: 0.1, delay: i * 0.07 }));
    },
    zap() {
      if (!ok()) return;
      noise({ dur: 0.12, type: 'bandpass', freq: 5000, to: 1500, q: 4, gain: 0.3 });
      tone(90, 0.12, { type: 'sawtooth', gain: 0.12, to: 60 });
    },
    block() {
      if (!ok()) return;
      tone(1568, 0.35, { type: 'triangle', gain: 0.18 });
      tone(2093, 0.35, { type: 'sine', gain: 0.12, delay: 0.03 });
    },
    steal() {
      if (!ctx || ctx.state !== 'running') return;
      for (let i = 0; i < 5; i++) tone(1318 + (i % 2) * 400, 0.1, { type: 'square', gain: 0.06, delay: i * 0.07 });
    },
    slow() {
      if (!ctx || ctx.state !== 'running') return;
      tone(600, 0.9, { type: 'sawtooth', gain: 0.08, to: 120 });
      tone(900, 0.9, { type: 'sine', gain: 0.1, to: 180 });
    },
    flip() {
      if (!ctx || ctx.state !== 'running') return;
      for (let i = 0; i < 4; i++) tone(i % 2 ? 500 : 700, 0.12, { type: 'square', gain: 0.07, delay: i * 0.09 });
    },
  };

  // 給其他遊戲自己合成音效用
  SFX.synth = {
    ready: () => !!ctx && ctx.state === 'running',
    ok,
    tone: (...a) => tone(...a),
    noise: (o) => noise(o),
    ctx: () => ctx,
    out: () => master,
  };

  window.SFX = SFX;
})();
