/* CoDrone site: tab routing, shared connection button, Probe tab, Fly tab, flow-diagram zoom, photo lightbox.
   Fly tab starts in DRY (nothing is sent to the drone except read-only Requests). WET needs a connection and a
   confirmation, and goes back to DRY on every page load and every connection loss. */
(function () {
  'use strict';
  var P = window.CDPacket, L = window.CDLink;
  var $ = function (id) { return document.getElementById(id); };
  var TABS = ['progress', 'kit', 'signal', 'probe', 'fly'];
  var ALIAS = { project: 'progress', hardware: 'kit', flow: 'signal', docs: 'progress' };   // old links keep working

  /* ---------- tabs ---------- */
  var flowLoaded = false;
  function route() {
    var m = /^#\/(\w+)(?:\/([\w-]+))?/.exec(location.hash), key = m && (ALIAS[m[1]] || m[1]), name = key && TABS.indexOf(key) >= 0 ? key : 'progress', sec = m && m[2];
    if (m && m[1] === 'docs' && !sec) sec = 'docs-top';
    TABS.forEach(function (t) {
      $('p-' + t).hidden = t !== name;
      var a = document.querySelector('.tabs a[data-tab=' + t + ']');
      if (t === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.classList.toggle('fly-on', name === 'fly');
    document.title = 'CoDrone · ' + name.toUpperCase();
    if (name === 'signal' && !flowLoaded) loadFlow();
    fly.onTab(name === 'fly');
    if (window.CDSite) window.CDSite.onRoute(name, sec);
    if (!sec) window.scrollTo(0, 0);
    if (window.NeonWall && window.NeonWall.refresh) window.NeonWall.refresh();   // bar height differs on FLY
  }
  window.CDRoute = function (tab, id) { var h = '#/' + tab + (id ? '/' + id : ''); if (location.hash === h) route(); else location.hash = h; };
  window.addEventListener('hashchange', route);

  /* ---------- shared connection button ---------- */
  var sup = L.support();
  $('btn-link').addEventListener('click', async function () {
    if (L.connected) { await L.disconnect(); return; }
    try { await L.connect(); } catch (e) { plog('sys', 'connect failed: ' + e.message); $('st-link').textContent = 'ERROR'; }
  });
  if (!sup.ok) { $('btn-link').disabled = true; $('st-link').textContent = 'NO SERIAL'; $('st-link').title = sup.text; }
  function setLinkUi() {
    var on = L.connected;
    $('btn-link').textContent = on ? 'DISCONNECT' : 'CONNECT';
    $('btn-link').classList.toggle('go', !on);
    $('st-link').textContent = on ? 'LINKED' : (sup.ok ? 'OFFLINE' : 'NO SERIAL');
    $('st-link').classList.toggle('on', on);
    document.querySelectorAll('button.ask,#btn-all').forEach(function (b) { b.disabled = !on; });
    $('sup').textContent = sup.text;
  }
  var replies = {};
  L.on('connect', function (info) { setLinkUi(); plog('sys', 'opened ' + info + ' at 57600 baud'); fly.onLink(true); });
  L.on('disconnect', function () { setLinkUi(); plog('sys', 'closed'); fly.onLink(false, false); });
  L.on('lost', function (why) { setLinkUi(); plog('sys', 'LOST: ' + why); fly.onLink(false, true); });
  L.on('error', function (m) { plog('sys', m); });
  L.on('tx', function (e) { if (!/^poll/.test(e.note)) plog('tx', '-> ' + P.hex(e.bytes) + (e.note ? '   ' + e.note : '')); });
  L.on('packet', function (p) {
    var src = p.from;
    replies[src] = (replies[src] || 0) + 1;
    var c = $('cnt-' + src); if (c) { c.textContent = replies[src]; c.classList.add('hit'); }
    $('rxn').textContent = L.rx + ' packets, ' + L.bytes + ' raw bytes, ' + L.bad + ' bad CRC';
    if (!fly.quietPacket(p)) plog('rx' + ((src === 0x30 || src === 0x31) ? ' link' : ''), '<- ' + nm(src, 'd') + ' to ' + nm(p.to, 'd') + '  ' + (P.DT_NAME[p.dataType] || '0x' + p.dataType.toString(16)) + ' [' + p.payload.length + '] ' + P.hex(p.payload) + decode(p));
    fly.onPacket(p);
  });
  function decode(p) {
    var e;
    if (p.dataType === P.DT.ERROR && (e = P.parseError(p.payload))) return '   = time ' + e.time + ' ms, sensor flags 0x' + e.sensorFlags.toString(16) + ', state flags 0x' + e.stateFlags.toString(16);
    if (p.dataType === P.DT.TIME_SYNC && (e = P.parseTimeSync(p.payload))) return '   = counter ' + e.time + ' (' + (e.time / 60000).toFixed(1) + ' min if ms)';
    if (p.dataType === P.DT.STATE && p.from === P.DEV.DRONE && (e = P.parseState(p.payload))) return '   = battery ' + e.battery + '%, flight ' + e.modeFlightName;
    if (p.dataType === P.DT.INFORMATION && (e = P.parseInformation(p.payload))) return '   = ' + e.modelName + ', firmware ' + e.version + ', built ' + e.date;
    if (p.dataType === P.DT.JOYSTICK && (e = P.parseJoystick(p.payload))) return '   = left (' + e.left.x + ',' + e.left.y + ') right (' + e.right.x + ',' + e.right.y + ')';
    if (p.dataType === P.DT.ACK && (e = P.parseAck(p.payload))) return '   = acks ' + (P.DT_NAME[e.dataType] || '0x' + e.dataType.toString(16)) + ', sender clock ' + e.time + ' ms';
    if (p.dataType === P.DT.PAIRING && (e = P.parsePairing(p.payload))) return '   = radio address ' + e.address.map(function (a) { return '0x' + a.toString(16).padStart(4, '0'); }).join(' ') + ', scramble ' + e.scramble + ', channels ' + e.channels.join(' ') + '  (private: do not post)';
    if (p.dataType === P.DT.RSSI && (e = P.parseRssi(p.payload))) return '   = ' + e.rssi + ' dBm (signed byte, unit assumed)';
    if (p.dataType === P.DT.LOST_CONNECTION && (e = P.parseLostConnection(p.payload))) return '   = neutral ' + e.timeNeutral + ', landing ' + e.timeLanding + ', stop ' + e.timeStop + ' (unit not documented, probably ms)';
    return '';
  }
  function nm(c) { return (P.DEV_NAME[c] || '?') + '(0x' + c.toString(16).padStart(2, '0') + ')'; }

  /* ---------- probe tab (read-only: Ping and Request only) ---------- */
  var logEl = $('plog'), lines = 0, last = { key: '', el: null, n: 0 };
  function stamp() { return new Date().toLocaleTimeString('zh-TW', { hour12: false }) + '  '; }
  function plog(cls, txt) {
    var key = cls + '|' + txt;
    if (last.el && last.key === key && last.el.parentNode === logEl) { last.n++; last.el.textContent = stamp() + txt + '   x' + last.n; return; }   // identical lines (the joystick stream) collapse into one
    var d = document.createElement('div'); d.className = cls;
    d.textContent = stamp() + txt; last = { key: key, el: d, n: 1 };
    logEl.appendChild(d); if (++lines > 500) { logEl.removeChild(logEl.firstChild); lines--; }
    logEl.scrollTop = logEl.scrollHeight;
  }
  var TARGETS = [[0x10, 'Drone'], [0x20, 'Controller'], [0x30, 'LinkClient'], [0x31, 'LinkServer']];
  var ASKS = [['PING', function (to) { return P.ping(to); }], ['INFO', function (to) { return P.request(P.DT.INFORMATION, to); }],
              ['STATE', function (to) { return P.request(P.DT.STATE, to); }], ['LOST', function (to) { return P.request(P.DT.LOST_CONNECTION, to); }],
              ['PAIR', function (to) { return P.request(P.DT.PAIRING, to); }], ['RSSI', function (to) { return P.request(P.DT.RSSI, to); }]];
  var grid = $('pgrid');
  TARGETS.forEach(function (t) {
    var w = document.createElement('span'); w.className = 'who'; w.innerHTML = '0x' + t[0].toString(16) + '<small>' + t[1] + '</small>'; grid.appendChild(w);
    ASKS.forEach(function (a) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn ask'; b.textContent = a[0]; b.disabled = true;
      b.addEventListener('click', function () { L.send(a[1](t[0]), a[0] + ' to ' + t[1]); }); grid.appendChild(b);
    });
    var c = document.createElement('span'); c.className = 'cnt'; c.id = 'cnt-' + t[0]; c.textContent = '0'; grid.appendChild(c);
  });
  $('btn-all').addEventListener('click', async function () {
    for (var i = 0; i < TARGETS.length; i++) for (var j = 0; j < ASKS.length; j++) { await L.send(ASKS[j][1](TARGETS[i][0]), ASKS[j][0] + ' to ' + TARGETS[i][1]); await new Promise(function (r) { setTimeout(r, 400); }); }
    plog('sys', 'run all done; replies by address: ' + TARGETS.map(function (t) { return '0x' + t[0].toString(16) + '=' + (replies[t[0]] || 0); }).join(', '));
  });
  $('btn-clear').addEventListener('click', function () { logEl.textContent = ''; lines = 0; });
  $('btn-copy').addEventListener('click', function () { try { navigator.clipboard.writeText(logEl.innerText).then(function () { $('btn-copy').textContent = 'COPIED'; }); } catch (e) {} });

  /* ---------- fly tab ---------- */
  var fly = (function () {
    var LIM_MIN = 20, LIM_MAX = 100;
    var s = { mode: 'DRY', airborne: false, limit: 50, pads: { l: { x: 0, y: 0 }, r: { x: 0, y: 0 } }, keys: {}, battery: null, flight: '-', alt: null,
              lastShow: 0, tabOn: false, wake: null, lastRxState: 0, stopTimer: null };
    var out = $('fout');

    function dz(v) { return Math.abs(v) < 0.06 ? 0 : v; }
    function sticks() {
      var kx = (s.keys.ArrowRight ? 1 : 0) - (s.keys.ArrowLeft ? 1 : 0), ky = (s.keys.ArrowUp ? 1 : 0) - (s.keys.ArrowDown ? 1 : 0);
      var ax = (s.keys.d ? 1 : 0) - (s.keys.a ? 1 : 0), ay = (s.keys.w ? 1 : 0) - (s.keys.s ? 1 : 0);
      var lx = Math.max(-1, Math.min(1, dz(s.pads.l.x) + ax)), ly = Math.max(-1, Math.min(1, dz(s.pads.l.y) + ay));
      var rx = Math.max(-1, Math.min(1, dz(s.pads.r.x) + kx)), ry = Math.max(-1, Math.min(1, dz(s.pads.r.y) + ky));
      // Mode 2: left stick = throttle (up) and yaw; right stick = pitch (up = forward) and roll. Yaw + means turn left in the vendor API.
      return { roll: rx, pitch: ry, yaw: -lx, throttle: ly };
    }
    function zero() { s.pads.l.x = s.pads.l.y = s.pads.r.x = s.pads.r.y = 0; s.keys = {}; drawPads(); }

    /* ---- pads ---- */
    function pad(el, which) {
      var nub = el.querySelector('.nub'), id = null;
      function setFrom(e) {
        var r = el.getBoundingClientRect(), x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = ((r.top + r.height / 2) - e.clientY) / (r.height / 2);
        var m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
        s.pads[which].x = x; s.pads[which].y = y; drawPads();
      }
      el.addEventListener('pointerdown', function (e) { if (id !== null) return; id = e.pointerId; try { el.setPointerCapture(id); } catch (err) {} el.classList.add('act'); setFrom(e); e.preventDefault(); });
      el.addEventListener('pointermove', function (e) { if (e.pointerId === id) setFrom(e); });
      function up(e) { if (e.pointerId !== id) return; id = null; el.classList.remove('act'); s.pads[which].x = 0; s.pads[which].y = 0; drawPads(); }
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    function drawPads() {
      [['l', $('padL')], ['r', $('padR')]].forEach(function (a) {
        var n = a[1].querySelector('.nub'); n.style.transform = 'translate(' + (s.pads[a[0]].x * 50) + '%,' + (-s.pads[a[0]].y * 50) + '%)';
      });
    }
    pad($('padL'), 'l'); pad($('padR'), 'r');
    window.addEventListener('keydown', function (e) { if (!s.tabOn) return; var k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (/^(w|a|s|d|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(k)) { s.keys[k] = true; e.preventDefault(); } });
    window.addEventListener('keyup', function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key; delete s.keys[k]; });

    /* In WET the drone's own State decides too: after LAND it is still in the air for a while, or the packet got lost. */
    function flying() { return s.airborne || (s.mode === 'WET' && /^(START|TAKEOFF|FLIGHT|LANDING|FLIP|REVERSE)$/.test(s.flight)); }

    /* ---- status band ---- */
    function ui() {
      $('f-mode-dry').setAttribute('aria-pressed', s.mode === 'DRY'); $('f-mode-wet').setAttribute('aria-pressed', s.mode === 'WET');
      $('f-link').textContent = L.connected ? 'LINKED' : 'OFFLINE'; $('f-link').classList.toggle('warn', !L.connected);
      $('f-bat').textContent = s.battery === null ? '--' : s.battery + '%';
      $('f-alt').textContent = s.alt === null ? '--' : s.alt + ' cm';
      $('f-state').textContent = s.airborne ? (s.flight === '-' ? 'AIRBORNE' : s.flight) : (s.flight === '-' ? 'GROUND' : s.flight);
      $('f-lim').textContent = s.limit + '%';
      $('btn-takeoff').disabled = flying(); $('btn-land').disabled = !(s.airborne || s.mode === 'WET');   // in WET, LAND can always be sent again
      $('f-mode-dry').disabled = $('f-mode-wet').disabled = flying();   // no DRY/WET switch in flight: LAND first
    }

    /* ---- sending ---- */
    function emitPacket(bytes, note) {
      if (s.mode === 'WET') return L.send(bytes, note);
      out.textContent = 'DRY: ' + note + '\n' + P.hex(bytes); plog('tx', '[DRY, not sent] ' + P.hex(bytes) + '   ' + note); return Promise.resolve(false);
    }
    function tick() {
      if (!s.tabOn || !s.airborne) return;
      var k = sticks(), pk = P.control(k.roll, k.pitch, k.yaw, k.throttle, s.limit / 100);
      if (s.mode === 'WET') L.send(pk, 'poll control');
      else { var now = Date.now(); if (now - s.lastShow > 200) { s.lastShow = now; out.textContent = 'DRY control (not sent)\nroll ' + P.i8(pk[6]) + '  pitch ' + P.i8(pk[7]) + '  yaw ' + P.i8(pk[8]) + '  throttle ' + P.i8(pk[9]); } }
    }
    setInterval(tick, 50);
    setInterval(function () {   // read-only telemetry while linked
      if (!L.connected || !s.tabOn) return;
      L.send(P.request(P.DT.STATE, P.DEV.DRONE), 'poll state');
      L.send(P.request(P.DT.ALTITUDE, P.DEV.DRONE), 'poll altitude');
    }, 700);

    $('btn-takeoff').addEventListener('click', function () {
      if (flying()) return;
      s.airborne = true; zero(); emitPacket(P.takeoff(), 'TAKE OFF'); ui();
    });
    $('btn-land').addEventListener('click', function () {
      if (!s.airborne && s.mode !== 'WET') return;
      s.airborne = false; zero(); emitPacket(P.landing(), 'LAND'); ui();
    });
    // HOLD TO STOP: 0.6 s press
    var stopBtn = $('btn-stop'), bar = stopBtn.querySelector('i');
    function stopCancel() { if (s.stopTimer) { clearTimeout(s.stopTimer.t); cancelAnimationFrame(s.stopTimer.raf); s.stopTimer = null; } bar.style.width = '0'; }
    stopBtn.addEventListener('pointerdown', function (e) {
      e.preventDefault(); stopCancel(); var t0 = performance.now(), T = 600, st = {};
      function frame() { var f = Math.min(1, (performance.now() - t0) / T); bar.style.width = (f * 100) + '%'; if (f < 1) st.raf = requestAnimationFrame(frame); }
      st.raf = requestAnimationFrame(frame);
      st.t = setTimeout(function () {
        s.stopTimer = null; bar.style.width = '0'; s.airborne = false; zero();
        var pks = P.motorStop(); pks.forEach(function (p, i) { emitPacket(p, 'MOTOR STOP ' + (i + 1) + '/2'); }); ui();
      }, T);
      s.stopTimer = st;
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { stopBtn.addEventListener(ev, stopCancel); });

    /* ---- DRY / WET ---- */
    $('f-mode-dry').addEventListener('click', function () { if (!flying() && s.mode !== 'DRY') { s.mode = 'DRY'; ui(); } });
    $('f-mode-wet').addEventListener('click', function () {
      if (s.airborne || s.mode === 'WET') return;
      if (!L.connected) { out.textContent = 'WET needs a linked controller. Press CONNECT first.'; return; }
      $('wetmodal').classList.add('show');
    });
    $('wet-no').addEventListener('click', function () { $('wetmodal').classList.remove('show'); });
    $('wet-yes').addEventListener('click', function () {
      $('wetmodal').classList.remove('show'); if (!L.connected || s.airborne) return; s.mode = 'WET'; ui(); out.textContent = 'WET: packets go to the drone.';
    });
    $('f-limit').addEventListener('input', function () {
      var v = Math.round(+this.value / 10) * 10; v = Math.max(LIM_MIN, Math.min(LIM_MAX, v));
      if (s.airborne && v > s.limit) v = s.limit;   // in the air the limit can only go down
      s.limit = v; this.value = v; ui();
    });

    /* ---- background, portrait, link loss ---- */
    function hold() { zero(); }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        hold();
        if (s.airborne) { s.airborne = false; if (s.mode === 'WET') L.send(P.landing(), 'LAND (page hidden)'); plog('sys', 'page hidden: LAND sent'); ui(); }
        releaseWake();
      } else if (s.tabOn) wake();
    });
    var mq = window.matchMedia('(orientation:portrait)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(function () { hold(); });
    $('alarm-ok').addEventListener('click', function () { $('alarm').classList.remove('show'); });

    function wake() { if (s.wake || !('wakeLock' in navigator)) return; navigator.wakeLock.request('screen').then(function (w) { s.wake = w; w.addEventListener('release', function () { s.wake = null; }); }).catch(function () {}); }
    function releaseWake() { if (s.wake) { try { s.wake.release(); } catch (e) {} s.wake = null; } }

    return {
      onTab: function (on) {
        s.tabOn = on; if (on) { wake(); ui(); } else { hold(); releaseWake(); if (s.airborne && s.mode === 'WET') { L.send(P.landing(), 'LAND (left Fly tab)'); } s.airborne = false; }
      },
      onLink: function (on, lost) {
        s.battery = null; s.alt = null; s.flight = '-';
        if (!on) {
          var was = s.airborne && s.mode === 'WET';
          s.mode = 'DRY'; s.airborne = false; zero();
          if (lost && (was || s.tabOn)) { $('alarm-msg').textContent = was ? 'CONTROLLER LOST — DRONE STATE UNKNOWN' : 'CONTROLLER LINK LOST'; $('alarm').classList.add('show'); }
        }
        ui();
      },
      quietPacket: function (p) { return (p.dataType === P.DT.STATE || p.dataType === P.DT.ALTITUDE) && p.from === P.DEV.DRONE && s.tabOn; },
      onPacket: function (p) {
        if (p.from !== P.DEV.DRONE) return;
        if (p.dataType === P.DT.STATE) { var st = P.parseState(p.payload); if (st) { s.battery = st.battery; s.flight = st.modeFlightName; ui(); } }
        else if (p.dataType === P.DT.ALTITUDE) { var a = P.parseAltitude(p.payload); if (a && isFinite(a.rangeHeight)) { s.alt = Math.round(a.rangeHeight * 100); ui(); } }
      }
    };
  })();

  /* ---------- flow diagram (loaded the first time the tab opens) ---------- */
  function loadScript(src) { return new Promise(function (res, rej) { var e = document.createElement('script'); e.src = src; e.onload = res; e.onerror = rej; document.head.appendChild(e); }); }
  function loadFlow() {
    flowLoaded = true;
    Promise.all([loadScript('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js'), loadScript('https://cdn.jsdelivr.net/npm/@panzoom/panzoom@4.5.1/dist/panzoom.min.js')]).then(function () {
      window.mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' });
      return window.mermaid.run({ querySelector: 'pre.mermaid' });
    }).then(initPanzoom).catch(function () { $('flowerr').hidden = false; });
  }
  function initPanzoom() {
    var box = $('flowbox'), view = $('flowview'), pan = $('flowpan'), fb = $('fullbtn'), pz = null;
    if (window.Panzoom) {
      pz = window.Panzoom(pan, { maxScale: 6, minScale: .4, step: .25, canvas: true });
      view.addEventListener('wheel', function (e) { if (box.classList.contains('full') || e.ctrlKey) { e.preventDefault(); pz.zoomWithWheel(e); } }, { passive: false });
    }
    function setFull(on) { box.classList.toggle('full', on); fb.textContent = on ? '離開全螢幕' : '全螢幕'; if (pz) setTimeout(function () { pz.reset(); }, 50); }
    box.querySelectorAll('[data-z]').forEach(function (b) {
      b.addEventListener('click', function () {
        var z = b.dataset.z;
        if (z === 'full') {
          var on = !box.classList.contains('full');
          if (on) { setFull(true); try { var p = box.requestFullscreen && box.requestFullscreen(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
          else { setFull(false); if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) {} } }
          return;
        }
        if (!pz) return; if (z === 'in') pz.zoomIn(); else if (z === 'out') pz.zoomOut(); else pz.reset();
      });
    });
    document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && box.classList.contains('full')) setFull(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('full') && !document.fullscreenElement) setFull(false); });
  }

  /* ---------- photo lightbox ---------- */
  (function () {
    var lb = $('lb'), im = $('lbimg');
    document.querySelectorAll('button.shot').forEach(function (b) { b.addEventListener('click', function () { var i = b.querySelector('img'); im.src = b.dataset.full; im.alt = i.alt; lb.hidden = false; $('lbclose').focus(); }); });
    function close() { lb.hidden = true; im.removeAttribute('src'); }
    $('lbclose').addEventListener('click', close); lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !lb.hidden) close(); });
  })();

  setLinkUi(); route();
})();
