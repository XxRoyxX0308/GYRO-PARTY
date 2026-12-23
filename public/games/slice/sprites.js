/*
 * 程式繪製的水果圖（不需要任何圖檔）
 * 每種水果產生： whole（完整外皮）、cross（切面）、splats（果汁噴濺）
 * 精靈圖大小 SZ，水果半徑 R（繪製時以 R 為基準縮放）
 */
(function () {
  'use strict';

  const SZ = 320;
  const R = 125;
  const TAU = Math.PI * 2;

  function mk(size = SZ) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.translate(size / 2, size / 2);
    return [c, g];
  }

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function radial(g, r, stops, ox = -0.35, oy = -0.4) {
    const gr = g.createRadialGradient(r * ox, r * oy, r * 0.05, 0, 0, r * 1.08);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    return gr;
  }

  function gloss(g, r, a = 0.55) {
    g.save();
    g.globalAlpha = a;
    const gr = g.createRadialGradient(-r * 0.36, -r * 0.42, 0, -r * 0.36, -r * 0.42, r * 0.42);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(-r * 0.34, -r * 0.4, r * 0.34, r * 0.22, -0.65, 0, TAU);
    g.fill();
    g.restore();
  }

  function rimShade(g, r, a = 0.45) {
    const gr = g.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.05);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, `rgba(0,0,0,${a})`);
    g.fillStyle = gr;
    g.fill();
  }

  function leaf(g, x, y, len, ang, col = '#3fae3a', dark = '#2a7d27') {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.5, -len * 0.42, len, 0);
    g.quadraticCurveTo(len * 0.5, len * 0.42, 0, 0);
    const gr = g.createLinearGradient(0, -len * 0.3, 0, len * 0.3);
    gr.addColorStop(0, col);
    gr.addColorStop(1, dark);
    g.fillStyle = gr;
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = len * 0.04;
    g.beginPath();
    g.moveTo(len * 0.05, 0);
    g.lineTo(len * 0.9, 0);
    g.stroke();
    g.restore();
  }

  function stem(g, x, y, len, ang, w = 8) {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.strokeStyle = '#5b3a1e';
    g.lineCap = 'round';
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.2, -len * 0.5, len * 0.05, -len);
    g.stroke();
    g.restore();
  }

  function dots(g, r, n, color, size, seed, inside = 0.95) {
    const rnd = rng(seed);
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd()) * r * inside;
      g.beginPath();
      g.arc(Math.cos(a) * d, Math.sin(a) * d, size * (0.5 + rnd()), 0, TAU);
      g.fill();
    }
  }

  function segments(g, r, n, fill, light, line, center) {
    // 柑橘類切面
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + 0.06;
      const a1 = ((i + 1) / n) * TAU - 0.06;
      g.beginPath();
      g.moveTo(Math.cos((a0 + a1) / 2) * r * 0.12, Math.sin((a0 + a1) / 2) * r * 0.12);
      g.arc(0, 0, r, a0, a1);
      g.closePath();
      const gr = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      gr.addColorStop(0, light);
      gr.addColorStop(1, fill);
      g.fillStyle = gr;
      g.fill();
    }
    // 果肉紋理
    const rnd = rng(n * 77);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i < n * 5; i++) {
      const a = rnd() * TAU;
      const d0 = r * (0.25 + rnd() * 0.3);
      const d1 = d0 + r * (0.15 + rnd() * 0.3);
      g.beginPath();
      g.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      g.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      g.stroke();
    }
    g.fillStyle = center;
    g.beginPath();
    g.arc(0, 0, r * 0.1, 0, TAU);
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * r * 0.1, Math.sin(a) * r * 0.1);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      g.stroke();
    }
  }

  function seed(g, x, y, ang, len, col = '#1b1b1b') {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(-len * 0.5, 0);
    g.quadraticCurveTo(0, -len * 0.38, len * 0.5, 0);
    g.quadraticCurveTo(0, len * 0.38, -len * 0.5, 0);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(-len * 0.1, -len * 0.08, len * 0.15, len * 0.06, 0, 0, TAU);
    g.fill();
    g.restore();
  }

  /* ------------------------------------------------------------------ */
  /* 各種水果                                                             */
  /* ------------------------------------------------------------------ */

  const DEFS = {
    watermelon: {
      size: 1.32,
      juice: '#ff2d4a',
      flesh: '#ff3b55',
      pts: 1,
      whole(g, r) {
        const rx = r * 1.1, ry = r * 0.9;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#7fd66a'], [0.5, '#3f9e3a'], [1, '#1f5e22']]);
        g.fill();
        g.save();
        g.clip();
        g.strokeStyle = 'rgba(16,64,20,0.85)';
        g.lineWidth = r * 0.14;
        g.lineCap = 'round';
        for (let i = -3; i <= 3; i++) {
          const x0 = (i / 3.4) * rx;
          g.beginPath();
          for (let k = 0; k <= 24; k++) {
            const y = -ry + (k / 24) * 2 * ry;
            const bulge = Math.sqrt(Math.max(0, 1 - (y / ry) ** 2));
            const x = x0 * bulge + Math.sin(k * 1.3 + i) * r * 0.04;
            if (k === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.stroke();
        }
        g.restore();
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, TAU);
        rimShade(g, r, 0.5);
        gloss(g, r, 0.45);
      },
      cross(g, r) {
        const rx = r * 1.1, ry = r * 0.9;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, TAU);
        g.fillStyle = '#2b7a2b';
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, rx * 0.93, ry * 0.91, 0, 0, TAU);
        g.fillStyle = '#e9f7c9';
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, rx * 0.84, ry * 0.8, 0, 0, TAU);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx * 0.84);
        gr.addColorStop(0, '#ff6f7c');
        gr.addColorStop(0.75, '#ff2f4c');
        gr.addColorStop(1, '#e8203e');
        g.fillStyle = gr;
        g.fill();
        const rnd = rng(11);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + rnd() * 0.2;
          const d = 0.5 + rnd() * 0.12;
          seed(g, Math.cos(a) * rx * d, Math.sin(a) * ry * d, a, r * 0.12);
        }
      },
    },

    orange: {
      size: 1.0,
      juice: '#ff9f1c',
      pts: 1,
      whole(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.96, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#ffc766'], [0.55, '#ff9417'], [1, '#c85a07']]);
        g.fill();
        g.save();
        g.clip();
        dots(g, r, 260, 'rgba(190,90,0,0.22)', 1.6, 3);
        dots(g, r, 120, 'rgba(255,220,150,0.25)', 1.3, 9);
        g.restore();
        g.beginPath();
        g.arc(0, 0, r * 0.96, 0, TAU);
        rimShade(g, r, 0.35);
        gloss(g, r, 0.5);
        // 蒂頭
        g.fillStyle = '#5c7a1e';
        g.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU - Math.PI / 2;
          g.lineTo(Math.cos(a) * r * 0.1, -r * 0.8 + Math.sin(a) * r * 0.1);
          g.lineTo(Math.cos(a + 0.6) * r * 0.04, -r * 0.8 + Math.sin(a + 0.6) * r * 0.04);
        }
        g.fill();
        leaf(g, r * 0.03, -r * 0.82, r * 0.5, -0.5);
      },
      cross(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.96, 0, TAU);
        g.fillStyle = '#ff8c1a';
        g.fill();
        g.beginPath();
        g.arc(0, 0, r * 0.88, 0, TAU);
        g.fillStyle = '#fff0cc';
        g.fill();
        segments(g, r * 0.82, 10, '#ff9420', '#ffc46b', '#fff0cc', '#fff6dd');
      },
    },

    apple: {
      size: 0.98,
      juice: '#fff1b8',
      pts: 1,
      path(g, r) {
        g.beginPath();
        g.moveTo(0, -r * 0.6);
        g.bezierCurveTo(r * 0.35, -r * 1.0, r * 1.05, -r * 0.85, r * 1.0, -r * 0.08);
        g.bezierCurveTo(r * 0.98, r * 0.6, r * 0.55, r * 1.0, r * 0.22, r * 0.94);
        g.bezierCurveTo(r * 0.1, r * 0.9, -r * 0.1, r * 0.9, -r * 0.22, r * 0.94);
        g.bezierCurveTo(-r * 0.55, r * 1.0, -r * 0.98, r * 0.6, -r * 1.0, -r * 0.08);
        g.bezierCurveTo(-r * 1.05, -r * 0.85, -r * 0.35, -r * 1.0, 0, -r * 0.6);
        g.closePath();
      },
      whole(g, r) {
        this.path(g, r);
        g.fillStyle = radial(g, r, [[0, '#ff7a7a'], [0.5, '#e3182f'], [1, '#7d0a17']]);
        g.fill();
        g.save();
        g.clip();
        const rnd = rng(5);
        g.strokeStyle = 'rgba(255,210,120,0.18)';
        g.lineWidth = 2;
        for (let i = 0; i < 40; i++) {
          const x = (rnd() - 0.5) * 2 * r;
          g.beginPath();
          g.moveTo(x, -r * 0.6);
          g.quadraticCurveTo(x * 1.1, 0, x * 0.8, r * 0.9);
          g.stroke();
        }
        g.restore();
        this.path(g, r);
        rimShade(g, r, 0.35);
        gloss(g, r, 0.6);
        stem(g, 0, -r * 0.6, r * 0.4, 0.25, r * 0.07);
        leaf(g, r * 0.05, -r * 0.78, r * 0.48, -0.35);
      },
      cross(g, r) {
        this.path(g, r);
        g.fillStyle = '#d4162c';
        g.fill();
        g.save();
        g.scale(0.9, 0.9);
        this.path(g, r);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
        gr.addColorStop(0, '#fff8de');
        gr.addColorStop(1, '#f6e3a8');
        g.fillStyle = gr;
        g.fill();
        g.restore();
        // 果核
        g.fillStyle = 'rgba(214,190,120,0.6)';
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU - Math.PI / 2;
          const d = i % 2 ? r * 0.12 : r * 0.32;
          g.lineTo(Math.cos(a) * d, Math.sin(a) * d + r * 0.08);
        }
        g.closePath();
        g.fill();
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU - Math.PI / 2;
          seed(g, Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2 + r * 0.08, a, r * 0.13, '#5a3416');
        }
      },
    },

    kiwi: {
      size: 0.86,
      juice: '#8fd14f',
      pts: 1,
      whole(g, r) {
        g.beginPath();
        g.ellipse(0, 0, r * 1.0, r * 0.84, 0.2, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#b58a5c'], [0.55, '#86592f'], [1, '#4a2f17']]);
        g.fill();
        g.save();
        g.clip();
        const rnd = rng(21);
        for (let i = 0; i < 500; i++) {
          const a = rnd() * TAU;
          const d = Math.sqrt(rnd()) * r;
          const x = Math.cos(a) * d, y = Math.sin(a) * d;
          const l = 3 + rnd() * 4;
          const aa = rnd() * TAU;
          g.strokeStyle = rnd() < 0.5 ? 'rgba(60,35,15,0.4)' : 'rgba(210,170,120,0.3)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(aa) * l, y + Math.sin(aa) * l);
          g.stroke();
        }
        g.restore();
        g.beginPath();
        g.ellipse(0, 0, r * 1.0, r * 0.84, 0.2, 0, TAU);
        rimShade(g, r, 0.4);
        gloss(g, r, 0.2);
      },
      cross(g, r) {
        g.beginPath();
        g.ellipse(0, 0, r * 1.0, r * 0.84, 0.2, 0, TAU);
        g.fillStyle = '#6b4a28';
        g.fill();
        g.save();
        g.rotate(0.2);
        g.beginPath();
        g.ellipse(0, 0, r * 0.94, r * 0.78, 0, 0, TAU);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
        gr.addColorStop(0, '#d8f08a');
        gr.addColorStop(0.35, '#9fd640');
        gr.addColorStop(1, '#5d9f1f');
        g.fillStyle = gr;
        g.fill();
        const rnd = rng(31);
        g.strokeStyle = 'rgba(235,255,180,0.35)';
        g.lineWidth = 2;
        for (let i = 0; i < 46; i++) {
          const a = (i / 46) * TAU;
          g.beginPath();
          g.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.25);
          g.lineTo(Math.cos(a) * r * (0.75 + rnd() * 0.15), Math.sin(a) * r * (0.62 + rnd() * 0.12));
          g.stroke();
        }
        for (let i = 0; i < 34; i++) {
          const a = (i / 34) * TAU + rnd() * 0.1;
          const d = 0.36 + rnd() * 0.08;
          seed(g, Math.cos(a) * r * d, Math.sin(a) * r * d * 0.83, a, r * 0.08, '#1a1208');
        }
        g.beginPath();
        g.ellipse(0, 0, r * 0.22, r * 0.16, 0, 0, TAU);
        g.fillStyle = '#f6fbe0';
        g.fill();
        g.restore();
      },
    },

    lemon: {
      size: 0.92,
      juice: '#ffe14d',
      pts: 1,
      path(g, r) {
        g.beginPath();
        g.moveTo(-r * 1.1, 0);
        g.bezierCurveTo(-r * 0.95, -r * 0.2, -r * 0.8, -r * 0.82, 0, -r * 0.8);
        g.bezierCurveTo(r * 0.8, -r * 0.82, r * 0.95, -r * 0.2, r * 1.1, 0);
        g.bezierCurveTo(r * 0.95, r * 0.2, r * 0.8, r * 0.82, 0, r * 0.8);
        g.bezierCurveTo(-r * 0.8, r * 0.82, -r * 0.95, r * 0.2, -r * 1.1, 0);
        g.closePath();
      },
      whole(g, r) {
        g.rotate(-0.35);
        this.path(g, r);
        g.fillStyle = radial(g, r, [[0, '#fff59a'], [0.5, '#ffd81a'], [1, '#b89300']]);
        g.fill();
        g.save();
        g.clip();
        dots(g, r, 200, 'rgba(170,130,0,0.2)', 1.5, 41);
        g.restore();
        this.path(g, r);
        rimShade(g, r, 0.3);
        gloss(g, r, 0.55);
      },
      cross(g, r) {
        g.beginPath();
        g.ellipse(0, 0, r * 0.86, r * 0.8, 0, 0, TAU);
        g.fillStyle = '#ffd60a';
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, r * 0.79, r * 0.73, 0, 0, TAU);
        g.fillStyle = '#fffbe0';
        g.fill();
        g.save();
        g.scale(1, 0.93);
        segments(g, r * 0.73, 9, '#ffe23a', '#fff4a6', '#fffbe0', '#fffef0');
        g.restore();
      },
    },

    peach: {
      size: 0.96,
      juice: '#ffb15c',
      pts: 1,
      whole(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        const gr = g.createLinearGradient(-r, -r, r, r);
        gr.addColorStop(0, '#ffd88a');
        gr.addColorStop(0.45, '#ffa06a');
        gr.addColorStop(1, '#d8384a');
        g.fillStyle = gr;
        g.fill();
        g.save();
        g.clip();
        g.globalAlpha = 0.5;
        g.fillStyle = radial(g, r, [[0, 'rgba(255,240,200,0.6)'], [1, 'rgba(160,20,40,0.6)']], -0.5, -0.5);
        g.fillRect(-r, -r, 2 * r, 2 * r);
        g.globalAlpha = 1;
        g.strokeStyle = 'rgba(150,30,40,0.45)';
        g.lineWidth = r * 0.05;
        g.beginPath();
        g.moveTo(-r * 0.05, -r * 0.92);
        g.bezierCurveTo(-r * 0.45, -r * 0.3, -r * 0.35, r * 0.4, -r * 0.05, r * 0.95);
        g.stroke();
        g.restore();
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        rimShade(g, r, 0.3);
        gloss(g, r, 0.28);
        stem(g, 0, -r * 0.88, r * 0.2, 0.2, r * 0.06);
        leaf(g, r * 0.02, -r * 0.9, r * 0.55, -0.6);
      },
      cross(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        g.fillStyle = '#ff7b5c';
        g.fill();
        g.beginPath();
        g.arc(0, 0, r * 0.88, 0, TAU);
        const gr = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 0.9);
        gr.addColorStop(0, '#ff9a4a');
        gr.addColorStop(0.35, '#ffc05a');
        gr.addColorStop(1, '#ffd77a');
        g.fillStyle = gr;
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, r * 0.34, r * 0.42, 0, 0, TAU);
        g.fillStyle = '#8a3c1c';
        g.fill();
        g.strokeStyle = 'rgba(40,10,0,0.5)';
        g.lineWidth = 3;
        for (let i = 0; i < 7; i++) {
          g.beginPath();
          g.moveTo(-r * 0.22, -r * 0.3 + i * r * 0.1);
          g.quadraticCurveTo(0, -r * 0.26 + i * r * 0.1, r * 0.22, -r * 0.3 + i * r * 0.1);
          g.stroke();
        }
      },
    },

    plum: {
      size: 0.8,
      juice: '#b0265a',
      pts: 1,
      whole(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#c27be8'], [0.5, '#6d1d9c'], [1, '#2a0743']]);
        g.fill();
        g.save();
        g.clip();
        g.globalAlpha = 0.25;
        dots(g, r, 90, 'rgba(230,210,255,0.6)', 2.5, 61);
        g.globalAlpha = 1;
        g.strokeStyle = 'rgba(30,0,40,0.5)';
        g.lineWidth = r * 0.05;
        g.beginPath();
        g.moveTo(r * 0.05, -r * 0.92);
        g.bezierCurveTo(r * 0.4, -r * 0.3, r * 0.35, r * 0.4, r * 0.05, r * 0.95);
        g.stroke();
        g.restore();
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        rimShade(g, r, 0.4);
        gloss(g, r, 0.5);
        stem(g, 0, -r * 0.86, r * 0.28, -0.2, r * 0.06);
      },
      cross(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        g.fillStyle = '#4c0f6e';
        g.fill();
        g.beginPath();
        g.arc(0, 0, r * 0.88, 0, TAU);
        const gr = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 0.9);
        gr.addColorStop(0, '#b8322f');
        gr.addColorStop(0.35, '#f0b13a');
        gr.addColorStop(1, '#f7d86a');
        g.fillStyle = gr;
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, r * 0.25, r * 0.36, 0.2, 0, TAU);
        g.fillStyle = '#7a3a12';
        g.fill();
      },
    },

    coconut: {
      size: 1.08,
      juice: '#ffffff',
      pts: 1,
      whole(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.96, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#a87346'], [0.5, '#6e4423'], [1, '#2d1a0a']]);
        g.fill();
        g.save();
        g.clip();
        const rnd = rng(71);
        for (let i = 0; i < 380; i++) {
          const a = rnd() * TAU;
          const d = Math.sqrt(rnd()) * r;
          const x = Math.cos(a) * d, y = Math.sin(a) * d;
          const l = 6 + rnd() * 12;
          const aa = a + Math.PI / 2 + (rnd() - 0.5) * 0.8;
          g.strokeStyle = rnd() < 0.5 ? 'rgba(30,15,5,0.45)' : 'rgba(200,150,100,0.3)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(aa) * l, y + Math.sin(aa) * l);
          g.stroke();
        }
        g.restore();
        g.beginPath();
        g.arc(0, 0, r * 0.96, 0, TAU);
        rimShade(g, r, 0.4);
        gloss(g, r, 0.2);
        g.fillStyle = '#1c0f05';
        [[-0.16, -0.55], [0.16, -0.55], [0, -0.36]].forEach(([x, y]) => {
          g.beginPath();
          g.ellipse(x * r, y * r, r * 0.07, r * 0.09, 0, 0, TAU);
          g.fill();
        });
      },
      cross(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.96, 0, TAU);
        g.fillStyle = '#4a2c12';
        g.fill();
        g.beginPath();
        g.arc(0, 0, r * 0.86, 0, TAU);
        g.fillStyle = '#fffaf0';
        g.fill();
        g.beginPath();
        g.arc(0, 0, r * 0.62, 0, TAU);
        const gr = g.createRadialGradient(0, -r * 0.1, 0, 0, 0, r * 0.62);
        gr.addColorStop(0, '#f8fbff');
        gr.addColorStop(1, '#d9e4ee');
        g.fillStyle = gr;
        g.fill();
      },
    },

    gold: {
      size: 1.0,
      juice: '#ffd23f',
      pts: 5,
      special: true,
      path(g, r) {
        g.beginPath();
        for (let i = 0; i <= 10; i++) {
          const a = (i / 10) * TAU - Math.PI / 2;
          const d = i % 2 ? r * 0.62 : r * 1.0;
          const x = Math.cos(a) * d, y = Math.sin(a) * d;
          if (i === 0) g.moveTo(x, y);
          else {
            const am = ((i - 0.5) / 10) * TAU - Math.PI / 2;
            const dm = r * 0.86;
            g.quadraticCurveTo(Math.cos(am) * dm, Math.sin(am) * dm, x, y);
          }
        }
        g.closePath();
      },
      whole(g, r) {
        this.path(g, r);
        g.fillStyle = radial(g, r, [[0, '#fff8c4'], [0.45, '#ffd23f'], [1, '#a86b00']]);
        g.fill();
        g.strokeStyle = 'rgba(160,100,0,0.55)';
        g.lineWidth = r * 0.04;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU - Math.PI / 2;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
          g.stroke();
        }
        gloss(g, r, 0.8);
        g.fillStyle = 'rgba(255,255,255,0.9)';
        const sp = (x, y, s) => {
          g.beginPath();
          g.moveTo(x, y - s);
          g.quadraticCurveTo(x, y, x + s, y);
          g.quadraticCurveTo(x, y, x, y + s);
          g.quadraticCurveTo(x, y, x - s, y);
          g.quadraticCurveTo(x, y, x, y - s);
          g.fill();
        };
        sp(r * 0.35, -r * 0.3, r * 0.16);
        sp(-r * 0.3, r * 0.35, r * 0.1);
      },
      cross(g, r) {
        this.path(g, r);
        g.fillStyle = '#e0a800';
        g.fill();
        g.save();
        g.scale(0.86, 0.86);
        this.path(g, r);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
        gr.addColorStop(0, '#fffbe0');
        gr.addColorStop(1, '#ffe066');
        g.fillStyle = gr;
        g.fill();
        g.restore();
        g.save();
        g.scale(0.3, 0.3);
        this.path(g, r);
        g.fillStyle = '#fff6c0';
        g.fill();
        g.restore();
      },
    },

    // 寶箱果：要砍很多下才會打開，裡面有道具
    chest: {
      size: 1.6,
      juice: '#d78bff',
      pts: 0,
      chest: true,
      band(g, r) {
        const gr = g.createLinearGradient(-r, -r, r, r);
        gr.addColorStop(0, '#fff3b0');
        gr.addColorStop(0.35, '#ffcc33');
        gr.addColorStop(0.7, '#c98a00');
        gr.addColorStop(1, '#7a4f00');
        return gr;
      },
      whole(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#f0c4ff'], [0.4, '#a347e0'], [1, '#34094f']]);
        g.fill();
        g.save();
        g.clip();
        // 瓜皮直紋
        g.strokeStyle = 'rgba(60,10,90,0.45)';
        g.lineWidth = r * 0.07;
        for (let i = -3; i <= 3; i++) {
          if (i === 0) continue;
          g.beginPath();
          g.ellipse(0, 0, Math.abs(i) * r * 0.3, r * 0.98, 0, 0, TAU);
          g.stroke();
        }
        // 金色十字封條（往兩側彎，看起來是球面）
        g.fillStyle = this.band(g, r);
        g.beginPath();
        g.ellipse(0, 0, r * 0.2, r * 1.0, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, r * 1.0, r * 0.2, 0, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(90,55,0,0.55)';
        g.lineWidth = r * 0.025;
        g.beginPath();
        g.ellipse(0, 0, r * 0.2, r * 1.0, 0, 0, TAU);
        g.stroke();
        g.beginPath();
        g.ellipse(0, 0, r * 1.0, r * 0.2, 0, 0, TAU);
        g.stroke();
        // 鉚釘
        g.fillStyle = '#fff6c8';
        for (const d of [-0.78, -0.5, 0.5, 0.78]) {
          for (const [x, y] of [[d, 0], [0, d]]) {
            g.beginPath();
            g.arc(x * r, y * r, r * 0.045, 0, TAU);
            g.fill();
          }
        }
        g.restore();
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        rimShade(g, r, 0.35);
        gloss(g, r, 0.45);
        // 中間的鎖牌與問號
        g.beginPath();
        g.arc(0, 0, r * 0.36, 0, TAU);
        g.fillStyle = this.band(g, r * 0.5);
        g.fill();
        g.lineWidth = r * 0.05;
        g.strokeStyle = '#6b4300';
        g.stroke();
        g.font = `900 ${Math.round(r * 0.52)}px "GP Display", "Arial Black", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#5a2a86';
        g.fillText('?', 0, r * 0.03);
      },
      cross(g, r) {
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        g.fillStyle = '#4a1470';
        g.fill();
        g.beginPath();
        g.arc(0, 0, r * 0.82, 0, TAU);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.82);
        gr.addColorStop(0, '#fffbe0');
        gr.addColorStop(0.5, '#ffd84d');
        gr.addColorStop(1, '#e27bff');
        g.fillStyle = gr;
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.9)';
        const rnd = rng(5);
        for (let i = 0; i < 16; i++) {
          const a = rnd() * TAU, d = rnd() * r * 0.7;
          g.beginPath();
          g.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.02 + rnd() * 0.04), 0, TAU);
          g.fill();
        }
      },
    },

    bomb: {
      size: 1.0,
      juice: '#444',
      bomb: true,
      whole(g, r) {
        g.beginPath();
        g.arc(0, r * 0.05, r * 0.88, 0, TAU);
        g.fillStyle = radial(g, r, [[0, '#6b6b78'], [0.4, '#26262e'], [1, '#050507']]);
        g.fill();
        // 警告條紋
        g.save();
        g.clip();
        g.strokeStyle = 'rgba(255,40,60,0.85)';
        g.lineWidth = r * 0.13;
        g.beginPath();
        g.arc(0, r * 0.05, r * 0.56, 0.15 * Math.PI, 0.85 * Math.PI);
        g.stroke();
        g.restore();
        gloss(g, r, 0.55);
        // 金屬蓋
        g.save();
        g.translate(r * 0.42, -r * 0.62);
        g.rotate(0.6);
        const mg = g.createLinearGradient(-r * 0.2, 0, r * 0.2, 0);
        mg.addColorStop(0, '#8d8d99');
        mg.addColorStop(0.5, '#e8e8f0');
        mg.addColorStop(1, '#6b6b78');
        g.fillStyle = mg;
        g.fillRect(-r * 0.2, -r * 0.14, r * 0.4, r * 0.26);
        g.restore();
        // 引信
        g.strokeStyle = '#c9a06a';
        g.lineWidth = r * 0.07;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(r * 0.5, -r * 0.72);
        g.quadraticCurveTo(r * 0.7, -r * 1.05, r * 0.92, -r * 0.92);
        g.stroke();
        // 骷髏標誌（簡化）
        g.fillStyle = 'rgba(255,255,255,0.88)';
        g.beginPath();
        g.arc(0, -r * 0.02, r * 0.26, 0, TAU);
        g.fill();
        g.fillRect(-r * 0.15, r * 0.12, r * 0.3, r * 0.16);
        g.fillStyle = '#111';
        g.beginPath();
        g.arc(-r * 0.1, -r * 0.03, r * 0.075, 0, TAU);
        g.arc(r * 0.1, -r * 0.03, r * 0.075, 0, TAU);
        g.fill();
        g.fillRect(-r * 0.09, r * 0.17, r * 0.04, r * 0.1);
        g.fillRect(r * 0.05, r * 0.17, r * 0.04, r * 0.1);
      },
      cross(g, r) {
        this.whole(g, r);
      },
    },
  };

  function splat(color, seedN) {
    const [c, g] = mk(SZ);
    const rnd = rng(seedN);
    g.fillStyle = color;
    g.beginPath();
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const d = R * (0.45 + rnd() * 0.25);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU;
      const d = R * (0.5 + rnd() * 0.75);
      const s = R * (0.03 + rnd() * 0.09);
      g.beginPath();
      g.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, TAU);
      g.fill();
      if (rnd() < 0.5) {
        // 噴濺拖尾
        g.beginPath();
        g.moveTo(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5);
        g.lineTo(Math.cos(a - 0.04) * d, Math.sin(a - 0.04) * d);
        g.lineTo(Math.cos(a + 0.04) * d, Math.sin(a + 0.04) * d);
        g.fill();
      }
    }
    return c;
  }

  const TYPES = {};
  let si = 1;
  for (const [id, def] of Object.entries(DEFS)) {
    const [wc, wg] = mk();
    def.whole.call(def, wg, R);
    const [cc, cg] = mk();
    def.cross.call(def, cg, R);
    TYPES[id] = {
      id,
      size: def.size,
      juice: def.juice,
      pts: def.pts || 0,
      special: !!def.special,
      bomb: !!def.bomb,
      chest: !!def.chest,
      whole: wc,
      cross: cc,
      splats: def.bomb ? [] : [splat(def.juice, si * 13), splat(def.juice, si * 29)],
    };
    si++;
  }

  window.SPSprites = {
    TYPES,
    FRUITS: ['watermelon', 'orange', 'apple', 'kiwi', 'lemon', 'peach', 'plum', 'coconut'],
    SCALE: SZ / R, // 精靈圖邊長 / 半徑
  };
})();
