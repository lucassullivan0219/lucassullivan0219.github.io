/* Page layer copied and adapted from the PDK lab guide page (app.js): run log, Q&A and references with the same search and tag filters,
   claim tags that link to their source, header with the black-wall expand bar, lightbox, link reveal. Data comes from data.js.
   Adaptation: hash routes are #/tab and #/tab/section because this site has tabs; plain #id links switch to the right tab first. */
(function () {
  'use strict';
  var b = document.body; b.dataset.bg = 'n'; b.dataset.done = 'seal';
  try { if (window.NeonWall) NeonWall.init(); } catch (e) {}
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  var LOG = window.LOG || [], QA = window.QA || [], REFS = window.REFS || [];

  /* ---------- run log ---------- */
  function rowSt(e) { return /更正/.test(e.title) ? 'fix' : (/✗/.test(e.title) ? 'fail' : 'done'); }
  function when(t) { return t; }
  var STAGE_OF = { sel: '階段 1 選定方案', box: '階段 2 開箱', design: '階段 3 設計', flow: '資訊流', probe: '階段 6 實機', wet: '階段 6 實機', kit: '採買', docs: '文件', spy: '監聽', site: '階段 5 FLY', fly: '階段 5 FLY' };
  function logTags(e) {
    var t = [], x = e.title + ' ' + e.body;
    if (STAGE_OF[e.step]) t.push(STAGE_OF[e.step]);
    if (/更正/.test(e.title)) t.push('更正');
    if (/✗|沒有回覆|沒有回應/.test(x)) t.push('沒回覆');
    if (/PAIR|無線參數|HW2000|nRF24/.test(x)) t.push('無線電');
    if (/OTG|庫存|100Y/.test(x)) t.push('採買');
    if (e.card) t.push('有卡片');
    return t;
  }
  function logRow(e, i) {
    var d = document.createElement('div'); d.className = 'log-row'; d.dataset.st = rowSt(e); d.id = 'log-' + i;
    var tg = '<div class="rtags">' + logTags(e).map(function (t) { return '<span>' + t + '</span>'; }).join('') + '</div>';
    var card = e.card ? '<div class="small muted">卡片 ' + e.card + '（在私人 repo pentadrone）</div>' : '';
    d.innerHTML = '<time>' + when(e.t) + '</time><span class="mark"></span><div><b>' + e.title + '</b>：' + e.body + ' <span class="t obs" title="' + e.src.replace(/"/g, '&quot;') + '">OBS</span>' + tg + card + '</div>';
    return d;
  }
  var rl = $('#runlog-list'), rows = [];
  LOG.map(function (e, i) { return [e, i]; }).reverse().forEach(function (p) {
    var e = p[0], r = logRow(e, p[1]); rl.appendChild(r);
    rows.push({ el: r, date: when(e.t).split(' ')[0], tags: logTags(e), text: (e.t + ' ' + e.title + ' ' + e.body + ' ' + e.src + ' ' + (e.card || '')).replace(/<[^>]+>/g, '').toLowerCase() });
  });
  if (LOG.length) $('#log-hint').textContent = LOG.length + ' 筆，最新 ' + when(LOG[LOG.length - 1].t);
  function tagBar(box, list, onchange) {
    var on = {};
    list.forEach(function (t) { var bt = document.createElement('button'); bt.type = 'button'; bt.className = 'tag'; bt.textContent = t; bt.setAttribute('aria-pressed', 'false'); bt.onclick = function () { on[t] = !on[t]; bt.setAttribute('aria-pressed', String(!!on[t])); onchange(); }; box.appendChild(bt); });
    return function () { return Object.keys(on).filter(function (k) { return on[k]; }); };
  }
  function uniq(a) { var o = []; a.forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }
  var ds = $('#log-date'); uniq(rows.map(function (r) { return r.date; })).forEach(function (d) { var o = document.createElement('option'); o.value = d; o.textContent = '2026/' + d; ds.appendChild(o); });
  var logOn = tagBar($('#log-tags'), uniq([].concat.apply([], rows.map(function (r) { return r.tags; }))), filterLog);
  function filterLog() {
    var q = $('#log-q').value.trim().toLowerCase(), d = ds.value, tg = logOn(), n = 0;
    rows.forEach(function (r) { var ok = (!q || q.split(/\s+/).every(function (w) { return r.text.indexOf(w) >= 0; })) && (!d || r.date === d) && tg.every(function (t) { return r.tags.indexOf(t) >= 0; }); r.el.hidden = !ok; if (ok) n++; });
    $('#log-count').textContent = n + ' / ' + rows.length + ' 筆'; $('#log-empty').hidden = n > 0;
  }
  $('#log-q').addEventListener('input', filterLog); ds.addEventListener('change', filterLog); filterLog();

  /* ---------- inline claim tags 〔TAG：source〕 ---------- */
  var TCLS = { REF: 'ref', OBS: 'obs', SIM: 'sim', MINE: 'mine', AI: 'ai', AGREED: 'agreed', OPEN: 'open' };
  function tags(h) {
    return String(h || '').replace(/〔([^〕]*)〕/g, function (m, bb) {
      var i = bb.indexOf('：'), head = i < 0 ? bb : bb.slice(0, i), src = i < 0 ? '' : bb.slice(i + 1), k = head.split(/[ ，；*]/)[0];
      if (!TCLS[k]) return m;
      var lab = head.replace(/，.*$/, '').replace(/；.*$/, '');
      return ' <span class="t ' + TCLS[k] + '" title="' + (src || head).replace(/"/g, '&quot;') + '">' + lab + '</span>';
    });
  }

  /* ---------- references (APA 7) ---------- */
  var RX = REFS.map(function (r) { return { id: r.id, rx: (r.patterns || []).map(function (p) { return new RegExp(p, 'i'); }) }; });
  function refsOf(t) { var o = []; RX.forEach(function (r) { if (r.rx.some(function (x) { return x.test(t); })) o.push(r.id); }); return o; }
  var CAT_ORDER = ['官方文件', '開源程式', '規格書', '採買', '網頁設計'];
  var refl = $('#ref-list'), refRows = [];
  function refItem(r) {
    var d = document.createElement('div'); d.className = 'refi'; d.id = 'ref-' + r.id;
    var main = r.apa ? '<p class="apa">' + r.apa.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') + '</p>' : '<p class="apa muted">（沒有記下網址，只列用途）</p>';
    d.innerHTML = main + '<p class="small muted">' + tags(r.note || '') + (r.in_text ? ' 文中引用：' + r.in_text : '') + '</p>';
    refRows.push({ el: d, text: ((r.apa || '') + ' ' + (r.note || '') + ' ' + r.cat).replace(/<[^>]+>/g, '').toLowerCase() }); return d;
  }
  CAT_ORDER.forEach(function (c) { var rs = REFS.filter(function (r) { return r.cat === c; }); if (!rs.length) return; var h = document.createElement('h4'); h.className = 'refcat'; h.textContent = c; refl.appendChild(h); rs.forEach(function (r) { refl.appendChild(refItem(r)); }); });
  function filterRef() { var q = $('#ref-q').value.trim().toLowerCase(), n = 0; refRows.forEach(function (r) { var ok = !q || r.text.indexOf(q) >= 0; r.el.hidden = !ok; if (ok) n++; }); $('#ref-count').textContent = n + ' / ' + refRows.length + ' 筆'; }
  $('#ref-q').addEventListener('input', filterRef); filterRef();

  /* ---------- Q&A ---------- */
  var ql = $('#qa-list'), qrows = [];
  QA.slice().sort(function (a, c) { return a.asked < c.asked ? 1 : -1; }).forEach(function (x) {
    var d = document.createElement('details'); d.className = 'why qa'; d.id = x.id;
    var links = (x.links || []).map(function (h) { var el = document.getElementById(h.slice(1)); var s = el && el.querySelector('summary'); var t = s ? (s.querySelector('.ttl b') || s).textContent.trim() : (el ? el.textContent.trim() : h); return '<a href="' + h + '">' + t.replace(/\s+/g, ' ').slice(0, 40) + '</a>'; }).join('、');
    var rf = (x.refs || []).map(function (id) { var r = REFS.filter(function (z) { return z.id === id; })[0]; return r ? '<a href="#ref-' + id + '">' + (r.in_text || id).replace(/^\(|\)$/g, '') + '</a>' : ''; }).filter(Boolean).join('；');
    d.innerHTML = '<summary><span class="qq">' + x.q + '</span><span class="when">' + x.asked.slice(5).replace('-', '/') + '</span>' + x.tags.map(function (t) { return '<span class="tg">' + t + '</span>'; }).join('') + '</summary>' +
      '<div class="wi"><p>' + tags(x.a) + '</p>' + (links ? '<p class="small">相關：' + links + '</p>' : '') + (rf ? '<p class="small">參考資料：' + rf + '</p>' : '') + '<p class="small muted">出處：' + (x.source || '') + '</p></div>';
    ql.appendChild(d);
    qrows.push({ el: d, tags: x.tags, text: (x.q + ' ' + x.a + ' ' + (x.keywords || []).join(' ') + ' ' + x.tags.join(' ')).toLowerCase() });
  });
  var qaOn = tagBar($('#qa-tags'), uniq([].concat.apply([], QA.map(function (x) { return x.tags; }))), filterQa);
  function filterQa() {
    var q = $('#qa-q').value.trim().toLowerCase(), tg = qaOn(), n = 0;
    qrows.forEach(function (r) { var ok = (!q || q.split(/\s+/).every(function (w) { return r.text.indexOf(w) >= 0; })) && tg.every(function (t) { return r.tags.indexOf(t) >= 0; }); r.el.hidden = !ok; if (ok) n++; });
    $('#qa-count').textContent = n + ' / ' + qrows.length + ' 題'; $('#qa-empty').hidden = n > 0;
  }
  $('#qa-q').addEventListener('input', filterQa); filterQa(); $('#qa-hint').textContent = QA.length + ' 題';

  /* ---------- claim tags: classify by text, link to the source ---------- */
  var KIND = { REF: 'ref', OBS: 'obs', SIM: 'sim', MINE: 'mine', AI: 'ai', AGREED: 'agreed', OPEN: 'open' };
  var LOGKEY = [[/PROBE|探測|PAIR/, 'PGD-0095'], [/WebSearch/, 'PGD-0088'], [/pdftotext|metadata|套件|gh api/, 'PGD-0097'], [/開箱|拍攝|照片/, 'PGD-0086'], [/test\.html/, 'PGD-0092']];
  function cardLog(t) {
    var m = /PGD-\d{4}/.exec(t), card = m && m[0];
    if (!card) for (var k = 0; k < LOGKEY.length; k++) if (LOGKEY[k][0].test(t)) { card = LOGKEY[k][1]; break; }
    if (!card) return null;
    for (var i = 0; i < LOG.length; i++) if (LOG[i].card === card) return 'log-' + i; return null;
  }
  function linkTags(root) {
    $$('.t', root).forEach(function (t) {
      if (t.closest('#ref-list') || t.tagName === 'A') return;
      var k = KIND[(t.textContent.trim().split(/\s/)[0] || '')]; if (k && !t.classList.contains(k)) t.classList.add(k);
      var info = (t.title || '') + ' ' + t.textContent, rs = refsOf(info), card = cardLog(info), href = null, why = '';
      if (k === 'ref' || k === 'sim') { if (rs.length) { href = '#ref-' + rs[0]; why = '參考資料'; } else if (card) { href = '#' + card; why = '實驗記錄'; } }
      else if (k === 'obs') { if (card) { href = '#' + card; why = '實驗記錄'; } else if (rs.length) { href = '#ref-' + rs[0]; why = '參考資料'; } }
      else if (card) { href = '#' + card; why = '實驗記錄'; }
      if (!href) return;
      var a = document.createElement('a'); a.className = t.className; a.href = href;
      a.title = (t.title ? t.title + '　' : '') + '→ 點一下跳到' + why + (rs.length > 1 && href.indexOf('#ref-') === 0 ? '（同時引用 ' + rs.slice(1).join('、') + '）' : '');
      a.textContent = t.textContent; t.parentNode.replaceChild(a, t);
    });
  }
  linkTags(document);

  /* ---------- routing and reveal ---------- */
  function panelOf(el) { var p = el.closest('.panel'); return p ? p.id.replace(/^p-/, '') : null; }
  function reveal(id) {
    var el = document.getElementById(id); if (!el) return;
    for (var p = el; p; p = p.parentElement) { if (p.tagName === 'DETAILS') p.open = true; }
    el.scrollIntoView({ block: 'start' });
    if (el.classList.contains('refi') || el.classList.contains('log-row')) { el.classList.add('hit'); setTimeout(function () { el.classList.remove('hit'); }, 2400); }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]'); if (!a) return;
    var h = a.getAttribute('href'); if (h.length < 2 || h.charAt(1) === '/') return;
    var id = h.slice(1), el = document.getElementById(id); if (!el) return;
    e.preventDefault(); e.stopPropagation();
    var tab = panelOf(el);
    if (tab && window.CDRoute) window.CDRoute(tab, id); else reveal(id);
  }, true);
  window.CDSite = { reveal: reveal, onRoute: function (tab, id) { buildRail(tab); if (id) setTimeout(function () { reveal(id); }, 30); } };

  /* ---------- left rail: only the current page's middle headings (sections) and small headings under them;
     the page names themselves are in the top bar (2026-11-30 user request) ---------- */
  var rail = $('#rail'), autoId = 0;
  function ensureId(el, pre) { if (!el.id) el.id = pre + '-' + (++autoId); return el.id; }
  function smallHeads(sec) {
    var stages = $$('details.stage', sec);
    if (stages.length) return stages.map(function (st) { var h = st.querySelector('summary h3'), n = st.querySelector('summary .no'); return [ensureId(st, 'stage'), (n ? n.textContent + ' ' : '') + h.textContent]; });
    return $$('.bh', sec).map(function (h) { return [ensureId(h, 'bh'), h.textContent]; });
  }
  function buildRail(cur) {
    rail.innerHTML = '';
    $$('#p-' + cur + ' details.sec').forEach(function (s) {
      if (s.parentElement.closest('details.sec')) return;
      var sm = s.querySelector('summary'), name = sm.childNodes[0].textContent.trim();
      var sa = document.createElement('a'); sa.className = 'mid'; sa.href = '#' + ensureId(s, 'sec'); sa.textContent = name; rail.appendChild(sa);
      smallHeads(s).forEach(function (h) { var ss = document.createElement('a'); ss.className = 'sub'; ss.href = '#' + h[0]; ss.textContent = h[1]; rail.appendChild(ss); });
    });
  }

  /* ---------- hover: black wall 3 (lock-on, rising red rectangles) over whatever can be clicked ---------- */
  (function () {
    if (!window.Blackwall || !window.matchMedia || !matchMedia('(hover: hover)').matches) return;
    var SEL = 'a[href],button:not(:disabled),summary,input[type=range],select,.tag,[role=button]', cv = null, host = null;
    function place() { var r = host.getBoundingClientRect(); cv.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;z-index:60;pointer-events:none;mix-blend-mode:screen'; }
    function hide() { if (cv) { cv.remove(); cv = null; host = null; } }
    function show(el) {
      if (el === host) return; hide();
      var r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.width > 1400 || r.height > 240) return;
      host = el; cv = document.createElement('canvas'); cv.className = 'bwhover'; cv.dataset.bw = 'lock'; cv.setAttribute('aria-hidden', 'true'); place(); document.body.appendChild(cv); window.Blackwall(cv);
    }
    document.addEventListener('pointerover', function (e) { if (e.pointerType && e.pointerType !== 'mouse') return; var el = e.target.closest ? e.target.closest(SEL) : null; if (el && !el.closest('#lb,.bwbar,.fpad,#wetmodal')) show(el); else if (!el) hide(); }, true);
    document.addEventListener('pointerout', function (e) { if (host && !host.contains(e.relatedTarget)) hide(); }, true);
    window.addEventListener('scroll', function () { if (host && cv) place(); }, true);
  })();
})();
