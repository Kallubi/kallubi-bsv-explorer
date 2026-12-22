/* Kallubi Live-Wall · lwm1208 · "Kallubi Radio": optional 24/7 background music (off by default).
   - Fixed playlist of 9 royalty-free lounge tracks (see LICENSES file), served from this site (/media/radio/...).
   - Live-radio sync: the play position is derived from the UTC wall clock (position = unix time mod cycle length),
     so every visitor hears the same track at the same position. Cycle = sum(track durations) - n * crossfade.
   - Smooth equal-power crossfade (3.5 s) between tracks, including the wrap from the last track back to the first.
     Transitions are scheduled on the Web Audio clock in advance, so timer throttling in background tabs cannot cause gaps.
   - Lazy: nothing is downloaded until music is on; only the audible track(s) and the next one are kept decoded.
   - Web Audio (decoded buffers) instead of <audio>, so MP3 encoder padding cannot add gaps.
   - Choice remembered in localStorage. If remembered "on", playback starts only after a user gesture when autoplay is blocked.
   - Ducks (dips) while the existing new-block sound plays: hook from live-fx.js -> KallubiLiveMusic.duck().
   - No inline styles, no eval, no external hosts. */
(function () {
  'use strict';
  var KEY = 'kallubi-livewall-music';
  var VOL = 0.25;          // default music volume
  var DUCK = 0.30;         // music level while the block sound plays (fraction of VOL)
  var SR = 44100;          // sample rate of the prepared tracks
  var XF = 3.5;            // crossfade length in seconds (equal-power)
  var EPOCH = 0;           // radio epoch (unix seconds); 0 = plain UTC
  var LEAD = 0.25;         // schedule sources slightly ahead when starting
  // frames = exact decoded length in sample frames (ffmpeg and Chrome decode these files identically, no MP3 padding)
  var TRACKS = [
    { src: '/media/radio/radio-01.mp3', frames: 7410446, title: 'Ethereal Dream - Lounge Chill Loop', artist: 'Sonican' },
    { src: '/media/radio/radio-02.mp3', frames: 6292302, title: 'Luxury Soft Ambient Background Music Hotel Lounge Zone', artist: 'Ivan_Luzan' },
    { src: '/media/radio/radio-03.mp3', frames: 7386750, title: 'Elegant lo-fi jazz fusion with dreamy piano', artist: 'Chelikok' },
    { src: '/media/radio/radio-04.mp3', frames: 5446350, title: 'Chill Lounge Soft Music', artist: 'Poradovskyi' },
    { src: '/media/radio/radio-05.mp3', frames: 2646431, title: 'Jazzy Chill - Peaceful Lounge Loop', artist: 'Sonican' },
    { src: '/media/radio/radio-06.mp3', frames: 7871850, title: 'Deep and Chill Lounge - Instrumental Edit', artist: 'Abydos_Music' },
    { src: '/media/radio/radio-07.mp3', frames: 5093550, title: 'Warm Ambient Calm Soft Inspiring Chill Lounge Music', artist: 'REDproductions' },
    { src: '/media/radio/radio-08.mp3', frames: 4930977, title: 'Cozy Chill Lounge Music', artist: 'Poradovskyi' },
    { src: '/media/radio/radio-09.mp3', frames: 4132061, title: 'Elegant in Lounge [Luxury, Background, Corporate, Loop]', artist: 'Sonican' }
  ];
  var N = TRACKS.length;
  var START = [], CYCLE = 0;
  (function () {
    for (var i = 0; i < N; i++) { TRACKS[i].dur = TRACKS[i].frames / SR; START.push(CYCLE); CYCLE += TRACKS[i].dur - XF; }
  })();

  var T = {
    en: { on: 'Music on', off: 'Music off', tipOn: 'Turn Kallubi Radio on', tipOff: 'Turn Kallubi Radio off',
          wait: 'Kallubi Radio starts after your next tap or click', err: 'Kallubi Radio could not be loaded' },
    de: { on: 'Musik an', off: 'Musik aus', tipOn: 'Kallubi Radio einschalten', tipOff: 'Kallubi Radio ausschalten',
          wait: 'Kallubi Radio startet nach Ihrem n\u00e4chsten Tippen oder Klick', err: 'Kallubi Radio konnte nicht geladen werden' }
  };
  var btn = document.getElementById('musicBtn'), txt = document.getElementById('musicTxt');
  if (!btn) return;
  function lang() { var l = document.documentElement.lang; if (l === 'de' || l === 'en') return l; try { var s = localStorage.getItem('kscan-lang'); if (s === 'de' || s === 'en') return s; } catch (e) {} return 'en'; }
  function t(k) { return T[lang()][k] || T.en[k]; }

  var want = false;        // user's choice (remembered)
  try { want = localStorage.getItem(KEY) === '1'; } catch (e) {}
  var M = { ctx: null, master: null, duckG: null, playing: false, waiting: false, error: false, ducks: 0,
            clockLast: null, clockOk: false, drift: 0, resyncs: 0, timer: null, voices: {}, bufs: {}, loads: {}, session: 0, late: 0 };

  function render() {
    btn.setAttribute('aria-pressed', String(!!want));
    btn.setAttribute('data-state', M.error ? 'error' : (want && M.waiting && !M.playing ? 'waiting' : (want ? 'on' : 'off')));
    var label = t(want ? 'off' : 'on');           // button text = what a click does (same pattern as the sound button)
    if (txt) txt.textContent = label;
    var tip = M.error ? t('err') : (want && M.waiting && !M.playing ? t('wait') : t(want ? 'tipOff' : 'tipOn'));
    btn.setAttribute('title', tip);
    btn.setAttribute('aria-label', label + ' \u2013 ' + tip);
  }

  /* ---------- radio timeline (UTC) ---------- */
  function utcNow() { return Date.now() / 1000; }
  // sample audio clock and wall clock as a pair (best of 3 tries with the smallest span)
  function clockPair() {
    var best = null;
    for (var n = 0; n < 3; n++) {
      var c1 = M.ctx.currentTime, u = utcNow(), c2 = M.ctx.currentTime;
      var span = c2 - c1;
      if (!best || span < best.span) best = { ctx: (c1 + c2) / 2, utc: u, span: span };
    }
    return best;
  }
  // The audio clock does not advance while the output device starts up (currentTime stays at baseLatency for a moment),
  // so sources scheduled in that moment would start late. Wait until the audio clock is really running.
  function clockRunning() {
    var c = M.ctx.currentTime;
    if (M.clockLast != null && c > M.clockLast + 0.005) M.clockOk = true;
    M.clockLast = c;
    return !!M.clockOk;
  }
  function radioPos(utc) { var p = (utc - EPOCH) % CYCLE; return p < 0 ? p + CYCLE : p; }
  // absolute radio time -> audio-context time, via an anchor pair sampled together
  function ctxOfAbs(abs) { return M.anchorCtx + (abs - M.anchorUtc); }
  function setAnchor() { var c1 = M.ctx.currentTime, u = utcNow(), c2 = M.ctx.currentTime; M.anchorCtx = (c1 + c2) / 2; M.anchorUtc = u; }
  // instance index: track i of cycle k starts at absolute radio time k*CYCLE + START[i]
  function absStart(k, i) { return k * CYCLE + START[i] + EPOCH; }
  function audibleInstances(utc) {
    var out = [], k0 = Math.floor((utc - EPOCH) / CYCLE);
    for (var k = k0 - 1; k <= k0 + 1; k++) for (var i = 0; i < N; i++) {
      var s = absStart(k, i), e = s + TRACKS[i].dur;
      if (s <= utc + 0.0005 && utc < e) out.push({ k: k, i: i, s: s, e: e });
    }
    return out;
  }

  /* crossfade envelope of a track at offset tau (s) into the track: equal-power fade-in over XF, fade-out over the last XF */
  var CURVE_N = 64;
  function env(tau, d) {
    if (tau <= 0) return 0;
    if (tau >= d) return 0;
    var g = 1;
    if (tau < XF) g = Math.sin(Math.PI / 2 * tau / XF);
    if (tau > d - XF) g = Math.min(g, Math.cos(Math.PI / 2 * (tau - (d - XF)) / XF));
    return g;
  }

  function ctxInit() {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    if (!M.ctx) {
      try { M.ctx = new C({ latencyHint: 'playback' }); } catch (e) { M.ctx = new C(); }
      M.master = M.ctx.createGain(); M.master.gain.value = 0.0001;          // on/off fades + volume
      M.duckG = M.ctx.createGain(); M.duckG.gain.value = 1;                // ducking (separate, never touches crossfades)
      M.master.connect(M.duckG); M.duckG.connect(M.ctx.destination);
      M.ctx.addEventListener('statechange', function () { if (M.ctx.state === 'running' && want && !M.playing) startRadio(); });
    }
    return true;
  }

  function loadTrack(i) {
    if (M.bufs[i]) return Promise.resolve(M.bufs[i]);
    if (M.loads[i]) return M.loads[i];
    var p = fetch(TRACKS[i].src, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.arrayBuffer();
    }).then(function (ab) {
      return new Promise(function (res, rej) { var q = M.ctx.decodeAudioData(ab, res, rej); if (q && q.then) q.then(res, rej); });
    }).then(function (buf) {
      // keep timing exact: if the browser's decoder yields a slightly different length, resample-free correction is not
      // possible, so just remember it; offsets are clamped when starting.
      M.bufs[i] = buf; delete M.loads[i]; return buf;
    }, function (e) { delete M.loads[i]; throw e; });
    M.loads[i] = p;
    return p;
  }

  /* schedule one track instance (k, i); buf must be decoded */
  function scheduleInstance(k, i) {
    var key = k + ':' + i;
    if (M.voices[key]) return;
    var buf = M.bufs[i]; if (!buf) return;
    var d = TRACKS[i].dur, s = absStart(k, i), e = s + d;
    var cp = clockPair(), now = cp.ctx, u = cp.utc;
    var when = now + (s - u);           // ctx time at which this instance starts (absolute radio time s)
    var offset = 0;
    if (when < now + 0.03) {            // instance already running (late join) -> start inside the buffer
      offset = (now + 0.03) - when; when = now + 0.03;
      if (offset > 0.06) M.late++;
    }
    if (offset >= d - 0.05) return;     // already over
    if (offset >= buf.duration - 0.01) return;
    var src = M.ctx.createBufferSource(); src.buffer = buf;
    var g = M.ctx.createGain();
    src.connect(g); g.connect(M.master);
    // envelope from offset to end
    var remain = Math.min(d, buf.duration) - offset;
    var curve = new Float32Array(CURVE_N);
    for (var c = 0; c < CURVE_N; c++) curve[c] = Math.max(0.00001, env(offset + remain * c / (CURVE_N - 1), d));
    curve[CURVE_N - 1] = 0.00001;
    try { g.gain.setValueCurveAtTime(curve, when, remain); } catch (err) { g.gain.setValueAtTime(env(offset + 0.01, d), when); }
    src.start(when, offset, remain + 0.05);
    var v = { k: k, i: i, src: src, g: g, s: s, e: e, when: when, offset: offset, dbg: { now: M.ctx.currentTime, u: utcNow(), perf: performance.timeOrigin / 1000 + performance.now() / 1000 } };
    M.voices[key] = v;
    src.onended = function () { try { src.disconnect(); g.disconnect(); } catch (er) {} if (M.voices[key] === v) delete M.voices[key]; tick(); };
  }

  /* make sure the audible instance(s) and the next one are loaded/scheduled; drop old buffers */
  /* drift check: compare where the playing source is with where the UTC radio timeline says it should be */
  function driftCheck() {
    var cp = clockPair();
    var worst = 0, any = false;
    Object.keys(M.voices).forEach(function (key) {
      var v = M.voices[key];
      if (v.when > cp.ctx) return;                  // not started yet
      var pos = v.offset + (cp.ctx - v.when), exp = cp.utc - v.s;
      var d = pos - exp; any = true;
      if (Math.abs(d) > Math.abs(worst)) worst = d;
    });
    M.drift = any ? worst : 0;
    if (any && Math.abs(worst) > 0.08 && M.resyncs < 5) {   // audio clock stalled at start-up or drifted -> realign
      M.resyncs++;
      Object.keys(M.voices).forEach(function (key) { var v = M.voices[key]; var t0 = M.ctx.currentTime;   // 30 ms fade on the old voice: no click when realigning
        try { v.g.gain.cancelScheduledValues(t0); v.g.gain.setTargetAtTime(0.00001, t0, 0.008); } catch (e) {}
        try { v.src.onended = null; v.src.stop(t0 + 0.04); } catch (e) {} });
      M.voices = {};
    }
  }
  function tick() {
    if (!want || !M.playing || !M.ctx || M.ctx.state !== 'running') return;
    if (!clockRunning()) { setTimeout(tick, 60); return; }
    driftCheck();
    var u = utcNow();
    var aud = audibleInstances(u);
    if (!aud.length) return;
    // current = latest-started audible instance; previous may still overlap during a crossfade
    aud.sort(function (a, b) { return a.s - b.s; });
    var cur = aud[aud.length - 1];
    var nextI = (cur.i + 1) % N, nextK = cur.i + 1 < N ? cur.k : cur.k + 1;
    var keep = {};
    aud.forEach(function (a) { keep[a.i] = 1; });
    // Preload/schedule the next track only once the current crossfade is over, so at most two decoded tracks are kept
    // (during a crossfade the two audible tracks are the "current" and the "next").
    var curEnd = cur.s + TRACKS[cur.i].dur;
    var wantNext = aud.length < 2 || (curEnd - u) < 30;   // ...but schedule it early if the current track ends within 30 s
    if (wantNext) keep[nextI] = 1;
    var sess = M.session;
    aud.concat(wantNext ? [{ k: nextK, i: nextI }] : []).forEach(function (a) {
      loadTrack(a.i).then(function () {
        if (sess !== M.session || !M.playing) return;
        scheduleInstance(a.k, a.i);
      }, function () { if (sess === M.session && !Object.keys(M.voices).length) { M.error = true; render(); } });
    });
    // free decoded buffers that are neither audible nor next
    Object.keys(M.bufs).forEach(function (i) { if (!keep[i]) delete M.bufs[i]; });
  }

  function startRadio() {
    if (!want || M.playing || !M.ctx || M.ctx.state !== 'running') return;
    M.playing = true; M.waiting = false; M.error = false; M.session++;
    disarmGesture();
    var now = M.ctx.currentTime;
    M.master.gain.cancelScheduledValues(now); M.master.gain.setValueAtTime(0.0001, now);
    M.master.gain.linearRampToValueAtTime(VOL, now + 2.0);        // soft fade-in
    tick();
    if (M.timer) clearInterval(M.timer);
    M.timer = setInterval(tick, 2000);                           // backup for onended (background tabs may throttle this; transitions are pre-scheduled)
    render();
  }
  function stopRadio(fade) {
    M.session++;
    if (M.timer) { clearInterval(M.timer); M.timer = null; }
    var f = fade == null ? 0.6 : fade;
    if (M.ctx) {
      var now = M.ctx.currentTime;
      M.master.gain.cancelScheduledValues(now); M.master.gain.setValueAtTime(Math.max(0.0001, M.master.gain.value), now);
      M.master.gain.linearRampToValueAtTime(0.0001, now + f);
      Object.keys(M.voices).forEach(function (key) { var v = M.voices[key]; try { v.src.stop(now + f + 0.05); } catch (e) {} });
    }
    M.voices = {}; M.playing = false;
  }

  /* autoplay blocked -> start on first user gesture */
  var GEST = ['pointerdown', 'touchend', 'keydown', 'click'];
  function onGesture() {
    if (!want) { disarmGesture(); return; }
    if (M.ctx && M.ctx.state !== 'running') M.ctx.resume().then(function () { startRadio(); }, function () {});
    else startRadio();
  }
  function armGesture() { if (M.waiting) return; M.waiting = true; GEST.forEach(function (ev) { window.addEventListener(ev, onGesture, { capture: true, passive: true }); }); render(); }
  function disarmGesture() { if (!M.waiting) return; M.waiting = false; GEST.forEach(function (ev) { window.removeEventListener(ev, onGesture, { capture: true }); }); }

  function enable() {
    if (!ctxInit()) { M.error = true; render(); return; }
    M.error = false;
    var ua = navigator.userActivation;   // skip resume() when there was no user gesture yet: avoids the browser's autoplay warning; armGesture() starts it later
    if (M.ctx.state !== 'running' && !(ua && !ua.isActive && !ua.hasBeenActive)) { try { var rp = M.ctx.resume(); if (rp && rp.catch) rp.catch(function () {}); } catch (e) {} }
    var u = utcNow(), aud = audibleInstances(u);
    aud.sort(function (a, b) { return a.s - b.s; });
    var cur = aud[aud.length - 1] || { i: 0 };
    var need = aud.map(function (a) { return loadTrack(a.i); });
    Promise.all(need).then(function () {
      if (!want) return;
      if (M.ctx.state === 'running') startRadio(); else armGesture();
    }, function () { M.error = true; render(); });
    // preload the next track in parallel (not blocking the start)
    var nx = (cur.i + 1) % N; loadTrack(nx).catch(function () {});
    render();
  }
  function disable() { disarmGesture(); stopRadio(0.6); render(); }

  btn.addEventListener('click', function () {
    want = !want;
    try { localStorage.setItem(KEY, want ? '1' : '0'); } catch (e) {}
    if (want) enable(); else disable();
  });

  /* tab back in foreground: some mobile browsers suspend audio in the background */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && want && M.ctx) {
      if (M.ctx.state !== 'running') M.ctx.resume().then(function () { if (!M.playing) startRadio(); else tick(); }, function () { armGesture(); });
      else tick();
    }
  });

  /* language follows <html lang> (set by live.js / shell.js) */
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  /* ducking while the new-block sound plays */
  function duck(seconds) {
    if (!M.playing || !M.ctx) return;
    var d = Math.max(0.3, +seconds || 1.9), now = M.ctx.currentTime, g = M.duckG.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(DUCK, now, 0.08);                 // smooth dip to 30 %
    g.setTargetAtTime(1, now + d, 0.45);                          // smooth fade back (~2 s)
    M.ducks++;
  }
  function stats() {
    var u = utcNow();
    var aud = audibleInstances(u).map(function (a) { return { track: a.i + 1, cycle: a.k, offset: +(u - a.s).toFixed(3) }; });
    var voices = Object.keys(M.voices).map(function (key) { var v = M.voices[key]; var ct = M.ctx.currentTime; return { track: v.i + 1, cycle: v.k, startsIn: +(v.when - ct).toFixed(3), pos: +(v.offset + (ct - v.when)).toFixed(3), expectPos: +(u - v.s).toFixed(3), gain: +v.g.gain.value.toFixed(4), dbg: v.dbg, s: v.s, offset0: v.offset, when: v.when, ct: ct }; });
    return { want: want, playing: M.playing, waiting: M.waiting, error: M.error, ctx: M.ctx ? M.ctx.state : 'none',
      utc: +u.toFixed(3), radioPos: +radioPos(u).toFixed(3), cycle: +CYCLE.toFixed(3), audible: aud, voices: voices,
      loaded: Object.keys(M.bufs).map(function (i) { return +i + 1; }),
      master: M.master ? +M.master.gain.value.toFixed(4) : null, duck: M.duckG ? +M.duckG.gain.value.toFixed(4) : null, ducks: M.ducks, late: M.late, drift: +M.drift.toFixed(3), resyncs: M.resyncs,
      decoded: Object.keys(M.bufs).map(function (i) { return { track: +i + 1, bufDur: +M.bufs[i].duration.toFixed(4), expected: +TRACKS[i].dur.toFixed(4) }; }) };
  }
  window.KallubiLiveMusic = { duck: duck, stats: stats, tracks: TRACKS, cycle: CYCLE, crossfade: XF, _tick: tick };

  render();
  if (want) { enable(); }      // remembered ON: try; if the browser blocks autoplay, armGesture waits for the first interaction
})();
