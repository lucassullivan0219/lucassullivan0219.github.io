/* HiDPI Canvas plots for ROI waveform scope and real-time FFT spectrum. */
(function (root) {
  'use strict';

  function getTheme() {
    var cs = getComputedStyle(document.documentElement);
    return {
      surface: cs.getPropertyValue('--surface').trim() || '#ffffff',
      ink:     cs.getPropertyValue('--ink').trim()     || '#1e262c',
      muted:   cs.getPropertyValue('--muted').trim()   || '#5f6b72',
      rule:    cs.getPropertyValue('--rule').trim()    || '#ccd3ce',
      link:    cs.getPropertyValue('--link').trim()    || '#1f5fa8',
      c1:      cs.getPropertyValue('--c1').trim()      || '#2a78d6',
      c2:      cs.getPropertyValue('--c2').trim()      || '#d95926',
      band:    cs.getPropertyValue('--band').trim()    || 'rgba(31,95,168,0.10)'
    };
  }

  function prepCanvas(canvas) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(200, Math.round(rect.width));
    var h = Math.max(120, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  function meanOf(arr) {
    if (!arr.length) return 0;
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  function drawScope(canvas, rawSeries, magSeries, fps) {
    var p = prepCanvas(canvas);
    var ctx = p.ctx, w = p.w, h = p.h;
    var th = getTheme();

    ctx.fillStyle = th.surface;
    ctx.fillRect(0, 0, w, h);

    var padL = 44, padR = 12, padT = 22, padB = 24;
    var pw = w - padL - padR;
    var ph = h - padT - padB;

    // Grid
    ctx.strokeStyle = th.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gy = 0; gy <= 4; gy++) {
      var yy = padT + (ph * gy) / 4;
      ctx.moveTo(padL, yy + 0.5);
      ctx.lineTo(padL + pw, yy + 0.5);
    }
    ctx.stroke();

    var n = Math.min(rawSeries.length, magSeries.length);
    if (n < 2) {
      ctx.fillStyle = th.muted;
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.fillText('收集 ROI 訊號中…', padL + 8, padT + ph * 0.5);
      return;
    }

    var rawMean = meanOf(rawSeries);
    var magMean = meanOf(magSeries);

    // Auto-scale from magnified series so both waveforms share the exact same physical delta axis
    var maxAbs = 0.008;
    for (var i = 0; i < n; i++) {
      var a1 = Math.abs(magSeries[i] - magMean);
      var a2 = Math.abs(rawSeries[i] - rawMean);
      if (a1 > maxAbs) maxAbs = a1;
      if (a2 > maxAbs) maxAbs = a2;
    }
    maxAbs *= 1.18;

    function plotLine(series, mean, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (var k = 0; k < n; k++) {
        var x = padL + (k / (n - 1)) * pw;
        var norm = (series[k] - mean) / maxAbs;
        var y = padT + ph * 0.5 - norm * (ph * 0.46);
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Draw raw signal first (muted/thin) and amplified signal on top (accent/bold)
    plotLine(rawSeries, rawMean, th.muted, 1.5);
    plotLine(magSeries, magMean, th.c2, 2.0);

    // Axis labels
    ctx.fillStyle = th.muted;
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('+' + (maxAbs * 255).toFixed(1), padL - 5, padT + 9);
    ctx.fillText('0', padL - 5, padT + ph * 0.5 + 4);
    ctx.fillText('-' + (maxAbs * 255).toFixed(1), padL - 5, padT + ph - 1);

    var durSec = (n - 1) / Math.max(1, fps);
    ctx.textAlign = 'left';
    ctx.fillText('-' + durSec.toFixed(1) + ' s', padL, h - 7);
    ctx.textAlign = 'right';
    ctx.fillText('0 s (Δ intensity / 255)', padL + pw, h - 7);

    // Legend
    ctx.textAlign = 'left';
    ctx.fillStyle = th.muted;
    ctx.fillRect(padL, 8, 12, 2);
    ctx.fillText('原始 ROI', padL + 16, 13);
    ctx.fillStyle = th.c2;
    ctx.fillRect(padL + 84, 7, 12, 3);
    ctx.fillStyle = th.ink;
    ctx.fillText('EVM 放大後', padL + 100, 13);
  }

  function drawSpectrum(canvas, spec, fLow, fHigh, maxFreqDisplay) {
    var p = prepCanvas(canvas);
    var ctx = p.ctx, w = p.w, h = p.h;
    var th = getTheme();

    ctx.fillStyle = th.surface;
    ctx.fillRect(0, 0, w, h);

    var padL = 40, padR = 12, padT = 22, padB = 24;
    var pw = w - padL - padR;
    var ph = h - padT - padB;
    var fMax = Math.max(maxFreqDisplay || 6, fHigh * 1.25);

    // Shaded passband [fLow, fHigh]
    var xLow = padL + Math.max(0, Math.min(1, fLow / fMax)) * pw;
    var xHigh = padL + Math.max(0, Math.min(1, fHigh / fMax)) * pw;
    ctx.fillStyle = th.band;
    ctx.fillRect(xLow, padT, Math.max(1, xHigh - xLow), ph);

    // Grid
    ctx.strokeStyle = th.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gy = 0; gy <= 3; gy++) {
      var yy = padT + (ph * gy) / 3;
      ctx.moveTo(padL, yy + 0.5);
      ctx.lineTo(padL + pw, yy + 0.5);
    }
    var tickStep = fMax <= 6 ? 1 : 2;
    for (var fTick = 0; fTick <= fMax + 1e-6; fTick += tickStep) {
      var xt = padL + (fTick / fMax) * pw;
      ctx.moveTo(xt + 0.5, padT);
      ctx.lineTo(xt + 0.5, padT + ph);
    }
    ctx.stroke();

    // Frequency ticks
    ctx.fillStyle = th.muted;
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (var fLbl = 0; fLbl <= fMax + 1e-6; fLbl += tickStep) {
      var xl = padL + (fLbl / fMax) * pw;
      ctx.fillText(fLbl.toFixed(0) + ' Hz', xl, h - 7);
    }

    if (!spec || !spec.freqs.length) {
      ctx.textAlign = 'left';
      ctx.fillText('等待累積 FFT 樣本…', padL + 8, padT + ph * 0.5);
      return;
    }

    var freqs = spec.freqs;
    var mags = spec.mags;
    var maxMag = 1e-5;
    for (var i = 1; i < freqs.length; i++) {
      if (freqs[i] > fMax) break;
      if (mags[i] > maxMag) maxMag = mags[i];
    }
    maxMag *= 1.15;

    // Area fill + curve
    ctx.beginPath();
    ctx.moveTo(padL, padT + ph);
    var lastX = padL;
    for (var k = 0; k < freqs.length; k++) {
      if (freqs[k] > fMax) break;
      var x = padL + (freqs[k] / fMax) * pw;
      var y = padT + ph - (mags[k] / maxMag) * ph;
      ctx.lineTo(x, y);
      lastX = x;
    }
    ctx.lineTo(lastX, padT + ph);
    ctx.closePath();
    ctx.fillStyle = 'rgba(42, 120, 214, 0.16)';
    ctx.fill();

    ctx.beginPath();
    for (var j = 0; j < freqs.length; j++) {
      if (freqs[j] > fMax) break;
      var x2 = padL + (freqs[j] / fMax) * pw;
      var y2 = padT + ph - (mags[j] / maxMag) * ph;
      if (j === 0) ctx.moveTo(x2, y2);
      else ctx.lineTo(x2, y2);
    }
    ctx.strokeStyle = th.c1;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Passband dashed markers
    ctx.strokeStyle = th.link;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(xLow + 0.5, padT); ctx.lineTo(xLow + 0.5, padT + ph);
    ctx.moveTo(xHigh + 0.5, padT); ctx.lineTo(xHigh + 0.5, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    // Peak marker inside passband
    if (spec.peakFreq > 0 && spec.peakFreq <= fMax && spec.peakMag > 1e-4) {
      var px = padL + (spec.peakFreq / fMax) * pw;
      var py = padT + ph - (spec.peakMag / maxMag) * ph;
      ctx.fillStyle = th.c2;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();

      var label = spec.peakFreq.toFixed(2) + ' Hz (' + Math.round(spec.peakBpm) + ' BPM)';
      ctx.fillStyle = th.ink;
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = px > padL + pw * 0.65 ? 'right' : 'left';
      ctx.fillText(label, px + (px > padL + pw * 0.65 ? -7 : 7), Math.max(padT + 11, py - 4));
    }

    // Header legend
    ctx.textAlign = 'left';
    ctx.fillStyle = th.muted;
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.fillText('通帶 ' + fLow.toFixed(2) + '–' + fHigh.toFixed(2) + ' Hz', padL, 13);
  }

  var api = { drawScope: drawScope, drawSpectrum: drawSpectrum };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.EvmPlots = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
