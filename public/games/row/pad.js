/* 划龍舟 — 手機控制器
 *
 * 手機直拿、螢幕對著自己，像握著槳：往前倒（螢幕朝天）→ 用力往後拉（螢幕朝自己、往下）＝划一下。
 * 偵測方式：螢幕法線的仰角 θ（不受左右轉影響），從最高點往下掉超過門檻就算一下，
 * 再往回抬一點才能划下一下（遲滯），所以每個來回剛好一下。
 * 一個人玩：手機左右傾 = 轉彎。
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

export function create(api) {
  loadCss();
  api.orient('portrait');
  const root = api.root;
  root.innerHTML = `
  <div class="rwp" id="rwp">
    ${api.headerHTML()}
    <div class="rwp-me">
      <div class="rwp-side" id="rwp-side"><small>${t('row.p.your')}</small><b id="rwp-sideb"></b></div>
      <div class="rwp-rank" id="rwp-rank"><small>${t('row.p.place')}</small><b id="rwp-rk">-</b></div>
    </div>
    <div class="rwp-cue" id="rwp-cue">
      <div class="rwp-cue-t" id="rwp-cue-t"></div>
      <div class="rwp-cue-s" id="rwp-cue-s"></div>
      <div class="rwp-beats" id="rwp-beats"><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="rwp-lean hidden" id="rwp-lean">
      <span>⬅</span><div class="rwp-lean-bar"><i id="rwp-lean-dot"></i></div><span>➡</span>
    </div>
    <div class="rwp-fb" id="rwp-fb"><b id="rwp-q"></b><span id="rwp-combo"></span></div>
    <div class="rwp-pad" id="rwp-pad">
      <svg class="rwp-gauge" viewBox="0 0 220 128" aria-hidden="true">
        <path class="zone" id="rwp-zone" d=""></path>
        <g id="rwp-phone">
          <rect x="101" y="26" width="18" height="96" rx="6" class="ph"></rect>
          <rect x="103" y="33" width="4" height="82" rx="2" class="scr"></rect>
        </g>
        <circle cx="110" cy="120" r="6" class="pv"></circle>
        <text x="16" y="40" class="lb">🙂</text>
        <text x="186" y="40" class="lb">📺</text>
      </svg>
      <div class="rwp-arrow" id="rwp-arrow"></div>
      <div class="rwp-prog"><i id="rwp-prog"></i></div>
      <div class="rwp-count" id="rwp-count"></div>
    </div>
    <div class="rwp-actions" id="rwp-actions">
      <button id="rwp-start" class="big-btn">${t('common.start')}</button>
      <button id="rwp-next" class="big-btn hidden">${t('row.res.next')}</button>
      <button id="rwp-hub" class="rwp-ghost">← ${t('common.switchGame')}</button>
    </div>
    <details class="rwp-settings" id="rwp-settings">
      <summary>⚙️ ${t('common.settings')}</summary>
      <label class="row">${t('common.sens')}
        <input type="range" id="rwp-sens" min="1" max="10" step="1">
        <span id="rwp-sens-v"></span>
      </label>
      <div class="row tip">${t('row.p.sensTip')}</div>
      <label class="row"><input type="checkbox" id="rwp-bvib"> ${t('row.p.beatVib')}</label>
      <label class="row"><input type="checkbox" id="rwp-vib"> ${t('pad.vib')}</label>
      <div class="row dbg" id="rwp-dbg"></div>
    </details>
  </div>`;
  const $ = (id) => root.querySelector('#' + id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const nowMs = () => performance.now();

  const S = {
    sens: Number(localStorage.getItem('gp-row-sens')) || 6,
    beatVib: localStorage.getItem('gp-row-bvib') !== '0',
  };
  let phase = 'lobby';
  let side = -9;
  let cue = '';
  let rank = 0, nBoats = 0, combo = 0;
  let resultText = '', cleared = false;
  let strokes = 0;
  let beatN = 0;
  const timers = [];

  /* ---------------- 划槳偵測 ---------------- */
  const pullDeg = () => 46 - 3.3 * (clamp(S.sens, 1, 10) - 1);
  let th = null, mode = 'up', hi = -999, lo = 999, lastStroke = 0;
  let lean = 0, leanRaw = 0;
  let gotOri = false;
  let progK = 0;
  function onOri(e, up) {
    if (!up) return;
    gotOri = true;
    const raw = Math.asin(clamp(up.z, -1, 1)) * R2D; // 螢幕朝天 = 正，朝地 = 負
    th = th == null ? raw : th + (raw - th) * 0.55;
    const pull = pullDeg();
    const rec = pull * 0.55;
    if (mode === 'up') {
      if (th > hi) hi = th;
      progK = clamp((hi - th) / pull, 0, 1);
      if (hi - th >= pull && nowMs() - lastStroke > 180) {
        lastStroke = nowMs();
        mode = 'down';
        lo = th;
        doStroke();
      }
    } else {
      if (th < lo) lo = th;
      progK = clamp((th - lo) / rec, 0, 1);
      if (th - lo >= rec) {
        mode = 'up';
        hi = th;
      }
    }
    // 左右傾（一個人玩才用得到）
    if (Math.hypot(up.x, up.y) > 0.35) {
      leanRaw = Math.atan2(-up.x, up.y) * R2D;
      lean = clamp(leanRaw / 22, -1, 1);
    }
    queueDraw();
  }
  function doStroke() {
    strokes++;
    api.send({ t: 'st' });
    const p = $('rwp-pad');
    p.classList.remove('hit');
    void p.offsetWidth;
    p.classList.add('hit');
  }
  // 定期送左右傾、順便讓主畫面知道你還在
  timers.push(
    setInterval(() => {
      if (gotOri) api.send({ t: 'k', l: Math.round(lean * 100) / 100 });
    }, 200)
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
    const ar = $('rwp-arrow');
    if (!ar) return; // 已經離開這個遊戲
    const txt = mode === 'up' ? `⬇ ${t('row.p.back')}` : `⬆ ${t('row.p.fwd')}`;
    if (ar.textContent !== txt) ar.textContent = txt;
    ar.className = 'rwp-arrow ' + (mode === 'up' ? 'pull' : 'reach');
    $('rwp-prog').style.width = Math.round(progK * 100) + '%';
    // 側面圖：手機往前倒 = 順時針轉；弧線是這一下要拉過的範圍
    const a = th == null ? 0 : clamp(th, -85, 85);
    $('rwp-phone').setAttribute('transform', `rotate(${a.toFixed(1)} 110 120)`);
    const pull = pullDeg();
    const [a0, a1] = mode === 'up' ? [hi, hi - pull] : [lo, lo + pull * 0.55];
    $('rwp-zone').setAttribute('d', th == null || Math.abs(a0) > 400 ? '' : arcPath(clamp(a0, -88, 88), clamp(a1, -88, 88), 104));
    $('rwp-zone').setAttribute('class', 'zone ' + (mode === 'up' ? 'pull' : 'reach'));
    $('rwp-prog').className = mode === 'up' ? 'pull' : 'reach';
    const c = t('row.p.strokes', { n: strokes });
    if ($('rwp-count').textContent !== c) $('rwp-count').textContent = c;
    if (side === 0) $('rwp-lean-dot').style.left = (50 + lean * 46).toFixed(1) + '%';
  }
  function arcPath(d0, d1, r) {
    const pt = (d) => [110 + r * Math.sin((d * Math.PI) / 180), 120 - r * Math.cos((d * Math.PI) / 180)];
    const [x0, y0] = pt(d0), [x1, y1] = pt(d1);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 ${d1 > d0 ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  function renderSide() {
    const b = $('rwp-sideb');
    b.textContent = side === -9 ? '-' : t('row.p.side.' + side);
    $('rwp-lean').classList.toggle('hidden', side !== 0);
  }
  function renderRank() {
    $('rwp-rank').classList.toggle('hidden', !(phase === 'playing' || phase === 'ending') || !rank);
    $('rwp-rk').textContent = rank ? `${rank}/${nBoats}` : '-';
    $('rwp-rk').className = 'r' + rank;
  }
  function renderCue() {
    const box = $('rwp-cue');
    let cls = 'row', tt = t('row.p.row'), sub = t('row.p.rowSub');
    if (phase === 'lobby') {
      sub = t('row.ph.lobby');
    } else if (phase === 'countdown') {
      cls = 'wait';
      tt = t('row.ph.countdown');
      sub = t('row.p.howto');
    } else if (phase === 'results' || phase === 'ending') {
      cls = cleared ? 'win' : 'wait';
      tt = phase === 'results' && resultText ? resultText : t('row.ph.' + phase);
      sub = '';
    } else if (cue === 'hold') {
      cls = 'hold';
      tt = t('row.p.hold');
      sub = t('row.p.holdSub');
    } else if (cue === 'all') {
      cls = 'all';
      tt = t('row.p.all');
      sub = t('row.p.allSub');
    } else if (cue === 'L' || cue === 'R') {
      cls = 'lean';
      tt = t(cue === 'L' ? 'row.p.leanL' : 'row.p.leanR');
      sub = t('row.p.leanSub');
    } else if (side === 0) sub = t('row.p.lean');
    box.className = 'rwp-cue ' + cls;
    if ($('rwp-cue-t').textContent !== tt) $('rwp-cue-t').textContent = tt;
    if ($('rwp-cue-s').textContent !== sub) $('rwp-cue-s').textContent = sub;
    $('rwp-lean').classList.toggle('want-l', cue === 'L');
    $('rwp-lean').classList.toggle('want-r', cue === 'R');
  }
  function renderPhase() {
    const playing = phase === 'countdown' || phase === 'playing' || phase === 'ending';
    $('rwp-actions').classList.toggle('hidden', playing);
    $('rwp-start').textContent = t(phase === 'results' ? 'common.again' : 'common.start');
    $('rwp-start').className = phase === 'results' && cleared ? 'rwp-ghost' : 'big-btn';
    $('rwp-next').classList.toggle('hidden', !(phase === 'results' && cleared));
    renderSide();
    renderRank();
    renderCue();
  }
  function beatPulse(acc) {
    beatN++;
    const box = $('rwp-cue');
    box.classList.remove('beat');
    void box.offsetWidth;
    box.classList.add('beat');
    const dots = $('rwp-beats').children;
    const k = (beatN - 1) % 4;
    for (let i = 0; i < 4; i++) dots[i].className = i === k ? 'on' : i < k ? 'past' : '';
    if (S.beatVib && cue !== 'hold') api.vibrate(acc ? 26 : 14);
  }
  let fbTimer = 0;
  function showHit(q) {
    const el = $('rwp-q');
    el.textContent = t('row.q.' + q);
    el.className = 'q' + q;
    const fb = $('rwp-fb');
    fb.classList.remove('show');
    void fb.offsetWidth;
    fb.classList.add('show');
    clearTimeout(fbTimer);
    fbTimer = setTimeout(() => fb.classList.remove('show'), 900);
    if (q === 'p') api.vibrate(40);
    else if (q === 'g') api.vibrate(25);
    else api.vibrate([10, 40, 10]);
  }
  function renderCombo() {
    $('rwp-combo').textContent = combo >= 2 ? t('row.combo', { n: combo }) : '';
  }

  /* ---------------- 訊息 ---------------- */
  function onMessage(m) {
    switch (m.t) {
      case 'state': {
        const prev = phase;
        phase = String(m.phase || 'lobby');
        side = Number.isFinite(+m.side) ? +m.side : -9;
        nBoats = m.n | 0;
        if (phase === 'countdown' && prev !== 'countdown') {
          resultText = '';
          strokes = 0;
          combo = 0;
          rank = 0;
          cue = '';
          api.vibrate(40);
        }
        if (phase === 'playing' && prev !== 'playing') api.vibrate(120);
        renderPhase();
        renderCombo();
        queueDraw();
        break;
      }
      case 'b':
        beatPulse(!!m.a);
        break;
      case 'h':
        if (m.q === 'p' || m.q === 'g' || m.q === 'o') showHit(m.q);
        break;
      case 'tel': {
        const nc = typeof m.cue === 'string' ? m.cue.replace(/[^a-zA-Z]/g, '') : '';
        if (nc !== cue) {
          if (nc === 'hold' && phase === 'playing') api.vibrate([80, 50, 80]);
          cue = nc;
          renderCue();
        }
        if (Number.isFinite(+m.side) && +m.side !== side) {
          side = +m.side;
          renderSide();
          renderCue();
        }
        const rk = m.rk | 0;
        if (rk !== rank || (m.n | 0) !== nBoats) {
          rank = rk;
          nBoats = m.n | 0;
          renderRank();
        }
        if ((m.cb | 0) !== combo) {
          combo = m.cb | 0;
          renderCombo();
        }
        $('rwp').classList.toggle('surge', !!m.sg);
        break;
      }
      case 'ev':
        switch (m.k) {
          case 'uni':
            if ((m.n | 0) >= 2 && (m.n | 0) % 5 === 0) api.flash('gold');
            break;
          case 'surge':
            api.vibrate([60, 40, 60, 40, 200]);
            api.flash('gold');
            break;
          case 'bump':
            api.vibrate(m.b ? [200, 60, 120] : 120);
            if (m.b) api.flash('bomb');
            break;
          case 'zong':
            api.vibrate([20, 30, 20]);
            break;
          case 'finish':
            api.vibrate([60, 60, 60, 60, 300]);
            api.flash(m.p === 1 ? 'gold' : 'go');
            break;
          case 'timeup':
            api.vibrate(500);
            api.flash('bomb');
            break;
          default:
            break;
        }
        break;
      case 'result': {
        cleared = !!m.cleared;
        const st = clamp(m.stars | 0, 0, 3);
        const pl = clamp(m.place | 0, 1, 4);
        resultText = cleared ? `${'★'.repeat(st)}${'☆'.repeat(3 - st)} ${pl === 1 ? t('row.p.resWin') : t('row.p.resPlace', { n: pl, ord: t('row.ord.' + pl) })}` : t('row.p.resLose');
        renderPhase();
        api.vibrate(cleared && st >= 2 ? [80, 60, 80, 60, 200] : 120);
        break;
      }
      default:
        break;
    }
  }

  /* ---------------- 設定 ---------------- */
  const sens = $('rwp-sens');
  sens.value = S.sens;
  $('rwp-sens-v').textContent = S.sens;
  sens.oninput = () => {
    S.sens = Number(sens.value);
    $('rwp-sens-v').textContent = S.sens;
    localStorage.setItem('gp-row-sens', S.sens);
  };
  const bvib = $('rwp-bvib');
  bvib.checked = S.beatVib;
  bvib.onchange = () => {
    S.beatVib = bvib.checked;
    localStorage.setItem('gp-row-bvib', S.beatVib ? '1' : '0');
  };
  const vib = $('rwp-vib');
  vib.checked = api.settings.vib;
  vib.onchange = () => api.setVib(vib.checked);
  timers.push(
    setInterval(() => {
      if (!$('rwp-settings').open) return;
      $('rwp-dbg').textContent =
        `net:${api.transport()} ev:${api.oriCount()} θ:${th == null ? '-' : th.toFixed(1)} hi:${hi.toFixed(0)} lo:${lo.toFixed(0)} ` +
        `mode:${mode} pull:${pullDeg().toFixed(0)}° lean:${leanRaw.toFixed(0)}° strokes:${strokes}`;
    }, 200)
  );

  $('rwp-start').onclick = () => {
    api.send({ t: 'start' });
    api.vibrate(30);
  };
  $('rwp-next').onclick = () => {
    api.send({ t: 'next' });
    api.vibrate(30);
  };
  $('rwp-hub').onclick = () => {
    api.send({ t: 'hub' });
    api.vibrate(30);
  };

  renderPhase();
  queueDraw();
  api.send({ t: 'sync' });

  return {
    onMessage,
    onOri,
    onWelcome: () => {
      renderSide();
      api.send({ t: 'sync' });
    },
    destroy() {
      timers.forEach(clearInterval);
      clearTimeout(fbTimer);
    },
  };
}
