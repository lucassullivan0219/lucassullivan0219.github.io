/* Interactive EVM Demo controller: synthetic scenes, local video, webcam, split wipe, ROI probe & telemetry. */
(function () {
  'use strict';

  var E = window.EvmEngine;
  var SCENES = window.EvmScenes;
  var PLOTS = window.EvmPlots;

  // --- DOM handles ---
  var $ = function (id) { return document.getElementById(id); };
  var sourceCard  = $('sourceCard');
  var sourceHint  = $('sourceHint');
  var sourceErr   = $('sourceErr');
  var videoFile   = $('videoFile');
  var btnWebcam   = $('btnWebcam');
  var btnPause    = $('btnPause');
  var btnReset    = $('btnReset');
  var mirrorWrap  = $('mirrorWrap');
  var chkMirror   = $('chkMirror');
  var sbsView     = $('sbsView');
  var splitView   = $('splitView');
  var origCanvas  = $('origCanvas');
  var outCanvas   = $('outCanvas');
  var splitCanvas = $('splitCanvas');
  var outBadge    = $('outBadge');
  var splitBadge  = $('splitBadge');
  var scopeCanvas = $('scopeCanvas');
  var specCanvas  = $('specCanvas');
  var rdFreq      = $('rdFreq');
  var rdBpm       = $('rdBpm');
  var rdMs        = $('rdMs');
  var rdFps       = $('rdFps');
  var selFilter   = $('selFilter');
  var selRes      = $('selRes');
  var slAlpha     = $('slAlpha');
  var slFLow      = $('slFLow');
  var slFHigh     = $('slFHigh');
  var slLevels    = $('slLevels');
  var slLambda    = $('slLambda');
  var slChrom     = $('slChrom');
  var valAlpha    = $('valAlpha');
  var valFLow     = $('valFLow');
  var valFHigh    = $('valFHigh');
  var valLevels   = $('valLevels');
  var valLambda   = $('valLambda');
  var valChrom    = $('valChrom');
  var rowLambda   = $('rowLambda');
  var alphaPills  = $('alphaPills');
  var hiddenVideo = $('hiddenVideo');

  // Offscreen capture canvas (exact processing resolution)
  var capCanvas = document.createElement('canvas');
  var capCtx = capCanvas.getContext('2d', { willReadFrequently: true });
  var origCtx = origCanvas.getContext('2d');
  var outCtx = outCanvas.getContext('2d');
  var splitCtx = splitCanvas.getContext('2d');

  // Reusable ImageData buffers
  var outImgData = null;
  var tempOutCanvas = document.createElement('canvas');
  var tempOutCtx = tempOutCanvas.getContext('2d');

  // --- Application state ---
  var TARGET_FPS = 30;
  var STEP_MS = 1000 / TARGET_FPS;
  var HISTORY_LEN = 180; // 6 seconds at 30 FPS

  var state = {
    sourceType: 'scene',   // 'scene' | 'video' | 'webcam'
    sceneId: 'pulse',
    viewMode: 'sbs',       // 'sbs' | 'split'
    splitPos: 0.5,
    paused: false,
    width: 240,
    height: 180,
    fps: TARGET_FPS,
    mode: 'color',
    filterType: 'butter',
    alpha: 55,
    fLow: 0.8,
    fHigh: 2.0,
    levels: 4,
    lambdaC: 16,
    chromAttenuation: 1.0,
    roi: { x: 0.39, y: 0.31, w: 0.22, h: 0.20 },
    simFrame: 0,
    webcamStream: null,
    videoUrl: null,
    rawHistory: [],
    magHistory: [],
    msAvg: 0,
    fpsAvg: TARGET_FPS,
    lastFrameTs: 0,
    lastStepTs: 0,
    lastAlphas: null
  };

  var processor = null;

  function showError(msg) {
    if (!msg) {
      sourceErr.hidden = true;
      sourceErr.textContent = '';
    } else {
      sourceErr.hidden = false;
      sourceErr.textContent = msg;
    }
  }

  function resizeBuffers() {
    var w = state.width;
    var h = state.height;
    capCanvas.width = w;
    capCanvas.height = h;
    tempOutCanvas.width = w;
    tempOutCanvas.height = h;
    origCanvas.width = w;
    origCanvas.height = h;
    outCanvas.width = w;
    outCanvas.height = h;
    splitCanvas.width = w;
    splitCanvas.height = h;
    outImgData = tempOutCtx.createImageData(w, h);
  }

  function initProcessor() {
    resizeBuffers();
    processor = new E.EvmProcessor({
      width: state.width,
      height: state.height,
      fps: state.fps,
      mode: state.mode,
      filterType: state.filterType,
      alpha: state.alpha,
      fLow: state.fLow,
      fHigh: state.fHigh,
      levels: state.levels,
      lambdaC: state.lambdaC,
      chromAttenuation: state.chromAttenuation
    });
    clearHistory();
    renderAlphaPills();
  }

  function clearHistory() {
    state.rawHistory.length = 0;
    state.magHistory.length = 0;
  }

  function syncControlsFromState() {
    slAlpha.value = String(state.alpha);
    valAlpha.textContent = String(state.alpha);
    slFLow.value = state.fLow.toFixed(2);
    valFLow.textContent = state.fLow.toFixed(2) + ' Hz';
    slFHigh.value = state.fHigh.toFixed(2);
    valFHigh.textContent = state.fHigh.toFixed(2) + ' Hz';
    slLevels.value = String(state.levels);
    valLevels.textContent = String(state.levels);
    slLambda.value = String(state.lambdaC);
    valLambda.textContent = state.lambdaC + ' px';
    slChrom.value = state.chromAttenuation.toFixed(2);
    valChrom.textContent = state.chromAttenuation.toFixed(2);
    selFilter.value = state.filterType;
    selRes.value = state.width + 'x' + state.height;

    document.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === state.mode));
    });
    rowLambda.classList.toggle('dim', state.mode !== 'motion');
    outBadge.textContent = 'EVM ' + (state.mode === 'color' ? 'Color' : 'Motion') + ' (α=' + state.alpha + ')';
    splitBadge.textContent = outBadge.textContent;
    renderAlphaPills();
  }

  function renderAlphaPills() {
    if (state.mode === 'color') {
      var lv = processor ? processor.actualLevels - 1 : state.levels;
      var top = processor ? processor.dims[lv] : null;
      var dimTxt = top ? (' (' + top.w + '×' + top.h + ')') : '';
      alphaPills.innerHTML = '<span class="alpha-pill active">Gaussian L' + lv + dimTxt + ' · α=' + state.alpha + '</span>';
      return;
    }
    var n = processor ? processor.actualLevels : state.levels;
    var alphas = E.computeSpatialAlphas(state.width, state.height, n, state.alpha, state.lambdaC, 2.0);
    var html = '';
    for (var l = 0; l < alphas.length; l++) {
      var v = alphas[l];
      html += '<span class="alpha-pill' + (v > 0 ? ' active' : '') + '">L' + l + ': ' + v.toFixed(1) + '</span>';
    }
    alphaPills.innerHTML = html;
  }

  function applyParamPatch(patch) {
    Object.assign(state, patch);
    if (state.fLow >= state.fHigh - 0.1) {
      if ('fLow' in patch) state.fHigh = Math.min(6.0, +(state.fLow + 0.15).toFixed(2));
      else state.fLow = Math.max(0.1, +(state.fHigh - 0.15).toFixed(2));
    }
    var resChanged = ('width' in patch) || ('height' in patch);
    if (resChanged) resizeBuffers();
    processor.updateParams({
      width: state.width,
      height: state.height,
      fps: state.fps,
      mode: state.mode,
      filterType: state.filterType,
      alpha: state.alpha,
      fLow: state.fLow,
      fHigh: state.fHigh,
      levels: state.levels,
      lambdaC: state.lambdaC,
      chromAttenuation: state.chromAttenuation
    });
    if (resChanged || 'mode' in patch || 'fLow' in patch || 'fHigh' in patch || 'filterType' in patch || 'levels' in patch) {
      clearHistory();
    }
    syncControlsFromState();
  }

  // --- Source switching ---

  function stopMedia() {
    if (state.webcamStream) {
      state.webcamStream.getTracks().forEach(function (tr) { tr.stop(); });
      state.webcamStream = null;
    }
    hiddenVideo.pause();
    hiddenVideo.srcObject = null;
    hiddenVideo.removeAttribute('src');
    if (state.videoUrl) {
      URL.revokeObjectURL(state.videoUrl);
      state.videoUrl = null;
    }
    btnWebcam.setAttribute('aria-pressed', 'false');
    btnWebcam.textContent = '開啟攝影機';
    btnWebcam.classList.remove('danger');
    mirrorWrap.hidden = true;
  }

  function updateSourceButtons() {
    document.querySelectorAll('[data-scene]').forEach(function (btn) {
      var active = state.sourceType === 'scene' && btn.dataset.scene === state.sceneId;
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function selectScene(sceneId) {
    stopMedia();
    showError('');
    var sc = SCENES[sceneId];
    if (!sc) return;
    state.sourceType = 'scene';
    state.sceneId = sceneId;
    state.simFrame = 0;
    state.roi = Object.assign({}, sc.defaultRoi);
    sourceHint.textContent = sc.title + ' — ' + sc.hint;
    updateSourceButtons();
    applyParamPatch(sc.preset);
    processor.reset();
    clearHistory();
    if (state.paused) togglePause(false);
  }

  function loadVideoFile(file) {
    if (!file) return;
    stopMedia();
    showError('');
    var url = URL.createObjectURL(file);
    state.videoUrl = url;
    state.sourceType = 'video';
    state.roi = { x: 0.38, y: 0.34, w: 0.24, h: 0.24 };
    updateSourceButtons();

    hiddenVideo.src = url;
    hiddenVideo.loop = true;
    hiddenVideo.muted = true;
    hiddenVideo.play().then(function () {
      sourceHint.textContent = '本機影片：' + file.name + '（循環播放中，完全離線處理）。可點擊畫面移動 ROI 探針並微調頻帶與 α。';
      processor.reset();
      clearHistory();
      if (state.paused) togglePause(false);
    }).catch(function (err) {
      showError('無法播放此影片檔案：' + (err && err.message ? err.message : String(err)));
    });
  }

  function toggleWebcam() {
    if (state.sourceType === 'webcam') {
      selectScene('pulse');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('此瀏覽器或環境不支援 getUserMedia 攝影機存取（需 HTTPS 或 localhost）。');
      return;
    }
    stopMedia();
    showError('');
    navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false
    }).then(function (stream) {
      state.webcamStream = stream;
      state.sourceType = 'webcam';
      state.roi = { x: 0.40, y: 0.28, w: 0.20, h: 0.18 };
      hiddenVideo.srcObject = stream;
      hiddenVideo.play();
      btnWebcam.setAttribute('aria-pressed', 'true');
      btnWebcam.textContent = '關閉攝影機';
      btnWebcam.classList.add('danger');
      mirrorWrap.hidden = false;
      updateSourceButtons();
      sourceHint.textContent = '即時攝影機已開啟：請保持頭部靜止、光線穩定，把 ROI 對準額頭或臉頰等待 3–5 秒即可觀察脈搏（Color 模式 0.8–2.0 Hz）。';
      applyParamPatch({ mode: 'color', alpha: 45, fLow: 0.8, fHigh: 2.0, levels: 4, chromAttenuation: 1.0 });
      processor.reset();
      clearHistory();
      if (state.paused) togglePause(false);
    }).catch(function (err) {
      showError('攝影機啟動失敗：' + (err && err.message ? err.message : String(err)));
    });
  }

  function togglePause(force) {
    state.paused = typeof force === 'boolean' ? force : !state.paused;
    btnPause.setAttribute('aria-pressed', String(state.paused));
    btnPause.textContent = state.paused ? '繼續' : '暫停';
    if (state.sourceType === 'video') {
      if (state.paused) hiddenVideo.pause();
      else hiddenVideo.play().catch(function () {});
    }
  }

  // --- Frame capture, EVM execution & drawing ---

  function captureVideoToCanvas() {
    if (hiddenVideo.readyState < 2 || !hiddenVideo.videoWidth) return false;
    var vw = hiddenVideo.videoWidth;
    var vh = hiddenVideo.videoHeight;
    var w = state.width;
    var h = state.height;
    // Center-crop cover fit into 4:3 processing frame
    var srcAspect = vw / vh;
    var dstAspect = w / h;
    var sx = 0, sy = 0, sw = vw, sh = vh;
    if (srcAspect > dstAspect) {
      sw = vh * dstAspect;
      sx = (vw - sw) * 0.5;
    } else {
      sh = vw / dstAspect;
      sy = (vh - sh) * 0.5;
    }
    capCtx.save();
    if (state.sourceType === 'webcam' && chkMirror.checked) {
      capCtx.translate(w, 0);
      capCtx.scale(-1, 1);
    }
    capCtx.drawImage(hiddenVideo, sx, sy, sw, sh, 0, 0, w, h);
    capCtx.restore();
    return true;
  }

  function drawRoiOverlay(ctx, w, h) {
    var r = state.roi;
    var rx = Math.round(r.x * w) + 0.5;
    var ry = Math.round(r.y * h) + 0.5;
    var rw = Math.round(r.w * w);
    var rh = Math.round(r.h * h);
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.strokeStyle = '#ffcf4d';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  function renderViewports() {
    var w = state.width;
    var h = state.height;
    if (state.viewMode === 'sbs') {
      origCtx.drawImage(capCanvas, 0, 0);
      drawRoiOverlay(origCtx, w, h);
      outCtx.drawImage(tempOutCanvas, 0, 0);
      drawRoiOverlay(outCtx, w, h);
    } else {
      var splitX = Math.round(state.splitPos * w);
      splitCtx.drawImage(capCanvas, 0, 0);
      splitCtx.save();
      splitCtx.beginPath();
      splitCtx.rect(splitX, 0, w - splitX, h);
      splitCtx.clip();
      splitCtx.drawImage(tempOutCanvas, 0, 0);
      splitCtx.restore();

      drawRoiOverlay(splitCtx, w, h);

      // Divider line & handle
      splitCtx.save();
      splitCtx.strokeStyle = '#ffffff';
      splitCtx.lineWidth = 2;
      splitCtx.beginPath();
      splitCtx.moveTo(splitX + 0.5, 0);
      splitCtx.lineTo(splitX + 0.5, h);
      splitCtx.stroke();
      splitCtx.fillStyle = '#d95926';
      splitCtx.beginPath();
      splitCtx.arc(splitX + 0.5, h * 0.5, 7, 0, Math.PI * 2);
      splitCtx.fill();
      splitCtx.strokeStyle = '#fff';
      splitCtx.lineWidth = 1.5;
      splitCtx.stroke();
      splitCtx.restore();
    }
  }

  function stepFrame(now) {
    var w = state.width;
    var h = state.height;

    if (state.sourceType === 'scene') {
      var sc = SCENES[state.sceneId];
      var t = state.simFrame / state.fps;
      sc.render(capCtx, w, h, t, state.simFrame);
      state.simFrame++;
    } else {
      if (!captureVideoToCanvas()) return;
    }

    var srcImg = capCtx.getImageData(0, 0, w, h);
    var res = processor.processFrame(srcImg.data, outImgData.data);
    tempOutCtx.putImageData(outImgData, 0, 0);

    // Sample ROI (green channel in Color mode for maximal rPPG sensitivity; luminance Y in Motion mode)
    var rawRgb = E.sampleRoiRgb(srcImg.data, w, h, state.roi);
    var magRgb = E.sampleRoiRgb(outImgData.data, w, h, state.roi);
    var rawVal = state.mode === 'color' ? rawRgb.g : rawRgb.y;
    var magVal = state.mode === 'color' ? magRgb.g : magRgb.y;

    state.rawHistory.push(rawVal);
    state.magHistory.push(magVal);
    if (state.rawHistory.length > HISTORY_LEN) {
      state.rawHistory.shift();
      state.magHistory.shift();
    }

    renderViewports();

    // Update rolling telemetry
    state.msAvg = state.msAvg ? (state.msAvg * 0.85 + res.elapsedMs * 0.15) : res.elapsedMs;
    if (state.lastFrameTs > 0) {
      var dt = now - state.lastFrameTs;
      if (dt > 5 && dt < 500) {
        state.fpsAvg = state.fpsAvg * 0.85 + (1000 / dt) * 0.15;
      }
    }
    state.lastFrameTs = now;

    // Redraw plots & readouts every 2nd frame (~15 Hz) for crisp UI with minimal overhead
    if ((processor.frameCount & 1) === 0) {
      var spec = E.computeSpectrum(state.magHistory, state.fps, state.fLow, state.fHigh);
      PLOTS.drawScope(scopeCanvas, state.rawHistory, state.magHistory, state.fps);
      PLOTS.drawSpectrum(specCanvas, spec, state.fLow, state.fHigh, 6.0);

      if (spec.peakFreq > 0 && state.magHistory.length >= 30 && spec.peakMag > 0.0005) {
        rdFreq.textContent = spec.peakFreq.toFixed(2) + ' Hz';
        rdBpm.textContent = Math.round(spec.peakBpm) + ' BPM';
      } else {
        rdFreq.textContent = '計算中…';
        rdBpm.textContent = '-- BPM';
      }
      rdMs.textContent = state.msAvg.toFixed(1) + ' ms';
      rdFps.textContent = Math.round(state.fpsAvg) + ' fps · ' + w + '×' + h;
    }
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (state.paused) return;
    if (!state.lastStepTs) state.lastStepTs = now - STEP_MS;
    if (now - state.lastStepTs >= STEP_MS - 1.5) {
      state.lastStepTs = now;
      stepFrame(now);
    }
  }

  // --- Pointer interactions (ROI placement & Split Wipe drag) ---

  function moveRoiFromEvent(canvas, ev) {
    var rect = canvas.getBoundingClientRect();
    var nx = (ev.clientX - rect.left) / rect.width;
    var ny = (ev.clientY - rect.top) / rect.height;
    var rw = state.roi.w;
    var rh = state.roi.h;
    state.roi.x = Math.max(0.02, Math.min(0.98 - rw, nx - rw * 0.5));
    state.roi.y = Math.max(0.02, Math.min(0.98 - rh, ny - rh * 0.5));
    clearHistory();
    renderViewports();
  }

  origCanvas.addEventListener('click', function (ev) { moveRoiFromEvent(origCanvas, ev); });
  outCanvas.addEventListener('click', function (ev) { moveRoiFromEvent(outCanvas, ev); });

  var draggingSplit = false;
  splitCanvas.addEventListener('pointerdown', function (ev) {
    var rect = splitCanvas.getBoundingClientRect();
    var nx = (ev.clientX - rect.left) / rect.width;
    if (Math.abs(nx - state.splitPos) < 0.08) {
      draggingSplit = true;
      splitCanvas.setPointerCapture(ev.pointerId);
    } else {
      moveRoiFromEvent(splitCanvas, ev);
    }
  });
  splitCanvas.addEventListener('pointermove', function (ev) {
    if (!draggingSplit) return;
    var rect = splitCanvas.getBoundingClientRect();
    state.splitPos = Math.max(0.05, Math.min(0.95, (ev.clientX - rect.left) / rect.width));
    renderViewports();
  });
  splitCanvas.addEventListener('pointerup', function () { draggingSplit = false; });
  splitCanvas.addEventListener('pointercancel', function () { draggingSplit = false; });

  // --- Wire UI controls ---

  document.querySelectorAll('[data-scene]').forEach(function (btn) {
    btn.addEventListener('click', function () { selectScene(btn.dataset.scene); });
  });

  videoFile.addEventListener('change', function () {
    if (videoFile.files && videoFile.files[0]) loadVideoFile(videoFile.files[0]);
    videoFile.value = '';
  });

  // Drag & drop local video onto source card
  ['dragenter', 'dragover'].forEach(function (evt) {
    sourceCard.addEventListener(evt, function (e) {
      e.preventDefault();
      sourceCard.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(function (evt) {
    sourceCard.addEventListener(evt, function (e) {
      e.preventDefault();
      sourceCard.classList.remove('dragover');
    });
  });
  sourceCard.addEventListener('drop', function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadVideoFile(f);
  });

  btnWebcam.addEventListener('click', toggleWebcam);
  btnPause.addEventListener('click', function () { togglePause(); });
  btnReset.addEventListener('click', function () {
    processor.reset();
    clearHistory();
  });

  document.querySelectorAll('[data-view]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.viewMode = btn.dataset.view;
      document.querySelectorAll('[data-view]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.view === state.viewMode));
      });
      sbsView.hidden = state.viewMode !== 'sbs';
      splitView.hidden = state.viewMode !== 'split';
      renderViewports();
    });
  });

  document.querySelectorAll('[data-mode]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var m = btn.dataset.mode;
      if (m === state.mode) return;
      // Pick sensible defaults when switching between Color and Motion
      applyParamPatch(m === 'color'
        ? { mode: 'color', levels: 4, chromAttenuation: 1.0 }
        : { mode: 'motion', levels: 5, chromAttenuation: 0.1 });
    });
  });

  selFilter.addEventListener('change', function () { applyParamPatch({ filterType: selFilter.value }); });
  selRes.addEventListener('change', function () {
    var parts = selRes.value.split('x');
    applyParamPatch({ width: Number(parts[0]), height: Number(parts[1]) });
  });

  slAlpha.addEventListener('input', function () { applyParamPatch({ alpha: Number(slAlpha.value) }); });
  slFLow.addEventListener('input', function () { applyParamPatch({ fLow: Number(slFLow.value) }); });
  slFHigh.addEventListener('input', function () { applyParamPatch({ fHigh: Number(slFHigh.value) }); });
  slLevels.addEventListener('input', function () { applyParamPatch({ levels: Number(slLevels.value) }); });
  slLambda.addEventListener('input', function () { applyParamPatch({ lambdaC: Number(slLambda.value) }); });
  slChrom.addEventListener('input', function () { applyParamPatch({ chromAttenuation: Number(slChrom.value) }); });

  document.querySelectorAll('[data-band]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var pair = btn.dataset.band.split(',');
      applyParamPatch({ fLow: Number(pair[0]), fHigh: Number(pair[1]) });
    });
  });

  window.addEventListener('beforeunload', stopMedia);

  // --- Boot ---
  initProcessor();
  selectScene('pulse');
  requestAnimationFrame(loop);
})();
