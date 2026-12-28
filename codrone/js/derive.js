/* Computes every progress display from status.js, so one edit there updates all of them.
   derive() is pure (tools/check.mjs calls it in Node); apply() writes the result into the page. Load before site.js. */
(function (root) {
  'use strict';
  var STAGE_LABEL = { done: '完成', now: '進行中', todo: '未開始' };
  var STEP_LABEL = { done: '', now: '進行中', todo: '', open: '等你回答', parked: '擱置' };
  var DEC_LABEL = { done: '定案', open: '待答' };

  function derive(S) {
    var ids = Object.keys(S.steps), dec = Object.keys(S.decisions);
    var open = dec.filter(function (k) { return S.decisions[k] === 'open'; }).length;
    var steps = {}, stages = {}, next = null;
    ids.forEach(function (id) {
      var s = S.steps[id], st = s.from === 'decisions' ? (open ? 'open' : 'done') : s.st, no = '0' + id.split('.')[0];
      steps[id] = { st: st, label: [s.on, STEP_LABEL[st]].filter(Boolean).join(' ') };
      (stages[no] = stages[no] || { ids: [] }).ids.push(id);
      if (!next && (st === 'now' || st === 'todo')) next = id;
    });
    var nos = Object.keys(stages).sort(), count = { done: 0, now: 0, todo: 0 };
    nos.forEach(function (no) {
      var g = stages[no], n = function (st) { return g.ids.filter(function (i) { return steps[i].st === st; }).length; };
      var total = g.ids.length, done = n('done'), parked = n('parked');
      g.st = done === total ? 'done' : (n('todo') + parked === total ? 'todo' : 'now');
      g.label = STAGE_LABEL[g.st];
      g.meta = '步驟 ' + done + ' / ' + total + ' 完成' + (n('open') ? '，' + open + ' 題待答' : '') + (parked ? '，' + parked + ' 步擱置' : '');
      count[g.st]++;
    });
    return {
      steps: steps, stages: stages, next: next, nextStage: next ? '0' + next.split('.')[0] : null, count: count,
      text: {
        stages: nos.length + ' 個階段，' + count.done + ' 個完成',
        decisions: '定案 ' + (dec.length - open) + ' 條、待答 ' + open + ' 題',
        tests: String(S.tests)
      },
      decisions: S.decisions
    };
  }

  function apply(D, doc, log) {
    function all(sel) { return [].slice.call(doc.querySelectorAll(sel)); }
    function chip(el, st, label) { el.dataset.st = st; el.textContent = label; }
    all('[data-step]').forEach(function (el) {
      var s = D.steps[el.dataset.step]; el.dataset.st = s.st;
      el.querySelector('.ttl small').textContent = s.label;
    });
    all('[data-stage]').forEach(function (el) {
      var g = D.stages[el.dataset.stage]; el.dataset.st = g.st;
      chip(el.querySelector('summary .chip'), g.st, g.label);
      el.querySelector('[data-meta]').textContent = g.meta;
    });
    ['now', 'done', 'todo'].forEach(function (st) {   // put each stage under its heading, in number order
      var at = doc.getElementById('work-' + st);
      all('[data-stage]').filter(function (el) { return el.dataset.st === st; })
        .sort(function (a, b) { return a.dataset.stage < b.dataset.stage ? -1 : 1; })
        .forEach(function (el) { at.after(el); at = el; });
      if (!D.count[st]) { var p = doc.createElement('p'); p.className = 'muted small'; p.textContent = '目前沒有' + { now: '進行中', done: '已完成', todo: '未開始' }[st] + '的階段。'; at.after(p); }
    });
    all('[data-dec]').forEach(function (el) { var st = D.decisions[el.dataset.dec]; chip(el.querySelector('.chip'), st, DEC_LABEL[st]); });
    all('[data-out]').forEach(function (el) { el.textContent = D.text[el.dataset.out]; });
    var step = D.next && doc.querySelector('[data-step="' + D.next + '"]'), title = step ? step.querySelector('.ttl b').textContent : '';
    var cur = doc.getElementById('cur-stage'), stage = D.nextStage && doc.querySelector('[data-stage="' + D.nextStage + '"]');
    chip(cur, stage ? 'now' : 'done', stage ? D.nextStage + ' ' + stage.querySelector('h3').textContent : '全部完成');
    cur.setAttribute('href', stage ? '#' + stage.id : '#work');
    var nx = doc.getElementById('next-step'); nx.textContent = step ? D.next + ' ' + title : '沒有未完成的步驟';
    if (step) { step.id = step.id || 'next-target'; nx.setAttribute('href', '#' + step.id); }
    doc.getElementById('updated').textContent = log.length ? log[log.length - 1].t.split(' ')[0] : '';
  }

  var api = { derive: derive, apply: apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CDDerive = api;
  if (typeof document !== 'undefined') apply(derive(root.CDStatus), document, root.LOG || []);
})(typeof window !== 'undefined' ? window : this);
