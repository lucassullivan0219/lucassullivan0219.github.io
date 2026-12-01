/* Eulerian Video Magnification (Wu et al., SIGGRAPH 2012) — Pure JS Float32 core.
 * Zero DOM / external dependencies; usable in both the interactive app and test.html.
 */
(function (root) {
  'use strict';

  var INV_255 = 1 / 255;

  // --- Color space: RGBA [0..255] <-> NTSC YIQ [0..1] (matches MATLAB rgb2ntsc / ntsc2rgb) ---

  function rgbaToYiq(rgba, yiq) {
    var n = rgba.length >> 2;
    if (!yiq || yiq.length !== n * 3) yiq = new Float32Array(n * 3);
    for (var p = 0, s = 0, d = 0; p < n; p++, s += 4, d += 3) {
      var r = rgba[s] * INV_255;
      var g = rgba[s + 1] * INV_255;
      var b = rgba[s + 2] * INV_255;
      yiq[d]     =  0.299000 * r + 0.587000 * g + 0.114000 * b;
      yiq[d + 1] =  0.595716 * r - 0.274453 * g - 0.321263 * b;
      yiq[d + 2] =  0.211456 * r - 0.522591 * g + 0.311135 * b;
    }
    return yiq;
  }

  function yiqToRgba(yiq, rgba) {
    var n = (yiq.length / 3) | 0;
    if (!rgba || rgba.length !== n * 4) rgba = new Uint8ClampedArray(n * 4);
    for (var p = 0, s = 0, d = 0; p < n; p++, s += 3, d += 4) {
      var y = yiq[s];
      var i = yiq[s + 1];
      var q = yiq[s + 2];
      var r = y + 0.95629572 * i + 0.62102442 * q;
      var g = y - 0.27212210 * i - 0.64738060 * q;
      var b = y - 1.10698902 * i + 1.70461500 * q;
      rgba[d]     = r <= 0 ? 0 : r >= 1 ? 255 : (r * 255 + 0.5) | 0;
      rgba[d + 1] = g <= 0 ? 0 : g >= 1 ? 255 : (g * 255 + 0.5) | 0;
      rgba[d + 2] = b <= 0 ? 0 : b >= 1 ? 255 : (b * 255 + 0.5) | 0;
      rgba[d + 3] = 255;
    }
    return rgba;
  }

  // --- Separable 5-tap Burt-Adelson Pyramid ([1, 4, 6, 4, 1] / 16, reflect-101 border) ---

  function reflectIndex(idx, len) {
    if (len <= 1) return 0;
    while (idx < 0 || idx >= len) {
      if (idx < 0) idx = -idx;
      if (idx >= len) idx = 2 * len - 2 - idx;
    }
    return idx;
  }

  function pyrDown(src, w, h, scratch, dst) {
    var nw = (w + 1) >> 1;
    var nh = (h + 1) >> 1;
    var neededScratch = nw * h * 3;
    var neededDst = nw * nh * 3;
    if (!scratch || scratch.length < neededScratch) scratch = new Float32Array(neededScratch);
    if (!dst || dst.length !== neededDst) dst = new Float32Array(neededDst);

    // Pass 1: horizontal 5-tap blur + 2x decimation (w x h -> nw x h)
    for (var y = 0; y < h; y++) {
      var rowOff = y * w * 3;
      var outRowOff = y * nw * 3;
      for (var dx = 0; dx < nw; dx++) {
        var sx = dx << 1;
        var dIdx = outRowOff + dx * 3;
        var i0, i1, i2, i3, i4;
        if (sx >= 2 && sx <= w - 3) {
          i2 = rowOff + sx * 3;
          i0 = i2 - 6;
          i1 = i2 - 3;
          i3 = i2 + 3;
          i4 = i2 + 6;
        } else {
          i0 = rowOff + reflectIndex(sx - 2, w) * 3;
          i1 = rowOff + reflectIndex(sx - 1, w) * 3;
          i2 = rowOff + reflectIndex(sx,     w) * 3;
          i3 = rowOff + reflectIndex(sx + 1, w) * 3;
          i4 = rowOff + reflectIndex(sx + 2, w) * 3;
        }
        scratch[dIdx]     = 0.0625 * (src[i0]     + src[i4])     + 0.25 * (src[i1]     + src[i3])     + 0.375 * src[i2];
        scratch[dIdx + 1] = 0.0625 * (src[i0 + 1] + src[i4 + 1]) + 0.25 * (src[i1 + 1] + src[i3 + 1]) + 0.375 * src[i2 + 1];
        scratch[dIdx + 2] = 0.0625 * (src[i0 + 2] + src[i4 + 2]) + 0.25 * (src[i1 + 2] + src[i3 + 2]) + 0.375 * src[i2 + 2];
      }
    }

    // Pass 2: vertical 5-tap blur + 2x decimation (nw x h -> nw x nh)
    var rowStride = nw * 3;
    for (var dy = 0; dy < nh; dy++) {
      var sy = dy << 1;
      var r0 = reflectIndex(sy - 2, h) * rowStride;
      var r1 = reflectIndex(sy - 1, h) * rowStride;
      var r2 = reflectIndex(sy,     h) * rowStride;
      var r3 = reflectIndex(sy + 1, h) * rowStride;
      var r4 = reflectIndex(sy + 2, h) * rowStride;
      var outOff = dy * rowStride;
      for (var c = 0; c < rowStride; c++) {
        dst[outOff + c] =
          0.0625 * (scratch[r0 + c] + scratch[r4 + c]) +
          0.25   * (scratch[r1 + c] + scratch[r3 + c]) +
          0.375  *  scratch[r2 + c];
      }
    }

    return { data: dst, w: nw, h: nh };
  }

  function pyrUp(src, w, h, dstW, dstH, scratch, dst) {
    var neededScratch = dstW * h * 3;
    var neededDst = dstW * dstH * 3;
    if (!scratch || scratch.length < neededScratch) scratch = new Float32Array(neededScratch);
    if (!dst || dst.length !== neededDst) dst = new Float32Array(neededDst);

    // Polyphase 2x upsample with exact 4 * [1,4,6,4,1]/16:
    // even dst index (2*s):  [0.125, 0.75, 0.125] over [s-1, s, s+1]
    // odd  dst index (2*s+1): [0.5, 0.5]          over [s, s+1]
    // Pass 1: horizontal (w x h -> dstW x h)
    for (var y = 0; y < h; y++) {
      var sRow = y * w * 3;
      var dRow = y * dstW * 3;
      for (var dx = 0; dx < dstW; dx++) {
        var s = dx >> 1;
        var dIdx = dRow + dx * 3;
        if ((dx & 1) === 0) {
          var im = sRow + reflectIndex(s - 1, w) * 3;
          var ic = sRow + reflectIndex(s,     w) * 3;
          var ip = sRow + reflectIndex(s + 1, w) * 3;
          scratch[dIdx]     = 0.125 * (src[im]     + src[ip])     + 0.75 * src[ic];
          scratch[dIdx + 1] = 0.125 * (src[im + 1] + src[ip + 1]) + 0.75 * src[ic + 1];
          scratch[dIdx + 2] = 0.125 * (src[im + 2] + src[ip + 2]) + 0.75 * src[ic + 2];
        } else {
          var il = sRow + reflectIndex(s,     w) * 3;
          var ir = sRow + reflectIndex(s + 1, w) * 3;
          scratch[dIdx]     = 0.5 * (src[il]     + src[ir]);
          scratch[dIdx + 1] = 0.5 * (src[il + 1] + src[ir + 1]);
          scratch[dIdx + 2] = 0.5 * (src[il + 2] + src[ir + 2]);
        }
      }
    }

    // Pass 2: vertical (dstW x h -> dstW x dstH)
    var rowStride = dstW * 3;
    for (var dy = 0; dy < dstH; dy++) {
      var sy = dy >> 1;
      var outOff = dy * rowStride;
      if ((dy & 1) === 0) {
        var rm = reflectIndex(sy - 1, h) * rowStride;
        var rc = reflectIndex(sy,     h) * rowStride;
        var rp = reflectIndex(sy + 1, h) * rowStride;
        for (var c = 0; c < rowStride; c++) {
          dst[outOff + c] = 0.125 * (scratch[rm + c] + scratch[rp + c]) + 0.75 * scratch[rc + c];
        }
      } else {
        var rt = reflectIndex(sy,     h) * rowStride;
        var rb = reflectIndex(sy + 1, h) * rowStride;
        for (var c2 = 0; c2 < rowStride; c2++) {
          dst[outOff + c2] = 0.5 * (scratch[rt + c2] + scratch[rb + c2]);
        }
      }
    }

    return { data: dst, w: dstW, h: dstH };
  }

  function maxPyramidLevels(w, h, requested) {
    var levels = 1;
    var cw = w;
    var ch = h;
    while (levels < requested && Math.min(cw, ch) >= 8) {
      cw = (cw + 1) >> 1;
      ch = (ch + 1) >> 1;
      levels++;
    }
    return levels;
  }

  function buildGaussianPyramid(yiq, w, h, levels) {
    var actual = maxPyramidLevels(w, h, levels);
    var pyr = [{ data: new Float32Array(yiq), w: w, h: h }];
    var scratch = new Float32Array(((w + 1) >> 1) * h * 3);
    for (var l = 1; l < actual; l++) {
      var prev = pyr[l - 1];
      pyr.push(pyrDown(prev.data, prev.w, prev.h, scratch));
    }
    return pyr;
  }

  function buildLaplacianPyramid(yiq, w, h, levels) {
    var gauss = buildGaussianPyramid(yiq, w, h, levels);
    var n = gauss.length;
    var scratch = new Float32Array(w * h * 3);
    var upBuf = new Float32Array(w * h * 3);
    var lap = new Array(n);
    for (var l = 0; l < n - 1; l++) {
      var curr = gauss[l];
      var next = gauss[l + 1];
      var up = pyrUp(next.data, next.w, next.h, curr.w, curr.h, scratch, upBuf.subarray(0, curr.data.length));
      var band = new Float32Array(curr.data.length);
      var cd = curr.data;
      var ud = up.data;
      for (var i = 0; i < band.length; i++) band[i] = cd[i] - ud[i];
      lap[l] = { data: band, w: curr.w, h: curr.h };
    }
    lap[n - 1] = { data: new Float32Array(gauss[n - 1].data), w: gauss[n - 1].w, h: gauss[n - 1].h };
    return lap;
  }

  function collapseLaplacianPyramid(lap) {
    var n = lap.length;
    var w0 = lap[0].w;
    var h0 = lap[0].h;
    var scratch = new Float32Array(w0 * h0 * 3);
    var curr = new Float32Array(lap[n - 1].data);
    var cw = lap[n - 1].w;
    var ch = lap[n - 1].h;
    for (var l = n - 2; l >= 0; l--) {
      var target = lap[l];
      var up = pyrUp(curr, cw, ch, target.w, target.h, scratch);
      var ud = up.data;
      var td = target.data;
      for (var i = 0; i < td.length; i++) ud[i] += td[i];
      curr = ud;
      cw = target.w;
      ch = target.h;
    }
    return { data: curr, w: cw, h: ch };
  }

  // --- Temporal Bandpass Filter Design (Pure JS, O(1) streaming memory) ---

  function sanitizeBand(fLow, fHigh, fs) {
    var nyq = Math.max(1, fs * 0.5);
    var fl = Math.max(0.05, Math.min(nyq * 0.92, fLow));
    var fh = Math.max(fl + 0.05, Math.min(nyq * 0.96, fHigh));
    return { fLow: fl, fHigh: fh, fs: fs };
  }

  // Exact 2nd-order Butterworth bandpass via bilinear transform (matches butter(1, [fl, fh]/(fs/2), 'bandpass'))
  function designButterworthBandpass(fLow, fHigh, fs) {
    var b = sanitizeBand(fLow, fHigh, fs);
    var wl = Math.tan(Math.PI * b.fLow / b.fs);
    var wh = Math.tan(Math.PI * b.fHigh / b.fs);
    var w0Sq = wl * wh;
    var bw = wh - wl;
    var a0 = 1 + bw + w0Sq;
    return {
      type: 'butter',
      fLow: b.fLow,
      fHigh: b.fHigh,
      fs: b.fs,
      b0: bw / a0,
      b1: 0,
      b2: -bw / a0,
      a1: (2 * (w0Sq - 1)) / a0,
      a2: (1 - bw + w0Sq) / a0
    };
  }

  // 1st-order difference-of-lowpasses IIR (matches MIT amplify_spatial_lpyr_temporal_iir),
  // normalized so center frequency gain is unity.
  function designFirstOrderIIR(fLow, fHigh, fs) {
    var b = sanitizeBand(fLow, fHigh, fs);
    var r1 = 1 - Math.exp((-2 * Math.PI * b.fHigh) / b.fs);
    var r2 = 1 - Math.exp((-2 * Math.PI * b.fLow) / b.fs);
    // Compute exact magnitude at geometric center frequency so alpha matches Butterworth scale
    var fc = Math.sqrt(b.fLow * b.fHigh);
    var w = (2 * Math.PI * fc) / b.fs;
    var cw = Math.cos(w);
    var sw = Math.sin(w);
    // H(e^jw) = r / (1 - (1-r)cos w + j(1-r)sin w)
    var q1 = 1 - r1, d1r = 1 - q1 * cw, d1i = q1 * sw, den1 = d1r * d1r + d1i * d1i;
    var h1r = (r1 * d1r) / den1, h1i = (-r1 * d1i) / den1;
    var q2 = 1 - r2, d2r = 1 - q2 * cw, d2i = q2 * sw, den2 = d2r * d2r + d2i * d2i;
    var h2r = (r2 * d2r) / den2, h2i = (-r2 * d2i) / den2;
    var centerMag = Math.hypot(h1r - h2r, h1i - h2i);
    return {
      type: 'iir1',
      fLow: b.fLow,
      fHigh: b.fHigh,
      fs: b.fs,
      r1: r1,
      r2: r2,
      gain: centerMag > 0.1 ? 1 / centerMag : 1
    };
  }

  function createBandpassBank(length, coeff) {
    return {
      coeff: coeff,
      initialized: false,
      s1: new Float32Array(length),
      s2: new Float32Array(length),
      out: new Float32Array(length)
    };
  }

  function stepBandpassBank(bank, input) {
    var n = input.length;
    var s1 = bank.s1;
    var s2 = bank.s2;
    var out = bank.out;
    var c = bank.coeff;

    if (c.type === 'butter') {
      var b0 = c.b0;
      var a1 = c.a1;
      var a2 = c.a2;
      if (!bank.initialized) {
        // Zero-transient DC equilibrium: y=0 => z1 = z2 = -b0 * x0
        for (var k = 0; k < n; k++) {
          var initState = -b0 * input[k];
          s1[k] = initState;
          s2[k] = initState;
          out[k] = 0;
        }
        bank.initialized = true;
        return out;
      }
      for (var i = 0; i < n; i++) {
        var x = input[i];
        var y = b0 * x + s1[i];
        s1[i] = -a1 * y + s2[i];
        s2[i] = -b0 * x - a2 * y;
        out[i] = y;
      }
      return out;
    }

    // 1st-order difference of lowpasses
    var r1 = c.r1;
    var r2 = c.r2;
    var om1 = 1 - r1;
    var om2 = 1 - r2;
    var gain = c.gain;
    if (!bank.initialized) {
      for (var j = 0; j < n; j++) {
        s1[j] = input[j];
        s2[j] = input[j];
        out[j] = 0;
      }
      bank.initialized = true;
      return out;
    }
    for (var m = 0; m < n; m++) {
      var xv = input[m];
      var l1 = om1 * s1[m] + r1 * xv;
      var l2 = om2 * s2[m] + r2 * xv;
      s1[m] = l1;
      s2[m] = l2;
      out[m] = (l1 - l2) * gain;
    }
    return out;
  }

  // --- Spatial wavelength attenuation for Motion EVM (Wu et al. Section 3.2) ---

  function computeSpatialAlphas(width, height, levels, alpha, lambdaC, exaggeration) {
    var exag = exaggeration == null ? 2.0 : exaggeration;
    var alphas = new Float32Array(levels);
    if (alpha <= 0 || levels <= 1) return alphas;
    var safeLambdaC = Math.max(1e-3, lambdaC);
    var delta = safeLambdaC / (8 * (1 + alpha));
    var lambda = Math.hypot(width, height) / 3;

    for (var l = levels - 1; l >= 0; l--) {
      var isExtreme = (l === levels - 1) || (levels >= 3 && l === 0);
      if (isExtreme) {
        alphas[l] = 0;
      } else {
        var raw = lambda / (8 * delta) - 1;
        var scaled = raw > 0 ? raw * exag : 0;
        alphas[l] = scaled > alpha ? alpha : scaled;
      }
      lambda *= 0.5;
    }
    return alphas;
  }

  // --- Stateful Streaming EVM Processor ---

  function EvmProcessor(opts) {
    this.opts = Object.assign({
      width: 240,
      height: 180,
      fps: 30,
      mode: 'color',            // 'color' | 'motion'
      filterType: 'butter',     // 'butter' | 'iir1'
      alpha: 50,
      fLow: 0.8,
      fHigh: 2.0,
      levels: 4,
      lambdaC: 16,
      chromAttenuation: 1.0,
      exaggeration: 2.0
    }, opts || {});

    this._allocate();
  }

  EvmProcessor.prototype._designFilter = function () {
    var o = this.opts;
    return o.filterType === 'iir1'
      ? designFirstOrderIIR(o.fLow, o.fHigh, o.fps)
      : designButterworthBandpass(o.fLow, o.fHigh, o.fps);
  };

  EvmProcessor.prototype._allocate = function () {
    var o = this.opts;
    var w = o.width;
    var h = o.height;
    this.yiq = new Float32Array(w * h * 3);
    this.outYiq = new Float32Array(w * h * 3);
    this.scratch = new Float32Array(w * h * 3);

    // Precompute pyramid level geometries
    var actualLevels = o.mode === 'color'
      ? maxPyramidLevels(w, h, o.levels + 1)   // level 0..L (L downsamples)
      : maxPyramidLevels(w, h, o.levels);      // L total Laplacian bands
    this.actualLevels = actualLevels;

    this.dims = [];
    var cw = w;
    var ch = h;
    for (var l = 0; l < actualLevels; l++) {
      this.dims.push({ w: cw, h: ch, len: cw * ch * 3 });
      cw = (cw + 1) >> 1;
      ch = (ch + 1) >> 1;
    }

    this.gaussBufs = this.dims.map(function (d) { return new Float32Array(d.len); });
    this.upBufs = this.dims.map(function (d) { return new Float32Array(d.len); });
    this.lapBufs = this.dims.map(function (d) { return new Float32Array(d.len); });
    this.ampBufs = this.dims.map(function (d) { return new Float32Array(d.len); });

    this.coeff = this._designFilter();
    if (o.mode === 'color') {
      var top = this.dims[actualLevels - 1];
      this.colorBank = createBandpassBank(top.len, this.coeff);
      this.lapBanks = null;
    } else {
      this.colorBank = null;
      this.lapBanks = [];
      for (var k = 0; k < actualLevels; k++) {
        this.lapBanks.push(createBandpassBank(this.dims[k].len, this.coeff));
      }
    }
    this.frameCount = 0;
  };

  EvmProcessor.prototype.reset = function () {
    this._allocate();
  };

  EvmProcessor.prototype.updateParams = function (patch) {
    var prev = this.opts;
    var next = Object.assign({}, prev, patch);
    var needRealloc =
      next.width !== prev.width ||
      next.height !== prev.height ||
      next.mode !== prev.mode ||
      next.levels !== prev.levels;
    var needFilterReset =
      needRealloc ||
      next.filterType !== prev.filterType ||
      Math.abs(next.fLow - prev.fLow) > 1e-4 ||
      Math.abs(next.fHigh - prev.fHigh) > 1e-4 ||
      Math.abs(next.fps - prev.fps) > 1e-3;

    this.opts = next;
    if (needRealloc) {
      this._allocate();
    } else if (needFilterReset) {
      this.coeff = this._designFilter();
      if (this.colorBank) {
        this.colorBank = createBandpassBank(this.colorBank.s1.length, this.coeff);
      }
      if (this.lapBanks) {
        for (var i = 0; i < this.lapBanks.length; i++) {
          this.lapBanks[i] = createBandpassBank(this.lapBanks[i].s1.length, this.coeff);
        }
      }
      this.frameCount = 0;
    }
  };

  EvmProcessor.prototype.processFrame = function (srcRgba, outRgba) {
    var t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    var o = this.opts;
    var w = o.width;
    var h = o.height;
    var yiq = this.yiq;
    var outYiq = this.outYiq;
    var dims = this.dims;
    var gaussBufs = this.gaussBufs;
    var upBufs = this.upBufs;
    var scratch = this.scratch;
    var nLevels = this.actualLevels;

    rgbaToYiq(srcRgba, yiq);

    // Build Gaussian pyramid into preallocated buffers
    gaussBufs[0].set(yiq);
    for (var l = 1; l < nLevels; l++) {
      pyrDown(gaussBufs[l - 1], dims[l - 1].w, dims[l - 1].h, scratch, gaussBufs[l]);
    }

    var currAlphas = null;

    if (o.mode === 'color') {
      // Color Magnification: filter coarsest Gaussian level, scale, upsample, add to original YIQ
      var topIdx = nLevels - 1;
      var filtered = stepBandpassBank(this.colorBank, gaussBufs[topIdx]);
      var ampTop = this.ampBufs[topIdx];
      var alphaY = o.alpha;
      var alphaC = o.alpha * o.chromAttenuation;
      for (var p = 0; p < filtered.length; p += 3) {
        ampTop[p]     = filtered[p]     * alphaY;
        ampTop[p + 1] = filtered[p + 1] * alphaC;
        ampTop[p + 2] = filtered[p + 2] * alphaC;
      }

      // Upsample amplified delta back through exact pyramid dimensions
      var cur = ampTop;
      for (var u = topIdx - 1; u >= 0; u--) {
        pyrUp(cur, dims[u + 1].w, dims[u + 1].h, dims[u].w, dims[u].h, scratch, upBufs[u]);
        cur = upBufs[u];
      }

      for (var i = 0; i < yiq.length; i++) {
        outYiq[i] = yiq[i] + cur[i];
      }
      currAlphas = new Float32Array([o.alpha]);
    } else {
      // Motion Magnification: Laplacian pyramid -> per-band temporal bandpass -> spatial attenuation -> collapse
      currAlphas = computeSpatialAlphas(w, h, nLevels, o.alpha, o.lambdaC, o.exaggeration);
      var lapBufs = this.lapBufs;
      var ampBufs = this.ampBufs;

      for (var k = 0; k < nLevels - 1; k++) {
        pyrUp(gaussBufs[k + 1], dims[k + 1].w, dims[k + 1].h, dims[k].w, dims[k].h, scratch, upBufs[k]);
        var g = gaussBufs[k];
        var uBuf = upBufs[k];
        var lap = lapBufs[k];
        for (var j = 0; j < lap.length; j++) lap[j] = g[j] - uBuf[j];
      }
      lapBufs[nLevels - 1].set(gaussBufs[nLevels - 1]);

      // Filter every Laplacian level (even if currAlpha==0, keep state warm for instant slider response)
      for (var b = 0; b < nLevels; b++) {
        var fBand = stepBandpassBank(this.lapBanks[b], lapBufs[b]);
        var aBand = ampBufs[b];
        var gainY = currAlphas[b];
        var gainC = gainY * o.chromAttenuation;
        if (gainY === 0) {
          aBand.fill(0);
        } else {
          for (var q = 0; q < fBand.length; q += 3) {
            aBand[q]     = fBand[q]     * gainY;
            aBand[q + 1] = fBand[q + 1] * gainC;
            aBand[q + 2] = fBand[q + 2] * gainC;
          }
        }
      }

      // Collapse amplified delta pyramid (reusing ampBufs[nLevels-1] -> upBufs)
      var deltaCur = ampBufs[nLevels - 1];
      for (var c = nLevels - 2; c >= 0; c--) {
        pyrUp(deltaCur, dims[c + 1].w, dims[c + 1].h, dims[c].w, dims[c].h, scratch, upBufs[c]);
        var targetDelta = upBufs[c];
        var bandDelta = ampBufs[c];
        for (var m = 0; m < targetDelta.length; m++) targetDelta[m] += bandDelta[m];
        deltaCur = targetDelta;
      }

      for (var r = 0; r < yiq.length; r++) {
        outYiq[r] = yiq[r] + deltaCur[r];
      }
    }

    yiqToRgba(outYiq, outRgba);
    this.frameCount++;

    var elapsedMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
    return { elapsedMs: elapsedMs, currAlphas: currAlphas };
  };

  // --- ROI Mean Sampler & Real-Time FFT Spectrum Helper ---

  function sampleRoiRgb(rgba, w, h, roi) {
    var x0 = Math.max(0, Math.min(w - 1, Math.floor(roi.x * w)));
    var y0 = Math.max(0, Math.min(h - 1, Math.floor(roi.y * h)));
    var rw = Math.max(1, Math.round(roi.w * w));
    var rh = Math.max(1, Math.round(roi.h * h));
    var x1 = Math.min(w, x0 + rw);
    var y1 = Math.min(h, y0 + rh);
    var sr = 0, sg = 0, sb = 0, count = 0;
    for (var y = y0; y < y1; y++) {
      var row = y * w * 4;
      for (var x = x0; x < x1; x++) {
        var idx = row + (x << 2);
        sr += rgba[idx];
        sg += rgba[idx + 1];
        sb += rgba[idx + 2];
        count++;
      }
    }
    if (count === 0) return { r: 0, g: 0, b: 0, y: 0 };
    var inv = 1 / (count * 255);
    var r = sr * inv, g = sg * inv, b = sb * inv;
    return { r: r, g: g, b: b, y: 0.299 * r + 0.587 * g + 0.114 * b };
  }

  // Iterative radix-2 Cooley-Tukey FFT (in-place on re, im of power-of-2 length N)
  function fftRadix2(re, im) {
    var n = re.length;
    for (var i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        var tr = re[i]; re[i] = re[j]; re[j] = tr;
        var ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = (-2 * Math.PI) / len;
      var wlenR = Math.cos(ang);
      var wlenI = Math.sin(ang);
      var half = len >> 1;
      for (var start = 0; start < n; start += len) {
        var wr = 1, wi = 0;
        for (var k = 0; k < half; k++) {
          var uR = re[start + k], uI = im[start + k];
          var vIdx = start + k + half;
          var vR = re[vIdx] * wr - im[vIdx] * wi;
          var vI = re[vIdx] * wi + im[vIdx] * wr;
          re[start + k] = uR + vR;
          im[start + k] = uI + vI;
          re[vIdx] = uR - vR;
          im[vIdx] = uI - vI;
          var nextWr = wr * wlenR - wi * wlenI;
          wi = wr * wlenI + wi * wlenR;
          wr = nextWr;
        }
      }
    }
  }

  function computeSpectrum(samples, fs, fLow, fHigh) {
    var len = samples.length;
    if (len < 16) {
      return { freqs: new Float32Array(0), mags: new Float32Array(0), peakFreq: 0, peakBpm: 0, peakMag: 0 };
    }
    var nfft = 512;
    while (nfft < len) nfft <<= 1;

    var mean = 0;
    for (var i = 0; i < len; i++) mean += samples[i];
    mean /= len;

    var re = new Float32Array(nfft);
    var im = new Float32Array(nfft);
    var winSum = 0;
    for (var k = 0; k < len; k++) {
      var win = 0.5 * (1 - Math.cos((2 * Math.PI * k) / (len - 1)));
      re[k] = (samples[k] - mean) * win;
      winSum += win;
    }

    fftRadix2(re, im);

    var bins = (nfft >> 1) + 1;
    var freqs = new Float32Array(bins);
    var mags = new Float32Array(bins);
    var df = fs / nfft;
    var scale = winSum > 0 ? 2 / winSum : 1;

    var searchLow = fLow != null ? fLow : 0.2;
    var searchHigh = fHigh != null ? fHigh : fs * 0.45;
    var peakBin = -1;
    var peakMag = 0;

    for (var b = 0; b < bins; b++) {
      var f = b * df;
      freqs[b] = f;
      var mag = Math.hypot(re[b], im[b]) * scale;
      mags[b] = mag;
      if (b > 0 && f >= searchLow && f <= searchHigh && mag > peakMag) {
        peakMag = mag;
        peakBin = b;
      }
    }

    var peakFreq = 0;
    if (peakBin > 0 && peakBin < bins - 1) {
      // Parabolic interpolation around peak magnitude for sub-bin accuracy
      var mL = mags[peakBin - 1];
      var mC = mags[peakBin];
      var mR = mags[peakBin + 1];
      var denom = mL - 2 * mC + mR;
      var offset = Math.abs(denom) > 1e-12 ? 0.5 * (mL - mR) / denom : 0;
      if (offset < -0.5) offset = -0.5;
      if (offset > 0.5) offset = 0.5;
      peakFreq = (peakBin + offset) * df;
    } else if (peakBin >= 0) {
      peakFreq = peakBin * df;
    }

    return {
      freqs: freqs,
      mags: mags,
      peakFreq: peakFreq,
      peakBpm: peakFreq * 60,
      peakMag: peakMag
    };
  }

  var api = {
    rgbaToYiq: rgbaToYiq,
    yiqToRgba: yiqToRgba,
    pyrDown: pyrDown,
    pyrUp: pyrUp,
    maxPyramidLevels: maxPyramidLevels,
    buildGaussianPyramid: buildGaussianPyramid,
    buildLaplacianPyramid: buildLaplacianPyramid,
    collapseLaplacianPyramid: collapseLaplacianPyramid,
    designButterworthBandpass: designButterworthBandpass,
    designFirstOrderIIR: designFirstOrderIIR,
    createBandpassBank: createBandpassBank,
    stepBandpassBank: stepBandpassBank,
    computeSpatialAlphas: computeSpatialAlphas,
    EvmProcessor: EvmProcessor,
    sampleRoiRgb: sampleRoiRgb,
    computeSpectrum: computeSpectrum
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.EvmEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
