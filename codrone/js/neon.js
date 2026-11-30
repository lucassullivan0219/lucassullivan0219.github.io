/* Neon fluted wall, v0.6 — installed the way the Arasaka Tower server corridors do it
   (Bartosz Czechowski lighting renders 8 and 14): a recessed horizontal channel cut through the wall,
   a saturated red strip inside it (no white core), and the light washing along the panels with distance falloff.
   Two channels: one under the ceiling, one at floor level. Turn-on: the strip lights from the centre outward,
   then the wash fades up. No flicker. */
(function () {
  var P = 22;                                   // flute period (CSS px)
  var STRIP = [255, 34, 34];                    // strip itself: saturated red, slightly warm
  var HALO = [205, 0, 24];                      // glow / wash: deep red
  var base, light, gB, gL, W, H, dpr, level = 0.6, raf = 0, t0 = 0;
  var DUR = 1600;

  function c(rgb, a) { return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')'; }
  function ease(x) { return 1 - Math.pow(1 - x, 3); }

  function setup() {
    base = document.getElementById('nb'); light = document.getElementById('nl');
    if (!base || !light) return false;
    gB = base.getContext('2d'); gL = light.getContext('2d'); return true;
  }
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = window.innerWidth; H = window.innerHeight;
    [base, light].forEach(function (cv) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; });
    gB.setTransform(dpr, 0, 0, dpr, 0, 0); gL.setTransform(dpr, 0, 0, dpr, 0, 0);
    TOP = topY();
  }
  function bottomY() {                         // keep the floor channel above the preview toolbar
    var bar = document.querySelector('.sw-bar'); var h = bar ? bar.getBoundingClientRect().height : 0;
    return H - h - GAP;
  }
  var GAP = 22;                                 // channel centre to its edge: the bottom channel sits GAP above the screen bottom
  var TOP = 26;                                 // ceiling channel centre: GAP below the bottom of the tab bar (set in size())
  function topY() { var b = document.querySelector('.bar'); return (b ? b.offsetHeight : 0) + GAP; }

  function slot(y) {                            // the cut: a dark recessed channel interrupting the flutes
    var g = gB;
    g.fillStyle = '#020202'; g.fillRect(0, y - 6, W, 12);
    var lip = g.createLinearGradient(0, y - 6, 0, y + 6);
    lip.addColorStop(0, 'rgba(255,255,255,.10)'); lip.addColorStop(0.15, 'rgba(255,255,255,0)');
    lip.addColorStop(0.85, 'rgba(0,0,0,0)'); lip.addColorStop(1, 'rgba(255,255,255,.06)');
    g.fillStyle = lip; g.fillRect(0, y - 6, W, 12);
  }

  function drawBase() {
    var g = gB;
    g.fillStyle = '#08080a'; g.fillRect(0, 0, W, H);
    for (var x = 0; x < W; x += P) {
      var lg = g.createLinearGradient(x, 0, x + P, 0);
      lg.addColorStop(0, '#050506'); lg.addColorStop(0.14, '#111113'); lg.addColorStop(0.46, '#18181b');
      lg.addColorStop(0.8, '#0e0e10'); lg.addColorStop(1, '#040405');
      g.fillStyle = lg; g.fillRect(x, 0, P, H);
    }
    var v = g.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, 'rgba(0,0,0,.35)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    slot(TOP); slot(bottomY());
  }

  // wash along the flutes from a channel at y, going down (dir=1) or up (dir=-1)
  function wash(y, dir, k, reach, x0, x1) {
    var g = gL;
    var y2 = y + dir * reach;
    var a = g.createLinearGradient(0, y, 0, y2);
    a.addColorStop(0, c(HALO, k)); a.addColorStop(0.08, c(HALO, k * 0.55)); a.addColorStop(0.3, c(HALO, k * 0.18)); a.addColorStop(1, c(HALO, 0));
    var top = Math.min(y, y2), h = Math.abs(reach);
    for (var x = Math.floor(x0 / P) * P; x < x1; x += P) {
      g.fillStyle = a;
      g.fillRect(x + P * 0.2, top, P * 0.55, h);            // crest of the flute catches the light
      g.globalAlpha = 0.35; g.fillRect(x, top, P, h); g.globalAlpha = 1;   // grooves get a little
    }
  }

  function strip(y, x0, x1, k) {
    var g = gL;
    g.save();
    g.filter = 'blur(14px)'; g.fillStyle = c(HALO, 0.5 * k); g.fillRect(x0, y - 10, x1 - x0, 20);
    g.filter = 'blur(5px)'; g.fillStyle = c(HALO, 0.8 * k); g.fillRect(x0, y - 4, x1 - x0, 8);
    g.filter = 'none';
    g.fillStyle = c(STRIP, 0.95 * k); g.fillRect(x0, y - 1.5, x1 - x0, 3);
    g.restore();
  }

  function frame(p) {                           // p: 0..1 turn-on progress
    var g = gL; g.clearRect(0, 0, W, H);
    var e = ease(Math.min(1, p * 1.25));        // strip spreads from the centre
    var half = (W / 2) * e, x0 = W / 2 - half, x1 = W / 2 + half;
    var w = ease(Math.max(0, (p - 0.35) / 0.65)); // wash fades up after the strip
    var k = level;
    var yb = bottomY();
    if (w > 0) { wash(TOP + 6, 1, 0.55 * k * w, 220, x0, x1); wash(yb - 6, -1, 0.5 * k * w, 200, x0, x1); }
    strip(TOP, x0, x1, k); strip(yb, x0, x1, k);
  }

  function animate() {
    cancelAnimationFrame(raf);
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { frame(1); return; }
    t0 = performance.now();
    (function step(now) { var p = Math.min(1, (now - t0) / DUR); frame(p); if (p < 1) raf = requestAnimationFrame(step); })(t0);
  }

  function draw(anim) { size(); drawBase(); if (anim) animate(); else frame(1); }

  window.NeonWall = {
    init: function () {
      if (!setup()) return; draw(true);
      var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { draw(false); }, 120); });
    },
    level: function (v) { level = v; if (gL) frame(1); },
    replay: function () { if (gL) animate(); },
    refresh: function () { if (gL) draw(false); }
  };
})();
