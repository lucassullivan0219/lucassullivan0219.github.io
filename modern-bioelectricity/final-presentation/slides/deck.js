(() => {
  const slides = Array.from(document.querySelectorAll('.slide'));
  const viewport = document.getElementById('deckViewport');
  const drawer = document.getElementById('presenterDrawer');
  const pdMeta = document.getElementById('pdMeta');
  const pdScript = document.getElementById('pdScript');
  const pdTimer = document.getElementById('pdTimer');
  const gridModal = document.getElementById('gridModal');
  const gridCards = document.getElementById('gridCards');
  let idx = 0;

  const params = new URLSearchParams(location.search);
  if (params.get('blind') === '1') document.body.classList.add('blind-mode');

  function scaleDeck() {
    if (matchMedia('print').matches) return;
    const s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    viewport.style.transform = `scale(${s})`;
  }
  window.addEventListener('resize', scaleDeck);
  scaleDeck();

  function pauseVideos(exceptSlide) {
    document.querySelectorAll('video').forEach(v => {
      if (!exceptSlide || !exceptSlide.contains(v)) { try { v.pause(); } catch {} }
    });
  }

  function go(n) {
    idx = Math.max(0, Math.min(slides.length - 1, n));
    slides.forEach((s, i) => s.classList.toggle('active', i === idx));
    const cur = slides[idx];
    pauseVideos(cur);
    if (history.replaceState) history.replaceState(null, '', `#s=${idx}${location.search}`);
    const badge = cur.dataset.badge ? `  ·  ${cur.dataset.badge}` : '';
    pdMeta.textContent = `Slide ${idx + 1} / ${slides.length}  ·  Target ${cur.dataset.dur || 0}s${badge}`;
    pdScript.textContent = cur.dataset.script || '';
    document.querySelectorAll('.grid-card').forEach((c, i) => c.classList.toggle('cur', i === idx));
  }

  window.__deck = { go, count: slides.length, current: () => idx };

  slides.forEach((s, i) => {
    const btn = document.createElement('button');
    btn.className = 'grid-card';
    btn.style.setProperty('--card-accent', s.dataset.accent || '#8b8d98');
    btn.innerHTML = `<div class="gc-idx">${String(i + 1).padStart(2, '0')} · ${s.dataset.sec || 'Deck'} (${s.dataset.dur}s)</div>`
      + `<div class="gc-title">${s.dataset.title || ''}</div>`
      + (s.dataset.badge ? `<div class="gc-badge">${s.dataset.badge}</div>` : '');
    btn.addEventListener('click', () => { go(i); gridModal.classList.remove('open'); });
    gridCards.appendChild(btn);
  });

  document.querySelectorAll('.folder-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const target = parseInt(tab.dataset.jump, 10);
      if (!Number.isNaN(target)) go(target);
    });
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
      if (document.activeElement && document.activeElement.tagName === 'VIDEO') return;
      e.preventDefault(); go(idx + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(idx - 1); }
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(slides.length - 1);
    else if (e.key === 'p' || e.key === 'P') drawer.classList.toggle('open');
    else if (e.key === 'g' || e.key === 'G') gridModal.classList.toggle('open');
    else if (e.key === 'f' || e.key === 'F') {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    } else if (e.key === 'Escape') gridModal.classList.remove('open');
  });

  document.getElementById('btnPrev').addEventListener('click', () => go(idx - 1));
  document.getElementById('btnNext').addEventListener('click', () => go(idx + 1));
  document.getElementById('btnNotes').addEventListener('click', () => drawer.classList.toggle('open'));
  document.getElementById('btnGrid').addEventListener('click', () => gridModal.classList.toggle('open'));
  document.getElementById('btnCloseGrid').addEventListener('click', () => gridModal.classList.remove('open'));
  document.getElementById('btnFs').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  });

  let remain = 15 * 60, running = false, timerId = null;
  function renderTimer() {
    const neg = remain < 0, abs = Math.abs(remain);
    pdTimer.textContent = (neg ? '-' : '') + `${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
    pdTimer.style.color = neg ? '#ff6b6b' : (remain < 120 ? '#ffc53d' : '#7ee2b8');
  }
  document.getElementById('btnTimerToggle').addEventListener('click', e => {
    running = !running;
    e.target.textContent = running ? 'Pause' : 'Start';
    if (running) timerId = setInterval(() => { remain -= 1; renderTimer(); }, 1000);
    else clearInterval(timerId);
  });
  document.getElementById('btnTimerReset').addEventListener('click', () => { remain = 15 * 60; renderTimer(); });
  renderTimer();

  let start = 0;
  if (params.has('slide')) start = parseInt(params.get('slide'), 10) || 0;
  else { const m = location.hash.match(/s=(\d+)/); if (m) start = parseInt(m[1], 10) || 0; }
  go(start);
})();
