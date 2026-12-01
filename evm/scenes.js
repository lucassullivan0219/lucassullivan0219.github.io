/* Built-in synthetic video scenes for instant, asset-free EVM demonstration.
 * Each scene renders onto a 2D canvas at deterministic time t (seconds).
 */
(function (root) {
  'use strict';

  // Fast deterministic PRNG (Mulberry32) so sensor noise is realistic yet reproducible
  function hashNoise(x, y, frame) {
    var h = (x * 374761393 + y * 668265263 + frame * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return ((h & 0xffff) / 32768) - 1; // [-1, 1]
  }

  function clampByte(v) {
    return v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
  }

  // PPG-like heartbeat waveform: fundamental + subtle dicrotic notch
  function ppgWave(t, freq) {
    var ph = 2 * Math.PI * freq * t;
    return 0.78 * Math.sin(ph) + 0.22 * Math.sin(2 * ph - 1.05);
  }

  var SCENES = {
    pulse: {
      id: 'pulse',
      title: '脈搏膚色變化 (1.2 Hz / 72 BPM)',
      shortTitle: '脈搏膚色 (Color)',
      hint: '臉部膚色內嵌肉眼看不見的 ±1.4/255 血紅素光吸收脈動（1.20 Hz = 72 BPM）加上微弱相機雜訊；Color EVM 經 Gaussian 金字塔池化後還原明顯心跳泛紅。',
      expectedFreq: 1.2,
      defaultRoi: { x: 0.39, y: 0.31, w: 0.22, h: 0.20 },
      preset: {
        mode: 'color',
        filterType: 'butter',
        alpha: 55,
        fLow: 0.8,
        fHigh: 2.0,
        levels: 4,
        lambdaC: 16,
        chromAttenuation: 1.0
      },
      render: function (ctx, w, h, t, frameIdx) {
        // Calm neutral studio backdrop
        var bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#cfd6dc');
        bg.addColorStop(1, '#aeb8c2');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Subtle reference background grid
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        var step = Math.max(16, Math.round(w / 10));
        for (var gx = step; gx < w; gx += step) {
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
        }

        // Shoulders / collar (static)
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 1.02, w * 0.34, h * 0.24, 0, Math.PI, 0);
        ctx.fill();

        // Neck & face base skin (static base; exact sub-LSB PPG pulse is added in pixel loop below)
        var sig = ppgWave(t, 1.2);
        // Hemoglobin absorbs green strongly, blue moderately, red weakly -> realistic rPPG shift
        var dR =  0.50 * sig;
        var dG = -1.55 * sig;
        var dB = -0.80 * sig;

        var cx = w * 0.5;
        var cy = h * 0.48;
        var rx = w * 0.22;
        var ry = h * 0.32;

        ctx.fillStyle = 'rgb(205,162,138)';
        ctx.fillRect(cx - rx * 0.36, cy + ry * 0.72, rx * 0.72, h * 0.22);

        // Soft hair cap
        ctx.fillStyle = '#2d3138';
        ctx.beginPath();
        ctx.ellipse(cx, cy - ry * 0.14, rx * 1.06, ry * 0.96, 0, Math.PI * 0.98, Math.PI * 2.02);
        ctx.fill();

        // Face oval with gentle 3D lighting
        var grad = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.2, rx * 0.1, cx, cy, ry * 1.15);
        grad.addColorStop(0,    'rgb(234,192,166)');
        grad.addColorStop(0.65, 'rgb(219,174,148)');
        grad.addColorStop(1,    'rgb(188,145,121)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Minimalist facial features (static contrast anchors)
        ctx.fillStyle = 'rgba(42, 46, 52, 0.72)';
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.36, cy - ry * 0.04, rx * 0.09, ry * 0.045, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + rx * 0.36, cy - ry * 0.04, rx * 0.09, ry * 0.045, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(130, 88, 74, 0.45)';
        ctx.lineWidth = Math.max(1, w * 0.008);
        ctx.beginPath();
        ctx.arc(cx, cy + ry * 0.28, rx * 0.24, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();

        // Apply exact floating-point sub-LSB pulse + tiny sensor noise directly in pixel buffer
        // so spatial pooling cleanly recovers smooth sub-pixel color oscillation without 8-bit staircase
        var img = ctx.getImageData(0, 0, w, h);
        var d = img.data;
        var invRx2 = 1 / (rx * rx);
        var invRy2 = 1 / (ry * ry);
        for (var y = 0; y < h; y++) {
          var dy = y - cy;
          var dy2 = dy * dy * invRy2;
          for (var x = 0; x < w; x++) {
            var dx = x - cx;
            var dist2 = dx * dx * invRx2 + dy2;
            var idx = (y * w + x) << 2;
            // Mild camera sensor noise (±1.2 LSB) everywhere, plus smooth continuous PPG inside face mask
            var n = hashNoise(x, y, frameIdx) * 1.25;
            if (dist2 < 0.92) {
              var mask = dist2 < 0.65 ? 1 : (0.92 - dist2) / 0.27;
              d[idx]     = clampByte(d[idx]     + dR * mask + n);
              d[idx + 1] = clampByte(d[idx + 1] + dG * mask + n);
              d[idx + 2] = clampByte(d[idx + 2] + dB * mask + n);
            } else {
              d[idx]     = clampByte(d[idx]     + n * 0.7);
              d[idx + 1] = clampByte(d[idx + 1] + n * 0.7);
              d[idx + 2] = clampByte(d[idx + 2] + n * 0.7);
            }
          }
        }
        ctx.putImageData(img, 0, 0);
      }
    },

    vibration: {
      id: 'vibration',
      title: '亞像素微振動 (2.0 Hz · ±0.3 px)',
      shortTitle: '亞像素微振動 (Motion)',
      hint: '懸臂樑頂端與圓形靶標以 2.00 Hz、僅 ±0.30 像素水平微振（肉眼幾乎靜止）。Laplacian Motion EVM 將微小位移放大成清晰擺動；試著調高 α 或降低 λc 觀察邊緣偽影。',
      expectedFreq: 2.0,
      defaultRoi: { x: 0.56, y: 0.28, w: 0.14, h: 0.24 },
      preset: {
        mode: 'motion',
        filterType: 'butter',
        alpha: 28,
        fLow: 1.2,
        fHigh: 3.0,
        levels: 5,
        lambdaC: 18,
        chromAttenuation: 0.1
      },
      render: function (ctx, w, h, t) {
        // Crisp light engineering backdrop with static reference scale
        ctx.fillStyle = '#ecefe9';
        ctx.fillRect(0, 0, w, h);

        // Static reference grid (proves background stays motionless)
        ctx.strokeStyle = 'rgba(60, 72, 82, 0.14)';
        ctx.lineWidth = 1;
        var gStep = Math.max(14, Math.round(w / 12));
        for (var gx = gStep; gx < w; gx += gStep) {
          ctx.beginPath(); ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, h); ctx.stroke();
        }
        for (var gy = gStep; gy < h; gy += gStep) {
          ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(w, gy + 0.5); ctx.stroke();
        }

        // Fixed mounting pedestal at bottom
        var baseTop = h * 0.78;
        ctx.fillStyle = '#334155';
        ctx.fillRect(w * 0.30, baseTop, w * 0.40, h * 0.22);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(w * 0.30, baseTop, w * 0.40, 2);

        // Sub-pixel horizontal oscillation (0.30 px amplitude at 2.0 Hz)
        var shift = 0.30 * Math.sin(2 * Math.PI * 2.0 * t);

        // Cantilever beam bends smoothly from 0 at base to full shift at tip
        var cx = w * 0.50;
        var tipY = h * 0.24;
        var beamHalfW = w * 0.045;
        ctx.save();
        var beamGrad = ctx.createLinearGradient(cx - beamHalfW * 2, 0, cx + beamHalfW * 2, 0);
        beamGrad.addColorStop(0, '#cbd5e1');
        beamGrad.addColorStop(0.25, '#3b4a5a');
        beamGrad.addColorStop(0.5, '#64748b');
        beamGrad.addColorStop(0.75, '#3b4a5a');
        beamGrad.addColorStop(1, '#cbd5e1');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(cx - beamHalfW, baseTop);
        ctx.quadraticCurveTo(cx - beamHalfW + shift * 0.35, (baseTop + tipY) * 0.5, cx - beamHalfW + shift, tipY);
        ctx.lineTo(cx + beamHalfW + shift, tipY);
        ctx.quadraticCurveTo(cx + beamHalfW + shift * 0.35, (baseTop + tipY) * 0.5, cx + beamHalfW, baseTop);
        ctx.closePath();
        ctx.fill();

        // Soft-edged circular payload mass (smooth spatial gradient is ideal for linear EVM)
        var mx = cx + shift;
        var my = h * 0.36;
        var r = Math.min(w, h) * 0.19;
        var sphere = ctx.createRadialGradient(mx - r * 0.25, my - r * 0.25, r * 0.08, mx, my, r * 1.05);
        sphere.addColorStop(0, '#5a9be6');
        sphere.addColorStop(0.55, '#1f5fa8');
        sphere.addColorStop(0.88, '#143b69');
        sphere.addColorStop(1, 'rgba(20, 59, 105, 0)');
        ctx.fillStyle = sphere;
        ctx.beginPath();
        ctx.arc(mx, my, r * 1.05, 0, Math.PI * 2);
        ctx.fill();

        // Inner soft vertical stripe target for clear visual displacement cue
        var barGrad = ctx.createLinearGradient(mx - r * 0.42, 0, mx + r * 0.42, 0);
        barGrad.addColorStop(0, 'rgba(255,255,255,0)');
        barGrad.addColorStop(0.22, 'rgba(255,255,255,0.92)');
        barGrad.addColorStop(0.45, 'rgba(255,255,255,0)');
        barGrad.addColorStop(0.55, 'rgba(255,255,255,0)');
        barGrad.addColorStop(0.78, 'rgba(255,255,255,0.92)');
        barGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = barGrad;
        ctx.fillRect(mx - r * 0.42, my - r * 0.45, r * 0.84, r * 0.90);
        ctx.restore();
      }
    },

    'dual-freq': {
      id: 'dual-freq',
      title: '雙頻帶通選擇 (0.8 Hz vs 2.8 Hz)',
      shortTitle: '雙頻選擇性 (Bandpass)',
      hint: '左球以 0.80 Hz、右球以 2.80 Hz 同時微幅脈動與微振。調整帶通區間 [f_low, f_high] 到 0.5–1.3 Hz 或 2.2–3.5 Hz，觀察只放大其中一側的效果，並點擊右球移動 ROI 探針。',
      expectedFreq: 0.8,
      defaultRoi: { x: 0.21, y: 0.40, w: 0.14, h: 0.20 },
      preset: {
        mode: 'color',
        filterType: 'butter',
        alpha: 55,
        fLow: 0.5,
        fHigh: 1.3,
        levels: 4,
        lambdaC: 18,
        chromAttenuation: 1.0
      },
      render: function (ctx, w, h, t, frameIdx) {
        ctx.fillStyle = '#e7ece8';
        ctx.fillRect(0, 0, w, h);

        // Center divider line
        ctx.strokeStyle = 'rgba(40, 52, 60, 0.18)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.12);
        ctx.lineTo(w * 0.5, h * 0.88);
        ctx.stroke();
        ctx.setLineDash([]);

        var sigA = Math.sin(2 * Math.PI * 0.8 * t);
        var sigB = Math.sin(2 * Math.PI * 2.8 * t);

        var r = Math.min(w, h) * 0.21;
        var ax = w * 0.28 + 0.28 * sigA;
        var bx = w * 0.72 + 0.28 * sigB;
        var cy = h * 0.50;

        // Draw smooth shaded discs (works cleanly for both Color and Motion modes!)
        function drawDisc(cx, y, rad, baseR, baseG, baseB) {
          var g = ctx.createRadialGradient(cx - rad * 0.25, y - rad * 0.25, rad * 0.1, cx, y, rad * 1.04);
          g.addColorStop(0,   'rgb(' + clampByte(baseR + 26) + ',' + clampByte(baseG + 26) + ',' + clampByte(baseB + 26) + ')');
          g.addColorStop(0.75,'rgb(' + clampByte(baseR) + ',' + clampByte(baseG) + ',' + clampByte(baseB) + ')');
          g.addColorStop(0.95,'rgb(' + clampByte(baseR - 25) + ',' + clampByte(baseG - 25) + ',' + clampByte(baseB - 25) + ')');
          g.addColorStop(1,   'rgba(' + baseR + ',' + baseG + ',' + baseB + ',0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, y, rad * 1.04, 0, Math.PI * 2);
          ctx.fill();
        }

        drawDisc(ax, cy, r, 212, 168, 146);
        drawDisc(bx, cy, r, 152, 184, 210);

        // Labels
        ctx.fillStyle = '#3f4c54';
        ctx.font = '600 ' + Math.max(9, Math.round(h * 0.068)) + 'px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('A · 0.8 Hz', w * 0.28, h * 0.85);
        ctx.fillText('B · 2.8 Hz', w * 0.72, h * 0.85);

        // Sub-LSB continuous color modulation inside each disc + subtle dither
        var img = ctx.getImageData(0, 0, w, h);
        var d = img.data;
        var r2 = (r * 0.90) * (r * 0.90);
        for (var y = 0; y < h; y++) {
          var dy = y - cy;
          var dy2 = dy * dy;
          for (var x = 0; x < w; x++) {
            var idx = (y * w + x) << 2;
            var n = hashNoise(x, y, frameIdx) * 0.9;
            var da = (x - ax) * (x - ax) + dy2;
            var db = (x - bx) * (x - bx) + dy2;
            if (da < r2) {
              d[idx]     = clampByte(d[idx]     + 0.7 * sigA + n);
              d[idx + 1] = clampByte(d[idx + 1] - 1.6 * sigA + n);
              d[idx + 2] = clampByte(d[idx + 2] - 0.9 * sigA + n);
            } else if (db < r2) {
              d[idx]     = clampByte(d[idx]     - 1.3 * sigB + n);
              d[idx + 1] = clampByte(d[idx + 1] + 0.6 * sigB + n);
              d[idx + 2] = clampByte(d[idx + 2] + 1.5 * sigB + n);
            }
          }
        }
        ctx.putImageData(img, 0, 0);
      }
    }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SCENES;
  } else {
    root.EvmScenes = SCENES;
  }
})(typeof window !== 'undefined' ? window : globalThis);
