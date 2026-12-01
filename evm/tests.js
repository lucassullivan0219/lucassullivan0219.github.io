/* Automated browser test suite for EvmEngine (mirrors circuit-sim/tests.js pattern). */
(function (root) {
  'use strict';

  var E = root.EvmEngine;

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  function approx(a, b, tol, label) {
    if (Math.abs(a - b) > tol) {
      throw new Error((label || 'mismatch') + ': got ' + a.toFixed(6) + ', expected ' + b.toFixed(6) + ' (tol ' + tol + ')');
    }
  }

  // Deterministic LCG PRNG for reproducible tests
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Steady-state RMS amplitude gain of a 1-element bandpass bank at frequency f
  function measureFilterGain(coeff, f, fs) {
    var bank = E.createBandpassBank(1, coeff);
    var x = new Float32Array(1);
    var total = Math.round(fs * 12);
    var start = Math.round(fs * 6);
    var sumSq = 0;
    var count = 0;
    for (var n = 0; n < total; n++) {
      x[0] = Math.sin((2 * Math.PI * f * n) / fs);
      var out = E.stepBandpassBank(bank, x);
      if (n >= start) {
        sumSq += out[0] * out[0];
        count++;
      }
    }
    return Math.sqrt((2 * sumSq) / count);
  }

  var TESTS = [
    {
      name: '1. RGB ↔ NTSC YIQ 往返轉換精確度（無量化偏差）',
      fn: function () {
        var rng = makeRng(42);
        var samples = [
          [0, 0, 0], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255],
          [219, 174, 148], [31, 95, 168], [128, 128, 128]
        ];
        for (var k = 0; k < 100; k++) {
          samples.push([(rng() * 256) | 0, (rng() * 256) | 0, (rng() * 256) | 0]);
        }
        var rgba = new Uint8ClampedArray(samples.length * 4);
        for (var i = 0; i < samples.length; i++) {
          rgba[i * 4]     = samples[i][0];
          rgba[i * 4 + 1] = samples[i][1];
          rgba[i * 4 + 2] = samples[i][2];
          rgba[i * 4 + 3] = 255;
        }
        var yiq = E.rgbaToYiq(rgba);
        var back = E.yiqToRgba(yiq);
        var maxDiff = 0;
        for (var j = 0; j < rgba.length; j++) {
          var d = Math.abs(back[j] - rgba[j]);
          if (d > maxDiff) maxDiff = d;
        }
        assert(maxDiff === 0, 'Expected exact uint8 round-trip, got maxDiff=' + maxDiff);
        return '108 組色碼往返最大誤差 0 LSB';
      }
    },

    {
      name: '2. Gaussian 金字塔均勻場守恆（奇數尺寸 47×31）',
      fn: function () {
        var w = 47, h = 31;
        var img = new Float32Array(w * h * 3);
        for (var i = 0; i < img.length; i += 3) {
          img[i] = 0.62; img[i + 1] = -0.14; img[i + 2] = 0.09;
        }
        var pyr = E.buildGaussianPyramid(img, w, h, 4);
        var cur = pyr[pyr.length - 1];
        for (var l = pyr.length - 2; l >= 0; l--) {
          cur = E.pyrUp(cur.data, cur.w, cur.h, pyr[l].w, pyr[l].h);
        }
        var maxErr = 0;
        for (var k = 0; k < img.length; k++) {
          var e = Math.abs(cur.data[k] - img[k]);
          if (e > maxErr) maxErr = e;
        }
        assert(maxErr < 1e-5, 'Constant field drifted: maxErr=' + maxErr);
        return '4 層降採樣再上採樣最大誤差 ' + maxErr.toExponential(2);
      }
    },

    {
      name: '3. Laplacian 金字塔無失真重建（奇數質數尺寸 73×51）',
      fn: function () {
        var rng = makeRng(1337);
        var w = 73, h = 51;
        var img = new Float32Array(w * h * 3);
        for (var i = 0; i < img.length; i++) img[i] = rng() * 2 - 1;
        var lap = E.buildLaplacianPyramid(img, w, h, 5);
        var rec = E.collapseLaplacianPyramid(lap);
        assert(rec.w === w && rec.h === h, 'Reconstructed size mismatch');
        var maxErr = 0;
        for (var k = 0; k < img.length; k++) {
          var e = Math.abs(rec.data[k] - img[k]);
          if (e > maxErr) maxErr = e;
        }
        assert(maxErr < 1e-5, 'Laplacian reconstruction error too large: ' + maxErr);
        return '5 層隨機紋理重建最大誤差 ' + maxErr.toExponential(2);
      }
    },

    {
      name: '4. Butterworth 與 1st-IIR 零暫態開機及 DC 抑制',
      fn: function () {
        var cButter = E.designButterworthBandpass(0.8, 2.0, 30);
        var cIir = E.designFirstOrderIIR(0.8, 2.0, 30);
        var b1 = E.createBandpassBank(3, cButter);
        var b2 = E.createBandpassBank(3, cIir);
        var dc = new Float32Array([0.75, -0.22, 0.18]);
        var maxB = 0, maxI = 0;
        for (var n = 0; n < 120; n++) {
          var o1 = E.stepBandpassBank(b1, dc);
          var o2 = E.stepBandpassBank(b2, dc);
          for (var c = 0; c < 3; c++) {
            if (Math.abs(o1[c]) > maxB) maxB = Math.abs(o1[c]);
            if (Math.abs(o2[c]) > maxI) maxI = Math.abs(o2[c]);
          }
        }
        assert(maxB < 1e-5, 'Butterworth DC leak: ' + maxB);
        assert(maxI < 1e-5, 'IIR1 DC leak: ' + maxI);
        return 'DC 全程最大殘餘 Butter=' + maxB.toExponential(1) + ', IIR1=' + maxI.toExponential(1);
      }
    },

    {
      name: '5. 2 階 Butterworth 帶通頻率響應（中心 0 dB、截止 -3 dB、阻帶衰減）',
      fn: function () {
        var fl = 1.0, fh = 2.5, fs = 30;
        var coeff = E.designButterworthBandpass(fl, fh, fs);
        var f0 = Math.sqrt(fl * fh);
        var gCenter = measureFilterGain(coeff, f0, fs);
        var gLow    = measureFilterGain(coeff, fl, fs);
        var gHigh   = measureFilterGain(coeff, fh, fs);
        var gStopLo = measureFilterGain(coeff, 0.15, fs);
        var gStopHi = measureFilterGain(coeff, 8.0, fs);

        approx(gCenter, 1.0, 0.03, 'center gain');
        approx(gLow, Math.SQRT1_2, 0.03, 'fLow -3dB gain');
        approx(gHigh, Math.SQRT1_2, 0.03, 'fHigh -3dB gain');
        assert(gStopLo < 0.25, 'Low stopband not attenuated: ' + gStopLo);
        assert(gStopHi < 0.25, 'High stopband not attenuated: ' + gStopHi);
        return '中心=' + gCenter.toFixed(3) + ', fl=' + gLow.toFixed(3) + ', fh=' + gHigh.toFixed(3) + ', 阻帶=' + gStopLo.toFixed(3) + '/' + gStopHi.toFixed(3);
      }
    },

    {
      name: '6. Motion 空間波長 λc 衰減係數單調性與極端層歸零',
      fn: function () {
        var aSmall = E.computeSpatialAlphas(240, 180, 5, 30, 16, 2.0);
        var aLarge = E.computeSpatialAlphas(240, 180, 5, 30, 80, 2.0);
        assert(aSmall[0] === 0 && aSmall[4] === 0, 'Finest and coarsest levels must be 0');
        assert(aLarge[0] === 0 && aLarge[4] === 0, 'Finest and coarsest levels must be 0');
        assert(aLarge[1] <= aLarge[2] && aLarge[2] <= aLarge[3] && aLarge[3] <= 30, 'Non-monotonic alphas: ' + Array.from(aLarge));
        assert(aLarge[1] < aSmall[1], 'Higher lambdaC should attenuate finer bands more strongly');
        return 'λc=16 → [' + Array.from(aSmall).map(function (v) { return v.toFixed(1); }).join(', ') +
               ']；λc=80 → [' + Array.from(aLarge).map(function (v) { return v.toFixed(1); }).join(', ') + ']';
      }
    },

    {
      name: '7. 端到端 Color EVM：放大 1.2 Hz 脈搏並抑制 5.0 Hz 帶外干擾',
      fn: function () {
        var w = 64, h = 48, fps = 30, frames = 180;
        var proc = new E.EvmProcessor({
          width: w, height: h, fps: fps,
          mode: 'color', filterType: 'butter',
          alpha: 35, fLow: 0.8, fHigh: 1.8, levels: 3, chromAttenuation: 1.0
        });
        var src = new Uint8ClampedArray(w * h * 4);
        var out = new Uint8ClampedArray(w * h * 4);
        var roi = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
        var rawG = [], magG = [];

        for (var n = 0; n < frames; n++) {
          var t = n / fps;
          var inBand = 1.5 * Math.sin(2 * Math.PI * 1.2 * t);
          var outBand = 1.5 * Math.sin(2 * Math.PI * 5.0 * t);
          // Smooth gradient across x so 8-bit quantization preserves continuous fractional mean
          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              var idx = (y * w + x) << 2;
              var grad = (x / w) * 12;
              src[idx]     = 200;
              src[idx + 1] = Math.round(160 + grad + inBand + outBand);
              src[idx + 2] = 140;
              src[idx + 3] = 255;
            }
          }
          proc.processFrame(src, out);
          if (n >= 60) {
            rawG.push(E.sampleRoiRgb(src, w, h, roi).g);
            magG.push(E.sampleRoiRgb(out, w, h, roi).g);
          }
        }

        var specMag = E.computeSpectrum(magG, fps, 0.5, 6.0);
        var specRaw = E.computeSpectrum(rawG, fps, 0.5, 6.0);
        approx(specMag.peakFreq, 1.2, 0.08, 'Color EVM peak freq');

        // Compare 1.2 Hz bin vs 5.0 Hz bin magnitude in magnified output
        var mag12 = 0, mag50 = 0, raw12 = 0;
        for (var b = 0; b < specMag.freqs.length; b++) {
          var f = specMag.freqs[b];
          if (Math.abs(f - 1.2) < 0.12 && specMag.mags[b] > mag12) mag12 = specMag.mags[b];
          if (Math.abs(f - 5.0) < 0.12 && specMag.mags[b] > mag50) mag50 = specMag.mags[b];
          if (Math.abs(f - 1.2) < 0.12 && specRaw.mags[b] > raw12) raw12 = specRaw.mags[b];
        }
        var ampRatio = mag12 / Math.max(1e-6, raw12);
        var rejRatio = mag12 / Math.max(1e-6, mag50);
        assert(ampRatio > 15, 'Expected >15x amplification at 1.2 Hz, got ' + ampRatio.toFixed(1));
        assert(rejRatio > 5, 'Expected >5x out-of-band rejection vs 5.0 Hz, got ' + rejRatio.toFixed(1));
        return '檢出主頻 ' + specMag.peakFreq.toFixed(2) + ' Hz，1.2 Hz 放大 ' + ampRatio.toFixed(1) + '×，相對 5 Hz 抑制度 ' + rejRatio.toFixed(1) + '×';
      }
    },

    {
      name: '8. 端到端 Motion EVM：放大 2.0 Hz 亞像素平移邊緣且無 NaN',
      fn: function () {
        var w = 64, h = 48, fps = 30, frames = 150;
        var proc = new E.EvmProcessor({
          width: w, height: h, fps: fps,
          mode: 'motion', filterType: 'butter',
          alpha: 25, fLow: 1.2, fHigh: 3.0, levels: 4, lambdaC: 14, chromAttenuation: 0.1
        });
        var src = new Uint8ClampedArray(w * h * 4);
        var out = new Uint8ClampedArray(w * h * 4);
        var roi = { x: 0.44, y: 0.25, w: 0.16, h: 0.5 };
        var rawY = [], magY = [];

        for (var n = 0; n < frames; n++) {
          var t = n / fps;
          var x0 = w * 0.5 + 0.25 * Math.sin(2 * Math.PI * 2.0 * t);
          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              var v = Math.round(50 + 155 * (0.5 + 0.5 * Math.tanh((x - x0) / 4.5)));
              var idx = (y * w + x) << 2;
              src[idx] = v; src[idx + 1] = v; src[idx + 2] = v; src[idx + 3] = 255;
            }
          }
          proc.processFrame(src, out);
          for (var k = 0; k < proc.outYiq.length; k++) {
            assert(Number.isFinite(proc.outYiq[k]), 'Non-finite value in outYiq');
          }
          if (n >= 50) {
            rawY.push(E.sampleRoiRgb(src, w, h, roi).y);
            magY.push(E.sampleRoiRgb(out, w, h, roi).y);
          }
        }

        function std(arr) {
          var m = arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
          var v = arr.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / arr.length;
          return Math.sqrt(v);
        }
        var rawStd = std(rawY);
        var magStd = std(magY);
        var ratio = magStd / Math.max(1e-6, rawStd);
        var spec = E.computeSpectrum(magY, fps, 0.8, 5.0);

        assert(ratio > 5, 'Expected >5x edge luminance amplification, got ' + ratio.toFixed(1));
        approx(spec.peakFreq, 2.0, 0.10, 'Motion EVM peak freq');
        return '檢出主頻 ' + spec.peakFreq.toFixed(2) + ' Hz，邊緣時間振幅放大 ' + ratio.toFixed(1) + '×';
      }
    }
  ];

  root.runEvmTests = function (listEl) {
    var pass = 0;
    var results = [];
    for (var i = 0; i < TESTS.length; i++) {
      var t = TESTS[i];
      var li = listEl ? document.createElement('li') : null;
      try {
        var detail = t.fn();
        pass++;
        results.push({ name: t.name, ok: true, detail: detail });
        if (li) {
          li.className = 'ok';
          li.textContent = 'PASS · ' + t.name + ' — ' + detail;
        }
      } catch (err) {
        var msg = err && err.message ? err.message : String(err);
        results.push({ name: t.name, ok: false, detail: msg });
        if (li) {
          li.className = 'fail';
          li.textContent = 'FAIL · ' + t.name + ' — ' + msg;
        }
      }
      if (li) listEl.appendChild(li);
    }
    return { pass: pass, total: TESTS.length, results: results };
  };
})(typeof window !== 'undefined' ? window : globalThis);
