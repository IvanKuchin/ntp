(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const SVGNS = 'http://www.w3.org/2000/svg';
  const C = 299792458;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
  };

  const fmtTime = s => {
    const a = Math.abs(s);
    if (a === 0) return '0 s';
    const [u, m] = a >= 1 ? ['s', 1] : a >= 1e-3 ? ['ms', 1e3] : a >= 1e-6 ? ['µs', 1e6] : ['ns', 1e9];
    return `${+(s * m).toPrecision(3)} ${u}`;
  };
  const fmtDist = m => {
    if (m < 1) return `${+(m * 100).toPrecision(3)} cm`;
    if (m < 1000) return `${+m.toPrecision(3)} m`;
    return `${(+(m / 1000).toPrecision(3)).toLocaleString()} km (${(+(m / 1609.344).toPrecision(3)).toLocaleString()} mi)`;
  };
  const fmtDur = s => {
    if (s < 60) return `${+s.toFixed(2)} s`;
    if (s < 3600) return `${+(s / 60).toFixed(1)} min`;
    if (s < 86400) return `${+(s / 3600).toFixed(1)} h`;
    return `${+(s / 86400).toFixed(1)} days`;
  };
  const sgnMs = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(3)} ms`;
  const attrs = (el, o) => { for (const k in o) el.setAttribute(k, o[k]); };

  // Single animation loop; each widget registers a step function.
  const loops = [];
  let prevTs = performance.now();
  const frame = ts => {
    const dt = Math.min((ts - prevTs) / 1000, 0.1);
    prevTs = ts;
    for (const f of loops) f(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  /* ---------- Theme ---------- */
  const themeBtn = $('#themeBtn');
  const setTheme = t => {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === 'dark' ? '☀ Light' : '☾ Dark';
    themeBtn.setAttribute('aria-pressed', String(t === 'dark'));
    document.dispatchEvent(new Event('themechange'));
  };
  setTheme(document.documentElement.dataset.theme);
  themeBtn.addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('ntp-theme', t);
    setTheme(t);
  });

  /* ---------- Folding ---------- */
  const sections = $$('details.section');
  const savedOpen = store.get('ntp-open', null);
  if (savedOpen) sections.forEach(d => { if (d.id in savedOpen) d.open = savedOpen[d.id]; });
  const saveOpen = () => store.set('ntp-open', Object.fromEntries(sections.map(d => [d.id, d.open])));
  sections.forEach(d => d.addEventListener('toggle', saveOpen));
  $('#expandAll').addEventListener('click', () => sections.forEach(d => { d.open = true; }));
  $('#collapseAll').addEventListener('click', () => sections.forEach(d => { d.open = false; }));
  const openTarget = id => {
    const d = document.getElementById(id);
    if (d && d.tagName === 'DETAILS') d.open = true;
  };
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', () => openTarget(a.getAttribute('href').slice(1))));
  if (location.hash) openTarget(location.hash.slice(1));
  addEventListener('hashchange', () => openTarget(location.hash.slice(1)));
  addEventListener('beforeprint', () => sections.forEach(d => { d.open = true; }));

  /* ---------- 01: Wave + pendulum ---------- */
  const wall = $('#wall');
  const WX = t => 30 + 275 * t;
  const WY = t => 130 - 55 * Math.sin(2 * Math.PI * t);
  let wd = '';
  for (let i = 0; i <= 400; i++) { const t = i / 200; wd += `${i ? 'L' : 'M'}${WX(t).toFixed(1)} ${WY(t).toFixed(1)}`; }
  $('#wavePath').setAttribute('d', wd);

  const cursor = $('#waveCursor'), pend = $('#pendulum'), tickLbl = $('#tickLabel');
  const playBtn = $('#wavePlay'), soundChk = $('#waveSound');
  let wavePlaying = !reduceMotion, waveT = 0.25, lastHalf = 0, audio = null;
  const renderWave = () => {
    const tt = waveT % 2;
    attrs(cursor, { cx: WX(tt).toFixed(1), cy: WY(tt).toFixed(1) });
    pend.setAttribute('transform', `rotate(${(-22 * Math.sin(2 * Math.PI * waveT)).toFixed(2)} 70 14)`);
  };
  const beep = f => {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain(), n = audio.currentTime;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.2, n);
    g.gain.exponentialRampToValueAtTime(0.001, n + 0.06);
    o.connect(g).connect(audio.destination);
    o.start(n); o.stop(n + 0.07);
  };
  const setPlayBtn = () => {
    playBtn.textContent = wavePlaying ? '❚❚ Pause' : '▶ Play';
    playBtn.setAttribute('aria-pressed', String(wavePlaying));
  };
  loops.push(dt => {
    if (!wavePlaying || !wall.open) return;
    waveT += dt;
    // Pendulum extremes (wave crests/troughs) occur every 0.5 s starting at t = 0.25.
    const half = Math.floor((waveT - 0.25) * 2);
    if (half !== lastHalf) {
      lastHalf = half;
      const tick = half % 2 === 0;
      tickLbl.textContent = tick ? 'TICK' : 'TOCK';
      tickLbl.classList.remove('flash'); void tickLbl.offsetWidth; tickLbl.classList.add('flash');
      if (soundChk.checked) beep(tick ? 1600 : 1200);
    }
    renderWave();
  });
  playBtn.addEventListener('click', () => { wavePlaying = !wavePlaying; setPlayBtn(); });
  $('#waveErr').addEventListener('change', e => { $('#errGroup').style.display = e.target.checked ? '' : 'none'; });
  setPlayBtn();
  renderWave();

  const ticksG = $('#clockTicks');
  for (let i = 0; i < 12; i++) {
    const l = document.createElementNS(SVGNS, 'line');
    attrs(l, { x1: 0, y1: -41, x2: 0, y2: i % 3 ? -37 : -33, transform: `rotate(${i * 30})` });
    ticksG.appendChild(l);
  }
  const hH = $('#hHand'), mH = $('#mHand'), sH = $('#sHand');
  const renderClock = () => {
    const n = new Date();
    const s = n.getSeconds() + n.getMilliseconds() / 1000, m = n.getMinutes() + s / 60, h = (n.getHours() % 12) + m / 60;
    sH.setAttribute('transform', `rotate(${(reduceMotion ? Math.floor(s) : s) * 6})`);
    mH.setAttribute('transform', `rotate(${m * 6})`);
    hH.setAttribute('transform', `rotate(${h * 30})`);
  };
  loops.push(() => { if (wall.open) renderClock(); });

  /* ---------- 02: Quartz zoom + Moon ---------- */
  const qc = $('#quartzCanvas'), qz = $('#quartzZoom');
  const drawQuartz = () => {
    const dpr = window.devicePixelRatio || 1, w = qc.clientWidth, h = qc.clientHeight;
    if (!w) return;
    qc.width = Math.round(w * dpr); qc.height = Math.round(h * dpr);
    const ctx = qc.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(qc), acc = cs.getPropertyValue('--acc').trim(), muted = cs.getPropertyValue('--muted').trim();
    const win = Math.pow(10, -4 * qz.value / 100), cycles = win * 32768, mid = h / 2, A = h * 0.36;
    ctx.clearRect(0, 0, w, h);
    const showMs = win > 1.5e-3;
    if (showMs) {
      ctx.globalAlpha = 0.15; ctx.fillStyle = acc; ctx.fillRect(0, 0, 1e-3 / win * w, h);
    }
    ctx.globalAlpha = 0.4; ctx.strokeStyle = muted; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke();
    ctx.globalAlpha = 1;
    if (cycles > w / 3) {
      // Too many cycles to resolve per pixel: render the envelope.
      ctx.globalAlpha = 0.55; ctx.fillStyle = acc; ctx.fillRect(0, mid - A, w, 2 * A); ctx.globalAlpha = 1;
    } else {
      const n = Math.min(20000, Math.max(w * 2, Math.ceil(cycles * 32)));
      ctx.strokeStyle = acc; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const x = i / n * w, y = mid - A * Math.sin(2 * Math.PI * cycles * i / n);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    $('#qWin').textContent = fmtTime(win);
    $('#qAx1').textContent = fmtTime(win / 2);
    $('#qAx2').textContent = fmtTime(win);
    $('#qCycles').textContent = cycles >= 10 ? Math.round(cycles).toLocaleString() : String(+cycles.toPrecision(3));
    $('#qHint').textContent = showMs
      ? 'Shaded strip = 1 ms (≈ 33 waves). Drag right to zoom in until individual waves appear.'
      : `Each wave is ~30.5 µs — a quartz counter can easily resolve 1 ms.`;
  };
  qz.addEventListener('input', drawQuartz);
  new ResizeObserver(drawQuartz).observe(qc);
  document.addEventListener('themechange', drawQuartz);
  $('#quartz').addEventListener('toggle', drawQuartz);

  const moonIn = $('#moonErr');
  const renderMoon = () => {
    const v = +moonIn.value, e = 10 ** v, dist = C * e;
    const dev = Math.max(0, Math.min(1, (v + 9) / 7)) * 62;
    $('#moonErrVal').textContent = fmtTime(e);
    $('#moonDist').textContent = fmtDist(dist);
    $('#missLbl').textContent = `Off by ~${fmtDist(dist)}`;
    $('#missPath').setAttribute('d', `M 64,118 Q 190,${(114 - dev * 0.4).toFixed(1)} 300,${(118 - dev).toFixed(1)}`);
  };
  moonIn.addEventListener('input', renderMoon);
  renderMoon();

  /* ---------- 03: Strata ---------- */
  const strataInfo = {
    0: 'Reference clocks — cesium/rubidium atomic clocks, GPS/GNSS receivers, radio clocks (WWVB, DCF77). Not on the network themselves: wired to a Stratum 1 host via PPS or serial.',
    1: 'Primary servers directly attached to a Stratum 0 source (e.g. national labs, time.google.com, time.cloudflare.com edge). Typically microsecond-level to their reference.',
    2: 'Sync from Stratum 1 over the network. Most pool.ntp.org members are Stratum 2–3. Each hop adds its delay and jitter to the error budget.',
    3: 'Each further hop increments the stratum by 1. Corporate servers, workstations, laptops and IoT devices live here. Stratum ≤ 15 is valid.',
    16: 'Unsynchronized. Clients refuse to use this server. Seen at boot or when all upstream sources are lost — check reach and refid.'
  };
  const stratBtns = $$('.strat');
  const pickStrat = s => {
    stratBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === s)));
    $('#stratInfo').textContent = strataInfo[s];
  };
  stratBtns.forEach(b => b.addEventListener('click', () => pickStrat(b.dataset.s)));
  pickStrat('1');

  /* ---------- 03: NTP calculator ---------- */
  const ntpSec = $('#ntp');
  const presets = {
    lan: { off: 0, out: 0.25, ret: 0.25, proc: 0.05 },
    wan: { off: 0, out: 18, ret: 18, proc: 0.5 },
    asym: { off: 0, out: 40, ret: 10, proc: 0.5 },
    fast: { off: -150, out: 20, ret: 22, proc: 1 }
  };
  const simIds = { off: 'sOff', out: 'sOut', ret: 'sRet', proc: 'sProc' };
  const simOut = { off: 'oOff', out: 'oOut', ret: 'oRet', proc: 'oProc' };
  const sim = { ...presets.wan };
  const tIn = ['t1', 't2', 't3', 't4'].map(id => $('#' + id));
  const state = { delta: 0, manual: false };
  const geo = { y: [70, 120, 130, 180], w: [1, 0, 1] };
  const CX = 120, SX = 400, TOP = 62, H = 200;

  const drawNtp = (T, offDraw) => {
    const [T1, T2, T3, T4] = T;
    // Vertical position = raw clock reading, so a clock offset tilts the arrows.
    const lo = Math.min(...T), span = Math.max(Math.max(...T) - lo, 1e-9), PAD = 10;
    const y = v => TOP + PAD + (v - lo) / span * (H - 2 * PAD);
    geo.y = T.map(y);
    // Animation timing uses true elapsed times (server stamps mapped onto the client clock).
    const s2 = T2 - offDraw, s3 = T3 - offDraw;
    geo.w = [s2 - T1, s3 - s2, T4 - s3].map(v => Math.max(v, 0));
    const [y1, y2, y3, y4] = geo.y;
    attrs($('#reqLine'), { x1: CX, y1, x2: SX, y2 });
    attrs($('#repLine'), { x1: SX, y1: y3, x2: CX, y2: y4 });
    attrs($('#procLine'), { y1: y2, y2: y3 });
    attrs($('#reqTxt'), { x: 260, y: (y1 + y2) / 2 - 8 });
    attrs($('#repTxt'), { x: 260, y: (y3 + y4) / 2 + 16 });
    ['p1', 'p2', 'p3', 'p4'].forEach((id, i) => $('#' + id).setAttribute('cy', geo.y[i]));
    // Push label pairs on the same side apart when their readings are close.
    const spread = (a, b) => {
      const gap = Math.max(0, 14 - Math.abs(b - a)) / 2, dir = b >= a ? 1 : -1;
      return [a - dir * gap, b + dir * gap];
    };
    const [l2, l3] = spread(y2, y3), [l1, l4] = spread(y1, y4);
    const ly = [l1 + 4, l2 + 4, l3 + 4, l4 + 4];
    ['l1', 'l2', 'l3', 'l4'].forEach((id, i) => {
      const el = $('#' + id);
      el.setAttribute('y', ly[i]);
      el.textContent = `T${i + 1} = ${T[i].toFixed(3)}`;
    });
  };

  const compute = () => {
    const T = tIn.map(i => parseFloat(i.value));
    const out = (id, v) => { $('#' + id).textContent = v; };
    $('#truthStat').hidden = state.manual;
    if (T.some(Number.isNaN)) {
      ['rTheta', 'rDelta', 'rBound', 'rErr'].forEach(id => out(id, '—'));
      $('#verdict').className = 'verdict bad';
      $('#verdict').textContent = 'Enter all four timestamps.';
      return;
    }
    const [T1, T2, T3, T4] = T;
    const th = ((T2 - T1) + (T3 - T4)) / 2, de = (T4 - T1) - (T3 - T2);
    state.delta = de;
    out('rTheta', sgnMs(th));
    out('rDelta', `${de.toFixed(3)} ms`);
    out('rBound', `± ${(Math.max(de, 0) / 2).toFixed(3)} ms`);
    if (!state.manual) out('rErr', sgnMs(th - sim.off));

    const f = n => n.toFixed(3);
    const fx = $('#formulas');
    fx.replaceChildren();
    const line = (cls, text) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; fx.appendChild(d); };
    line('a', `θ = [(${f(T2)} − ${f(T1)}) + (${f(T3)} − ${f(T4)})] / 2 = ${f(th)} ms`);
    line('b', `δ = (${f(T4)} − ${f(T1)}) − (${f(T3)} − ${f(T2)}) = ${f(de)} ms`);
    if (!state.manual) line('c', `true offset = ${f(sim.off)} ms → error = (out − ret)/2 = ${f((sim.out - sim.ret) / 2)} ms`);

    const v = $('#verdict');
    if (de < 0) {
      v.className = 'verdict bad';
      v.textContent = 'Delay is negative — timestamps are inconsistent (T4 − T1 must exceed T3 − T2).';
    } else if (Math.abs(th) < 0.0005) {
      v.className = 'verdict';
      v.textContent = 'Clocks agree — nothing to correct.';
    } else {
      const dir = th > 0 ? 'SLOW' : 'FAST';
      const how = Math.abs(th) > 128 ? 'step (jump) it, since |θ| > 128 ms' : 'slew (gradually speed up / slow down) it';
      v.className = 'verdict' + (Math.abs(th) > 128 ? ' warn' : '');
      v.textContent = `Local clock is ${dir} by ${Math.abs(th).toFixed(3)} ms → ntpd will ${how}.`;
    }
    drawNtp(T, state.manual ? th : sim.off);
    renderDisp();
  };

  const fromSim = () => {
    for (const k in sim) $('#' + simOut[k]).textContent = `${sim[k].toFixed(2)} ms`;
    const T1 = 1000, T2 = T1 + sim.out + sim.off, T3 = T2 + sim.proc, T4 = T3 - sim.off + sim.ret;
    [T1, T2, T3, T4].forEach((v, i) => { tIn[i].value = v.toFixed(3); });
    state.manual = false;
    compute();
  };
  const applySim = p => {
    Object.assign(sim, p);
    for (const k in sim) $('#' + simIds[k]).value = sim[k];
    fromSim();
  };
  for (const k in simIds) $('#' + simIds[k]).addEventListener('input', e => { sim[k] = +e.target.value; fromSim(); });
  $$('[data-preset]').forEach(b => b.addEventListener('click', () => applySim(presets[b.dataset.preset])));
  tIn.forEach(i => i.addEventListener('input', () => { state.manual = true; compute(); }));

  const pkt = $('#pkt');
  let pk = 0;
  if (reduceMotion) pkt.style.display = 'none';
  loops.push(dt => {
    if (reduceMotion || !ntpSec.open) return;
    pk = (pk + dt) % 3.2;
    let u = pk / 2.4;
    if (u > 1) { pkt.style.opacity = '0'; return; }
    pkt.style.opacity = '1';
    const tot = geo.w.reduce((a, b) => a + b, 0) || 1;
    const wts = geo.w.map(v => Math.max(v / tot, 0.1));
    u *= wts.reduce((a, b) => a + b, 0);
    const [y1, y2, y3, y4] = geo.y;
    let x, y, cls;
    if (u < wts[0]) { const k = u / wts[0]; x = CX + (SX - CX) * k; y = y1 + (y2 - y1) * k; cls = 'req'; }
    else if ((u -= wts[0]) < wts[1]) { const k = u / wts[1]; x = SX; y = y2 + (y3 - y2) * k; cls = 'proc'; }
    else { const k = Math.min(1, (u - wts[1]) / wts[2]); x = SX + (CX - SX) * k; y = y3 + (y4 - y3) * k; cls = 'rep'; }
    attrs(pkt, { cx: x.toFixed(1), cy: y.toFixed(1), class: `pkt ${cls}` });
  });

  /* ---------- 03: Parameter cards ---------- */
  const jNoise = $('#jNoise'), jPath = $('#jPath');
  const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
  let jS = new Array(40).fill(0);
  const jDraw = () => {
    jPath.setAttribute('d', jS.map((v, i) => `${i ? 'L' : 'M'}${(i / (jS.length - 1) * 228).toFixed(1)} ${(30 - Math.max(-10, Math.min(10, v)) * 2.8).toFixed(1)}`).join(''));
    const mean = jS.reduce((a, b) => a + b, 0) / jS.length;
    $('#jRms').textContent = `${Math.sqrt(jS.reduce((a, b) => a + (b - mean) ** 2, 0) / jS.length).toFixed(3)} ms`;
    $('#jNoiseVal').textContent = `σ ${(+jNoise.value).toFixed(2)} ms`;
  };
  const jFill = () => { jS = jS.map(() => gauss() * +jNoise.value); jDraw(); };
  let jAcc = 0;
  loops.push(dt => {
    if (reduceMotion || !ntpSec.open) return;
    if ((jAcc += dt) < 0.35) return;
    jAcc = 0;
    jS.push(gauss() * +jNoise.value); jS.shift();
    jDraw();
  });
  jNoise.addEventListener('input', jFill);
  jFill();

  const dT = $('#dT');
  function renderDisp() {
    const t = +dT.value, disp = 0.5 + 0.015 * t, dist = disp + Math.max(state.delta, 0) / 2;
    $('#dTVal').textContent = `${t} s`;
    $('#dDisp').textContent = `${disp.toFixed(2)} ms`;
    $('#dDist').textContent = `${dist.toFixed(2)} ms`;
    $('#dBar').style.width = `${Math.min(100, disp / 15.86 * 100)}%`;
  }
  dT.addEventListener('input', renderDisp);

  const pN = $('#pN');
  const renderPoll = () => {
    const n = +pN.value, s = 2 ** n;
    $('#pNVal').textContent = n;
    $('#pExp').textContent = n;
    $('#pSec').textContent = `${s.toLocaleString()} s`;
    $('#pHuman').textContent = fmtDur(s);
    $('#pPerDay').textContent = +(86400 / s).toFixed(2);
    $('#pNote').textContent = n < 6 ? 'Below default minpoll (fast / burst polling)'
      : n > 10 ? 'Above default maxpoll (must be configured)' : 'Within default range: minpoll 6 … maxpoll 10';
  };
  pN.addEventListener('input', renderPoll);
  renderPoll();

  let reach = 0;
  const bitsEl = $('#reachBits');
  const bitBtns = [];
  for (let i = 7; i >= 0; i--) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bit';
    b.title = i === 0 ? 'Most recent poll' : `${i} poll${i > 1 ? 's' : ''} before`;
    b.addEventListener('click', () => { reach ^= 1 << i; renderReach(); });
    bitsEl.appendChild(b);
    bitBtns[i] = b;
  }
  function renderReach() {
    bitBtns.forEach((b, i) => { const on = (reach >> i) & 1; b.textContent = on; b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', String(!!on)); });
    $('#reachOct').textContent = reach.toString(8);
    $('#reachBin').textContent = reach.toString(2).padStart(8, '0');
    let c = 0; for (let x = reach; x; x >>= 1) c += x & 1;
    $('#reachStatus').textContent = reach === 255 ? 'all 8 recent polls answered' : reach === 0 ? 'server unreachable' : `${c}/8 recent polls answered`;
  }
  $('#reachOk').addEventListener('click', () => { reach = ((reach << 1) | 1) & 255; renderReach(); });
  $('#reachFail').addEventListener('click', () => { reach = (reach << 1) & 255; renderReach(); });
  $('#reachReset').addEventListener('click', () => { reach = 0; renderReach(); });
  renderReach();

  const dP = $('#dP');
  const renderDrift = () => {
    const ppm = +dP.value, day = ppm * 1e-6 * 86400;
    $('#dPVal').textContent = `${ppm.toFixed(1)} ppm`;
    $('#dDay').textContent = fmtDur(day);
    $('#dMonth').textContent = fmtDur(day * 30);
    $('#dYear').textContent = fmtDur(day * 365);
  };
  dP.addEventListener('input', renderDrift);
  renderDrift();

  const term = $('#term'), termInfo = $('#termInfo');
  const termText = {
    sel: 'Tally code: * = current sync peer, + = candidate, - = outlier, x = falseticker.',
    remote: 'remote: server hostname (truncated to 15 characters).',
    refid: 'refid: the upstream source this server itself syncs from.',
    st: 'st = 3: stratum — three hops from an atomic / GPS reference.',
    t: 't: type — u = unicast, b = broadcast, l = local.',
    when: 'when = 42: seconds since the last reply.',
    poll: 'poll = 256: poll interval in seconds (2⁸).',
    reach: 'reach = 377: octal for 11111111 — the last 8 polls were all answered.',
    delay: 'delay = 12.410: round-trip delay δ in ms.',
    offset: 'offset = -0.382: θ in ms — negative means the local clock is 0.382 ms fast.',
    jitter: 'jitter = 0.415: RMS variation of recent offsets in ms.'
  };
  const hl = k => {
    $$('[data-k]', term).forEach(el => el.classList.toggle('hl', el.dataset.k === k));
    if (k) termInfo.textContent = termText[k];
  };
  ['mouseover', 'focusin'].forEach(ev => term.addEventListener(ev, e => { const t = e.target.closest('[data-k]'); hl(t ? t.dataset.k : null); }));
  ['mouseleave', 'focusout'].forEach(ev => term.addEventListener(ev, () => hl(null)));

  applySim(presets.wan);

  /* ---------- 04: Precision explorer ---------- */
  const techs = [
    { n: 'Wall clock', p: 0.1 },
    { n: 'NTP WAN', p: 1e-2 },
    { n: 'Quartz', p: 1e-3 },
    { n: 'NTP LAN', p: 5e-4 },
    { n: 'PTP (HW)', p: 1e-7 },
    { n: 'Atomic', p: 1e-9 }
  ];
  const syncOpts = [
    { n: 'NTP over the Internet', p: 1e-2 },
    { n: 'NTP on a local LAN', p: 5e-4 },
    { n: 'PTP with hardware timestamping + PTP-aware switches', p: 1e-7 },
    { n: 'GNSS receiver per node or White Rabbit (sub-ns PTP)', p: 1e-9 }
  ];
  const useCases = [
    { n: 'Store hours, cooking, buses', p: 1 },
    { n: 'Kerberos auth (5 min skew limit), TLS cert validity', p: 1 },
    { n: 'Distributed log correlation', p: 1e-2 },
    { n: 'Distributed database transaction ordering', p: 1e-3 },
    { n: 'HFT trade timestamps (MiFID II: 100 µs)', p: 1e-4 },
    { n: '5G TDD phase sync (±1.5 µs)', p: 1.5e-6 },
    { n: 'Power-grid synchrophasors (~1 µs)', p: 1e-6 },
    { n: 'GNSS positioning (1 ns ≈ 30 cm)', p: 1e-9 }
  ];
  const scale = $('#precScale');
  techs.forEach((t, i) => {
    const pos = -Math.log10(t.p) / 9 * 100;
    const m = document.createElement('div');
    m.className = `mark ${i % 2 ? 'bot' : 'top'}${pos > 92 ? ' edge-r' : pos < 8 ? ' edge-l' : ''}`;
    m.style.left = `${pos}%`;
    const s = document.createElement('span');
    s.textContent = t.n;
    m.appendChild(s);
    scale.appendChild(m);
  });
  const chipsEl = $('#techChips');
  const chips = techs.map(t => { const c = document.createElement('span'); c.className = 'chip'; c.textContent = `${t.n} (${fmtTime(t.p)})`; chipsEl.appendChild(c); return c; });
  const usesEl = $('#precUses');
  const useLis = useCases.map(u => { const li = document.createElement('li'); li.textContent = u.n; usesEl.appendChild(li); return li; });
  const precIn = $('#prec');
  const renderPrec = () => {
    const v = +precIn.value, p = 10 ** -v, tol = p * 1.0001;
    $('#precVal').textContent = fmtTime(p);
    $('#precLight').textContent = fmtDist(C * p);
    $('#precCursor').style.left = `${v / 9 * 100}%`;
    techs.forEach((t, i) => { chips[i].classList.toggle('ok', t.p <= tol); chips[i].classList.toggle('no', t.p > tol); });
    useCases.forEach((u, i) => useLis[i].classList.toggle('no', u.p < p / 1.0001));
    const pick = syncOpts.find(s => s.p <= tol) || syncOpts[syncOpts.length - 1];
    $('#precPick').textContent = `Use: ${pick.n}`;
  };
  precIn.addEventListener('input', renderPrec);
  renderPrec();

  /* ---------- 04: PTP message exchange ---------- */
  const ptpSec = $('#ptp');
  const GM = 140, SL = 450, MID = (GM + SL) / 2;
  const msgs = [
    { cls: 'm-sync', x0: GM, y0: 62, x1: SL, y1: 97, label: 'Sync', ly: 70 },
    { cls: 'm-fup', x0: GM, y0: 88, x1: SL, y1: 123, label: 'Follow_Up (t1)', ly: 126 },
    { cls: 'm-dreq', x0: SL, y0: 160, x1: GM, y1: 195, label: 'Delay_Req', ly: 168 },
    { cls: 'm-dresp', x0: GM, y0: 200, x1: SL, y1: 235, label: 'Delay_Resp (t4)', ly: 242 }
  ];
  const stamps = [
    { x: GM, y: 62 }, { x: SL, y: 97 }, { x: SL, y: 160 }, { x: GM, y: 195 }
  ];
  const svgEl = (tag, a, parent) => { const e = document.createElementNS(SVGNS, tag); attrs(e, a); parent.appendChild(e); return e; };
  msgs.forEach((m, i) => {
    m.line = svgEl('line', { class: `msg ${m.cls}`, x1: m.x0, y1: m.y0, x2: m.x1, y2: m.y1, 'marker-end': `url(#ptpA${i})` }, $('#ptpMsgs'));
    m.lbl = svgEl('text', { class: 'mlabel', x: MID, y: m.ly }, $('#ptpMsgs'));
    m.lbl.textContent = m.label;
  });
  stamps.forEach((s, i) => {
    const left = s.x === GM;
    s.g = svgEl('g', { class: 'st' }, $('#ptpStamps'));
    svgEl('circle', { cx: s.x, cy: s.y, r: 5 }, s.g);
    s.txt = svgEl('text', { x: left ? s.x - 12 : s.x + 12, y: s.y + 4, 'text-anchor': left ? 'end' : 'start' }, s.g);
    s.name = `t${i + 1}`;
  });

  const fmtNs = (v, sign) => {
    const a = Math.abs(v), s = v < 0 ? '−' : sign ? '+' : '';
    return a >= 1000 ? `${s}${(a / 1000).toFixed(2)} µs` : `${s}${a.toFixed(1)} ns`;
  };

  const ptpP = { off: 1500, fwd: 500, back: 500, q: 20000, sw: false, tc: true, one: false };
  const ptpPresets = {
    ideal: { off: 1500, fwd: 500, back: 500, q: 20000, sw: false, tc: true },
    plain: { off: 1500, fwd: 500, back: 500, q: 20000, sw: false, tc: false },
    sw: { off: 1500, fwd: 500, back: 500, q: 20000, sw: true, tc: false },
    asym: { off: 1500, fwd: 800, back: 300, q: 20000, sw: false, tc: true }
  };
  const D = 1.1, HOLD = 2.6, GAP = 2000, HIST = 20;
  let cur = null, last = null, hist = [], ptpT = 0, ptpPlaying = !reduceMotion, counted = false;
  const seq = () => (ptpP.one ? [0, 2, 3] : [0, 1, 2, 3]);
  const total = () => seq().length * D;

  // Slave clock = true time + off; Sync/Delay_Req each add random switch residence time.
  const measure = () => {
    const e = () => gauss() * (ptpP.sw ? 20000 : 4);
    const r1 = Math.random() * ptpP.q, r2 = Math.random() * ptpP.q;
    const a2 = ptpP.fwd + r1, a3 = a2 + GAP, a4 = a3 + ptpP.back + r2;
    const t = [e(), a2 + ptpP.off + e(), a3 + ptpP.off + e(), a4 + e()];
    const c1 = ptpP.tc ? r1 : 0, c2 = ptpP.tc ? r2 : 0;
    const ms = t[1] - t[0] - c1, sm = t[3] - t[2] - c2;
    return { t, r1, r2, c1, c2, off: (ms - sm) / 2, dly: (ms + sm) / 2 };
  };

  const noteText = i => {
    const mode = ptpP.sw ? ' (software mode: stamped in the kernel, after OS jitter)' : ' (hardware: stamped by the NIC at the wire)';
    if (i === 0) return ptpP.one
      ? `① Sync — t1 is written into the frame on the fly as it leaves the NIC; the slave stamps t2 on arrival${mode}.`
      : `① Sync — master sends it and stamps t1; the slave stamps t2 on arrival${mode}.`;
    if (i === 1) return '② Follow_Up — a two-step master only knows t1 after the frame is gone, so it delivers t1 in this second message.';
    if (i === 2) return `③ Delay_Req — slave stamps t3 as it transmits; the master stamps t4 on receive${mode}.`;
    return '④ Delay_Resp — master returns t4. The slave now holds t1, t2, t3 and t4.';
  };

  const renderStats = () => {
    if (!last) return;
    const err = last.off - last.trueOff, rms = Math.sqrt(hist.reduce((a, b) => a + b * b, 0) / hist.length);
    $('#ptpROff').textContent = fmtNs(last.off, true);
    $('#ptpRDly').textContent = fmtNs(last.dly);
    $('#ptpRErr').textContent = fmtNs(err, true);
    $('#ptpRRms').textContent = fmtNs(rms);
    const fx = $('#ptpFormulas');
    fx.replaceChildren();
    const line = (cls, text) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; fx.appendChild(d); };
    line('a', `offset = [(t2−t1−c1) − (t4−t3−c2)] / 2 = ${fmtNs(last.off, true)}   (true ${fmtNs(last.trueOff, true)})`);
    line('b', `delay  = [(t2−t1−c1) + (t4−t3−c2)] / 2 = ${fmtNs(last.dly)}   (true ${fmtNs((ptpP.fwd + ptpP.back) / 2)})`);
    line('c', ptpP.tc
      ? `c1 = ${fmtNs(last.c1)}, c2 = ${fmtNs(last.c2)} — Transparent Clock subtracts switch residence time`
      : `no TC: switch queueing (${fmtNs(last.r1)} out, ${fmtNs(last.r2)} back) is invisible and lands in the offset`);

    const v = $('#ptpVerdict');
    const asym = Math.abs(ptpP.fwd - ptpP.back) / 2;
    let why = '';
    if (rms >= 100) why = ptpP.sw ? ' Cause: software timestamps pick up OS jitter.'
      : (!ptpP.tc && ptpP.q > 200) ? ' Cause: plain switches queue packets unevenly — enable the Transparent Clock.'
        : asym >= 100 ? ` Cause: path asymmetry ${fmtNs(asym)} — PTP assumes symmetric links, so cables must be calibrated.` : '';
    if (rms < 100) { v.className = 'verdict'; v.textContent = `RMS error ${fmtNs(rms)} — within PTP's < 100 ns target.`; }
    else if (rms < 1000) { v.className = 'verdict warn'; v.textContent = `RMS error ${fmtNs(rms)} — sub-microsecond, but above 100 ns.${why}`; }
    else { v.className = 'verdict bad'; v.textContent = `RMS error ${fmtNs(rms)} — NTP-class accuracy.${why}`; }
  };

  const finishPtp = () => {
    counted = true;
    last = { ...cur, trueOff: ptpP.off };
    hist.push(last.off - ptpP.off);
    if (hist.length > HIST) hist.shift();
    renderStats();
  };

  const renderPtp = () => {
    const s = seq(), tot = total(), done = ptpT >= tot;
    const idx = Math.floor(ptpT / D), frac = Math.min(1, ptpT / D - idx);
    if (done && !counted) finishPtp();
    let dot = null;
    msgs.forEach((m, i) => {
      const p = s.indexOf(i);
      const vis = p >= 0;
      m.line.style.display = m.lbl.style.display = vis ? '' : 'none';
      if (!vis) return;
      const state = done || p < idx ? 'done' : p === idx ? 'act' : 'wait';
      m.line.style.opacity = state === 'wait' || (state === 'act' && frac < 0.03) ? 0.15 : 1;
      m.lbl.style.opacity = state === 'wait' ? 0.15 : 1;
      const k = state === 'done' ? 1 : state === 'act' ? frac : 1;
      const x = m.x0 + (m.x1 - m.x0) * k, y = m.y0 + (m.y1 - m.y0) * k;
      attrs(m.line, { x2: x.toFixed(1), y2: y.toFixed(1) });
      if (state === 'act') dot = { x, y, cls: m.cls };
    });
    const pSync = s.indexOf(0), pReq = s.indexOf(2);
    const shown = [true, done || idx > pSync, done || idx >= pReq, done || idx > pReq];
    stamps.forEach((st, i) => {
      st.g.style.opacity = shown[i] ? 1 : 0.12;
      st.txt.textContent = `${st.name} = ${fmtNs(cur.t[i])}`;
    });
    const d = $('#ptpDot');
    if (dot) { attrs(d, { cx: dot.x.toFixed(1), cy: dot.y.toFixed(1), class: `pkt ${dot.cls}` }); d.style.opacity = 1; }
    else d.style.opacity = 0;
    $('#ptpNote').textContent = done
      ? 'The slave computes offset and mean path delay, then steers its clock. Real networks repeat this every Sync interval (typically 1 s; up to 128/s in telecom profiles).'
      : noteText(s[idx]);
  };

  const startPtp = () => { cur = measure(); ptpT = 0; counted = false; renderPtp(); };
  const remeasure = () => { hist = []; cur = measure(); ptpT = total(); counted = false; renderPtp(); };

  const ptpSliders = { off: 'ptpOff', fwd: 'ptpFwd', back: 'ptpBack', q: 'ptpQ' };
  const syncPtpUi = () => {
    for (const k in ptpSliders) {
      $('#' + ptpSliders[k]).value = ptpP[k];
      $(`#${ptpSliders[k]}O`).textContent = fmtNs(ptpP[k], k === 'off');
    }
    $('#ptpSw').checked = ptpP.sw; $('#ptpTc').checked = ptpP.tc; $('#ptpOne').checked = ptpP.one;
  };
  for (const k in ptpSliders) $('#' + ptpSliders[k]).addEventListener('input', e => { ptpP[k] = +e.target.value; syncPtpUi(); remeasure(); });
  [['ptpSw', 'sw'], ['ptpTc', 'tc'], ['ptpOne', 'one']].forEach(([id, k]) => $('#' + id).addEventListener('change', e => { ptpP[k] = e.target.checked; remeasure(); }));
  $$('[data-ptp]').forEach(b => b.addEventListener('click', () => { Object.assign(ptpP, ptpPresets[b.dataset.ptp]); syncPtpUi(); remeasure(); }));

  const ptpPlayBtn = $('#ptpPlay');
  const setPtpBtn = () => { ptpPlayBtn.textContent = ptpPlaying ? '❚❚ Pause' : '▶ Play'; ptpPlayBtn.setAttribute('aria-pressed', String(ptpPlaying)); };
  ptpPlayBtn.addEventListener('click', () => { ptpPlaying = !ptpPlaying; setPtpBtn(); });
  $('#ptpReplay').addEventListener('click', startPtp);
  $('#ptpStep').addEventListener('click', () => {
    ptpPlaying = false; setPtpBtn();
    if (ptpT >= total()) startPtp();
    else { ptpT = Math.min(total(), (Math.floor(ptpT / D) + 1) * D); renderPtp(); }
  });
  loops.push(dt => {
    if (!ptpPlaying || !ptpSec.open) return;
    ptpT += dt;
    if (ptpT > total() + HOLD) startPtp(); else renderPtp();
  });

  syncPtpUi();
  setPtpBtn();
  remeasure();
})();
