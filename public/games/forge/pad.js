/* 打鐵舖 — 手機控制器
 *
 * 手機直拿、螢幕對著自己，像握著鐵鎚的柄：往後舉起 → 往前往下一揮＝敲一下。
 * 偵測：螢幕法線的仰角 θ（螢幕朝天 = 正）。從最低點往上揮超過門檻，而且揮的速度開始變慢（打到鐵砧停住）
 * 就算一下；力道＝這一揮的最高角速度（有 devicemotion 就用陀螺儀的轉速，比較準）。
 * 淬火：手機頂端朝下（插進水桶）停一下。
 */
import './lang.js';

const { t } = window.I18N;
const R2D = 180 / Math.PI;

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./pad.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const ICONS = { shoe: '🐴', hoe: '🌱', knife: '🔪', sickle: '🌾', axe: '🪓', pick: '⛏️', spear: '🔱', sword: '🗡️', great: '⚔️' };

export function create(api) {
  loadCss();
  api.orient('portrait');
  const root = api.root;
  root.innerHTML = `
  <div class="fgp" id="fgp">
    ${api.headerHTML()}
    <div class="fgp-cue" id="fgp-cue">
      <div class="fgp-cue-t" id="fgp-cue-t"></div>
      <div class="fgp-cue-s" id="fgp-cue-s"></div>
      <div class="fgp-notes hidden" id="fgp-notes"><div class="fgp-lane" id="fgp-lane"></div><i class="fgp-ph" id="fgp-ph"></i></div>
    </div>
    <div class="fgp-fb" id="fgp-fb"><b id="fgp-q"></b><span id="fgp-combo"></span></div>
    <div class="fgp-pad" id="fgp-pad">
      <svg class="fgp-gauge" viewBox="0 0 220 132" aria-hidden="true">
        <path class="zone" id="fgp-zone" d=""></path>
        <g id="fgp-phone">
          <rect x="102" y="40" width="16" height="84" rx="5" class="ph"></rect>
          <rect x="104" y="46" width="4" height="72" rx="2" class="scr"></rect>
          <rect x="88" y="20" width="44" height="22" rx="4" class="hd"></rect>
        </g>
        <circle cx="110" cy="124" r="6" class="pv"></circle>
        <text x="14" y="44" class="lb">🙂</text>
        <text x="186" y="44" class="lb">📺</text>
      </svg>
      <div class="fgp-arrow" id="fgp-arrow"></div>
      <div class="fgp-pow">
        <span>${t('fg.p.strength')}</span>
        <div class="fgp-powbar"><i id="fgp-pow"></i><b></b></div>
        <em id="fgp-powl"></em>
      </div>
      <div class="fgp-count" id="fgp-count"></div>
    </div>
    <div class="fgp-piece hidden" id="fgp-piece">
      <span class="ic" id="fgp-it"></span>
      <div class="fgp-cr"><small>${t('fg.p.crack')}</small><div class="bar"><i id="fgp-cr"></i></div></div>
      <b id="fgp-coins"></b>
    </div>
    <div class="fgp-actions" id="fgp-actions">
      <button id="fgp-start" class="big-btn">${t('common.start')}</button>
      <button id="fgp-next" class="big-btn hidden">${t('fg.res.next')}</button>
      <button id="fgp-hub" class="fgp-ghost">← ${t('common.switchGame')}</button>
    </div>
    <details class="fgp-settings" id="fgp-settings">
      <summary>⚙️ ${t('common.settings')}</summary>
      <label class="row">${t('common.sens')}
        <input type="range" id="fgp-sens" min="1" max="10" step="1">
        <span id="fgp-sens-v"></span>
      </label>
      <div class="row tip">${t('fg.p.sensTip')}</div>
      <label class="row">${t('fg.p.heavyThr')}
        <input type="range" id="fgp-hv" min="1" max="10" step="1">
        <span id="fgp-hv-v"></span>
      </label>
      <div class="row tip">${t('fg.p.heavyTip')}</div>
      <label class="row"><input type="checkbox" id="fgp-bvib"> ${t('fg.p.beatVib')}</label>
      <label class="row"><input type="checkbox" id="fgp-vib"> ${t('pad.vib')}</label>
      <div class="row dbg" id="fgp-dbg"></div>
    </details>
  </div>`;
  const $ = (id) => root.querySelector('#' + id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const nowMs = () => performance.now();

  const S = {
    sens: Number(localStorage.getItem('gp-forge-sens')) || 6,
    heavy: Number(localStorage.getItem('gp-forge-heavy')) || 5,
    beatVib: localStorage.getItem('gp-forge-bvib') !== '0',
  };
  let phase = 'lobby';
  let bar = { k: '', it: '', notes: [], dur: 0, t0: 0, blind: 0, P: 0, ph: -1 };
  let combo = 0, strikes = 0;
  let resultText = '', cleared = false;
  const timers = [];

  /* ---------------- 揮鎚偵測 ---------------- */
  const swingDeg = () => 44 - 2.8 * (clamp(S.sens, 1, 10) - 1);
  const thrK = () => 0.6 + 0.11 * (clamp(S.heavy, 1, 10) - 1);
  const THR_RR = 700; // 重擊門檻：陀螺儀轉速（度/秒）
  const THR_ORI = 520; // 重擊門檻：從角度變化算出來的轉速
  let th = null, lastT = 0, w = 0;
  let mode = 'ready', lo = 999, hi = -999, peak = 0, rrPeak = 0, swingT = 0, lastFire = 0;
  let haveRR = false, rrT = 0, rrMax = 0;
  let gotOri = false;
  let lastPow = 0, lastHeavy = false;
  let dunkT = 0, dunked = false, upY = 1;

  function onMotion(e) {
    const r = e.rotationRate;
    if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;
    const m = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
    haveRR = true;
    rrT = nowMs();
    rrMax = Math.max(rrMax * 0.999, m);
    if (mode === 'ready' && w > 30) rrPeak = Math.max(rrPeak, m);
  }
  window.addEventListener('devicemotion', onMotion);
  const useRR = () => haveRR && nowMs() - rrT < 500 && rrMax > 40; // 有些手機給的是 rad/s 或一直是 0，就不用

  function strength() {
    return useRR() ? rrPeak / (THR_RR * thrK()) : peak / (THR_ORI * thrK());
  }
  function onOri(e, up) {
    if (!up) return;
    gotOri = true;
    const tm = nowMs();
    const raw = Math.asin(clamp(up.z, -1, 1)) * R2D; // 螢幕朝天 = 正
    const prev = th;
    th = th == null ? raw : th + (raw - th) * 0.75;
    const dt = (tm - lastT) / 1000;
    lastT = tm;
    const wr = prev == null || dt <= 0 || dt > 0.2 ? 0 : (th - prev) / dt;
    w = w * 0.35 + wr * 0.65;
    upY = up.y;
    if (mode === 'ready') {
      if (th < lo) {
        lo = th;
        peak = 0;
        rrPeak = 0;
        swingT = tm;
      }
      if (w > peak) peak = w;
      const rise = th - lo;
      if (rise >= swingDeg() && peak > 110 && (w < peak * 0.35 || rise >= 82 || tm - swingT > 450) && tm - lastFire > 150) fire(tm);
    } else {
      if (th > hi) hi = th;
      if (hi - th >= Math.max(10, swingDeg() * 0.45)) {
        mode = 'ready';
        lo = th;
        peak = 0;
        rrPeak = 0;
        swingT = tm;
      }
    }
    // 淬火：頂端朝下停一下
    if (up.y < -0.5) {
      if (!dunkT) dunkT = tm;
      else if (!dunked && tm - dunkT > 80) {
        dunked = true;
        api.send({ t: 'dk' });
        api.vibrate([30, 30, 70]);
      }
    } else {
      dunkT = 0;
      if (up.y > 0.3) dunked = false;
    }
    queueDraw();
  }
  function fire(tm) {
    mode = 'down';
    hi = th;
    lastFire = tm;
    const s = strength();
    lastPow = s;
    lastHeavy = s >= 1;
    strikes++;
    api.send({ t: 'hit', s: Math.round(clamp(s, 0, 5) * 100) / 100 });
    const p = $('fgp-pad');
    p.classList.remove('hit', 'heavy');
    void p.offsetWidth;
    p.classList.add('hit');
    if (lastHeavy) p.classList.add('heavy');
  }
  // 定期送角度（主畫面的小人跟著舉鎚），順便讓主畫面知道你還在
  timers.push(
    setInterval(() => {
      if (gotOri && th != null) api.send({ t: 'k', a: Math.round(th) });
    }, 100)
  );

  /* ---------------- 畫面 ---------------- */
  let drawQueued = false;
  function queueDraw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(drawPad);
  }
  function drawPad() {
    drawQueued = false;
    const ar = $('fgp-arrow');
    if (!ar) return; // 已經離開這個遊戲
    const txt = mode === 'ready' ? `⬇ ${t('fg.p.swing')}` : `⬆ ${t('fg.p.raise')}`;
    if (ar.textContent !== txt) ar.textContent = txt;
    ar.className = 'fgp-arrow ' + (mode === 'ready' ? 'swing' : 'raise');
    const a = th == null ? 0 : clamp(th, -85, 85);
    $('fgp-phone').setAttribute('transform', `rotate(${a.toFixed(1)} 110 124)`);
    const sw = swingDeg();
    const [a0, a1] = mode === 'ready' ? [lo, lo + sw] : [hi, hi - Math.max(10, sw * 0.45)];
    $('fgp-zone').setAttribute('d', th == null || Math.abs(a0) > 400 ? '' : arcPath(clamp(a0, -88, 88), clamp(a1, -88, 88), 100));
    $('fgp-zone').setAttribute('class', 'zone ' + (mode === 'ready' ? 'swing' : 'raise'));
    $('fgp-pow').style.width = Math.round(clamp(lastPow / 2, 0, 1) * 100) + '%';
    $('fgp-pow').className = lastHeavy ? 'heavy' : '';
    const pl = strikes ? t(lastHeavy ? 'fg.p.heavy' : 'fg.p.light') : '';
    if ($('fgp-powl').textContent !== pl) $('fgp-powl').textContent = pl;
    $('fgp-powl').className = lastHeavy ? 'heavy' : '';
    const c = t('fg.p.count', { n: strikes });
    if ($('fgp-count').textContent !== c) $('fgp-count').textContent = c;
  }
  function arcPath(d0, d1, r) {
    const pt = (d) => [110 + r * Math.sin((d * Math.PI) / 180), 124 - r * Math.cos((d * Math.PI) / 180)];
    const [x0, y0] = pt(d0), [x1, y1] = pt(d1);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 ${d1 > d0 ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }

  // 這一小節我的音符
  function renderNotes() {
    const show = phase === 'playing' && (bar.k === 'call' || bar.k === 'resp') && bar.notes.length > 0 && !(bar.k === 'resp' && bar.blind);
    $('fgp-notes').classList.toggle('hidden', !show);
    if (!show) return;
    const lane = $('fgp-lane');
    lane.innerHTML = '';
    for (let k = 0; k <= 4; k++) {
      const l = document.createElement('i');
      l.className = 'bt';
      l.style.left = (k / 4) * 100 + '%';
      lane.appendChild(l);
    }
    bar.notes.forEach((n) => {
      const d = document.createElement('b');
      d.className = 'nt' + (n.h ? ' h' : '') + (n.st ? ' ' + n.st : '') + (bar.k === 'resp' && bar.blind && !n.st ? ' blind' : '');
      d.style.left = (n.pos / 4) * 100 + '%';
      lane.appendChild(d);
    });
  }
  let phRaf = 0;
  function animPlayhead() {
    phRaf = 0;
    const el = $('fgp-ph');
    if (!el) return;
    if (!(phase === 'playing' && (bar.k === 'call' || bar.k === 'resp') && bar.dur > 0)) return;
    const f = clamp((nowMs() - bar.t0) / (bar.dur * 1000), 0, 1);
    el.style.left = (f * 100).toFixed(2) + '%';
    el.className = 'fgp-ph ' + bar.k;
    if (f < 1) phRaf = requestAnimationFrame(animPlayhead);
  }
  function renderCue() {
    const box = $('fgp-cue');
    let cls = 'wait', tt = '', sub = '';
    if (phase === 'lobby') {
      cls = 'lobby';
      tt = '🔨';
      sub = t('fg.ph.lobby');
    } else if (phase === 'countdown') {
      tt = t('fg.ph.countdown');
      sub = t('fg.p.howto');
    } else if (phase === 'results') {
      cls = cleared ? 'win' : 'wait';
      tt = resultText || t('fg.ph.results');
    } else if (phase === 'ending' || bar.k === 'outro') {
      cls = 'win';
      tt = t('fg.ph.ending');
    } else if (bar.k === 'intro') {
      cls = 'intro';
      tt = `${ICONS[bar.it] || ''} ${t('fg.it.' + bar.it)}`;
      sub = `${t('fg.p.intro')} · ${t('fg.heats', { n: bar.P })}`;
    } else if (bar.k === 'call') {
      cls = 'watch';
      tt = t('fg.p.watch');
      const h = bar.notes.filter((n) => n.h).length;
      sub = bar.notes.length ? t('fg.p.mine', { n: bar.notes.length, h }) : t('fg.p.restSub');
    } else if (bar.k === 'resp') {
      if (bar.notes.length) {
        cls = 'hit';
        tt = t('fg.p.hit');
        sub = bar.blind ? t('fg.p.blind') : t('fg.p.hitSub');
      } else {
        cls = 'rest';
        tt = t('fg.p.rest');
        sub = t('fg.p.restSub');
      }
    } else if (bar.k === 'quench') {
      cls = 'quench';
      tt = t('fg.p.quench');
      sub = t('fg.p.quenchSub');
    } else if (bar.k === 'broke') {
      cls = 'bad';
      tt = t('fg.broke');
      sub = t('fg.brokeSub');
    } else {
      tt = t('fg.ph.countdown');
    }
    box.className = 'fgp-cue ' + cls;
    if ($('fgp-cue-t').textContent !== tt) $('fgp-cue-t').textContent = tt;
    if ($('fgp-cue-s').textContent !== sub) $('fgp-cue-s').textContent = sub;
    renderNotes();
  }
  function renderPhase() {
    const playing = phase === 'countdown' || phase === 'playing' || phase === 'ending';
    $('fgp-actions').classList.toggle('hidden', playing);
    $('fgp-start').textContent = t(phase === 'results' ? 'common.again' : 'common.start');
    $('fgp-start').className = phase === 'results' && cleared ? 'fgp-ghost' : 'big-btn';
    $('fgp-next').classList.toggle('hidden', !(phase === 'results' && cleared));
    $('fgp-piece').classList.toggle('hidden', !playing);
    renderCue();
  }
  let fbTimer = 0;
  function showFb(txt, cls) {
    const el = $('fgp-q');
    el.textContent = txt;
    el.className = cls;
    const fb = $('fgp-fb');
    fb.classList.remove('show');
    void fb.offsetWidth;
    fb.classList.add('show');
    clearTimeout(fbTimer);
    fbTimer = setTimeout(() => fb.classList.remove('show'), 900);
  }
  function renderCombo() {
    $('fgp-combo').textContent = combo >= 3 ? t('fg.combo', { n: combo }) : '';
  }

  /* ---------------- 訊息 ---------------- */
  function onMessage(m) {
    switch (m.t) {
      case 'state': {
        const prev = phase;
        phase = String(m.phase || 'lobby');
        if (phase === 'countdown' && prev !== 'countdown') {
          resultText = '';
          strikes = 0;
          combo = 0;
          bar = { k: '', it: '', notes: [], dur: 0, t0: 0, blind: 0, P: 0, ph: -1 };
          api.vibrate(40);
        }
        if (phase === 'lobby') bar = { k: '', it: '', notes: [], dur: 0, t0: 0, blind: 0, P: 0, ph: -1 };
        renderPhase();
        renderCombo();
        queueDraw();
        break;
      }
      case 'bar': {
        const k = String(m.k || '');
        const notes = Array.isArray(m.notes) ? m.notes.map((n) => ({ pos: clamp(+n[0] || 0, 0, 4), h: !!n[1] })) : [];
        bar = { k, it: String(m.it || ''), notes, dur: +m.dur || 0, t0: nowMs() - (+m.el || 0) * 1000, blind: m.blind ? 1 : 0, P: m.P | 0, ph: m.ph | 0 };
        if (k === 'call' && notes.length) api.vibrate(20);
        if (k === 'resp' && notes.length) api.vibrate([15, 30, 15]);
        if (k === 'quench') api.vibrate([40, 60, 40]);
        if (k === 'broke') {
          api.vibrate([200, 80, 200]);
          api.flash('bomb');
        }
        renderCue();
        if (!phRaf) phRaf = requestAnimationFrame(animPlayhead);
        break;
      }
      case 'b': {
        const k = String(m.k || '');
        if (S.beatVib && (k === 'count' || k === 'quench' || k === 'practice')) api.vibrate(m.n === 0 ? 30 : 16);
        break;
      }
      case 'v':
        // 師傅敲到你的音符：震一下提示
        api.vibrate(m.h ? 60 : 28);
        if (bar.k === 'call') {
          const n = bar.notes.find((x) => !x.shown);
          if (n) {
            n.shown = 1;
            n.st = 'shown';
            renderNotes();
          }
        }
        break;
      case 'h': {
        const q = String(m.q || '');
        if (q === 'dk') {
          const r = String(m.r || '');
          showFb(t('fg.dk.' + r), r === 'm' || r === 'e' ? 'bad' : 'dk');
          if (r === 'p' || r === 'g') api.flash('ice');
          break;
        }
        if (q === 'x') {
          showFb(t(m.c ? 'fg.q.xc' : 'fg.q.x'), 'bad');
          api.vibrate([10, 40, 10, 40, 10]);
          break;
        }
        if (!/^[pgbm]$/.test(q)) break;
        if (phase === 'lobby') {
          const off = +m.off || 0;
          showFb(`${t('fg.q.' + q)}${q !== 'p' && Math.abs(off) > 20 ? ` · ${off < 0 ? t('fg.early') : t('fg.late')}` : ''}`, 'q' + q);
          break;
        }
        const f = String(m.f || '');
        showFb(t('fg.q.' + q) + (f && q !== 'm' ? ' · ' + t('fg.f.' + f) : ''), 'q' + q + (f ? ' f' : ''));
        if (bar.k === 'resp') {
          const n = bar.notes.find((x) => !x.res);
          if (n) {
            n.res = q;
            n.st = 'r' + q;
            renderNotes();
          }
        }
        if (q === 'p') api.vibrate(35);
        else if (q === 'm') api.vibrate([10, 40, 10]);
        break;
      }
      case 'tel': {
        if ((m.cb | 0) !== combo) {
          combo = m.cb | 0;
          renderCombo();
        }
        const it = String(m.it || '');
        $('fgp-it').textContent = ICONS[it] || '';
        $('fgp-cr').style.width = clamp(m.cr | 0, 0, 100) + '%';
        $('fgp-piece').classList.toggle('danger', (m.cr | 0) > 65);
        $('fgp-coins').textContent = `💰 ${m.co | 0} / ${m.tg | 0}`;
        break;
      }
      case 'ev':
        switch (m.k) {
          case 'item':
            api.vibrate([40, 40, 80]);
            api.flash(m.g === 'S' || m.g === 'A' ? 'gold' : 'go');
            showFb(`${m.g} · +${m.c | 0}`, 'gold');
            break;
          case 'break':
            break;
          case 'goal':
            api.flash('gold');
            api.vibrate([60, 60, 60, 60, 200]);
            break;
          case 'combo':
            api.flash('gold');
            break;
          default:
            break;
        }
        break;
      case 'result': {
        cleared = !!m.cleared;
        const st = clamp(m.stars | 0, 0, 3);
        resultText = cleared ? `${'★'.repeat(st)}${'☆'.repeat(3 - st)} ${t('fg.p.resWin')}` : `${t('fg.p.resLose')} 💰${m.coins | 0}/${m.target | 0}`;
        renderPhase();
        api.vibrate(cleared && st >= 2 ? [80, 60, 80, 60, 200] : 120);
        break;
      }
      default:
        break;
    }
  }

  /* ---------------- 設定 ---------------- */
  const bindRange = (id, key, store) => {
    const el = $(id);
    el.value = S[key];
    $(id + '-v').textContent = S[key];
    el.oninput = () => {
      S[key] = Number(el.value);
      $(id + '-v').textContent = S[key];
      localStorage.setItem(store, S[key]);
      queueDraw();
    };
  };
  bindRange('fgp-sens', 'sens', 'gp-forge-sens');
  bindRange('fgp-hv', 'heavy', 'gp-forge-heavy');
  const bvib = $('fgp-bvib');
  bvib.checked = S.beatVib;
  bvib.onchange = () => {
    S.beatVib = bvib.checked;
    localStorage.setItem('gp-forge-bvib', S.beatVib ? '1' : '0');
  };
  const vib = $('fgp-vib');
  vib.checked = api.settings.vib;
  vib.onchange = () => api.setVib(vib.checked);
  timers.push(
    setInterval(() => {
      if (!$('fgp-settings').open) return;
      $('fgp-dbg').textContent =
        `net:${api.transport()} ev:${api.oriCount()} θ:${th == null ? '-' : th.toFixed(0)} lo:${lo.toFixed(0)} w:${w.toFixed(0)} ` +
        `mode:${mode} swing:${swingDeg().toFixed(0)}° rr:${useRR() ? 'on' : 'off'} pow:${lastPow.toFixed(2)} y:${upY.toFixed(2)}`;
    }, 200)
  );

  $('fgp-start').onclick = () => {
    api.send({ t: 'start' });
    api.vibrate(30);
  };
  $('fgp-next').onclick = () => {
    api.send({ t: 'next' });
    api.vibrate(30);
  };
  $('fgp-hub').onclick = () => {
    api.send({ t: 'hub' });
    api.vibrate(30);
  };

  renderPhase();
  queueDraw();
  api.send({ t: 'sync' });

  return {
    onMessage,
    onOri,
    onWelcome: () => api.send({ t: 'sync' }),
    destroy() {
      timers.forEach(clearInterval);
      clearTimeout(fbTimer);
      if (phRaf) cancelAnimationFrame(phRaf);
      window.removeEventListener('devicemotion', onMotion);
    },
  };
}
