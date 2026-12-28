/* CoDrone progress: the ONLY place where progress is written by hand.
   To finish a step, change its one line here (st + on) and append one LOG entry in data.js. Everything else on the page
   (header "目前" and "下一步", stage chips, 進行中/已完成/未開始 grouping, counts, step marks, dates) is computed by derive.js.
   Never type a status, a count or a "next step" into index.html: tools/check.mjs rejects it.
   st: done (needs on: 'MM/DD') | now | todo | parked (擱置). Steps with from: 'decisions' follow the decisions below. */
(function (root) {
  root.CDStatus = {
    steps: {
      '1.1': { st: 'done', on: '11/27' },
      '2.1': { st: 'done', on: '11/27' },
      '2.2': { st: 'done', on: '11/27' },
      '2.3': { st: 'done', on: '11/27' },
      '3.1': { st: 'done', on: '11/27' },
      '3.2': { st: 'done', on: '11/27' },
      '3.3': { from: 'decisions' },
      '4.1': { st: 'done', on: '11/27' },
      '5.1': { st: 'done', on: '11/27' },
      '5.2': { st: 'done', on: '11/30' },
      '6.1': { st: 'done', on: '11/27' },
      '6.2': { st: 'done', on: '11/27' },
      '6.2b': { st: 'parked', on: '11/30' },
      '6.3': { st: 'todo' },
      '6.4': { st: 'todo' }
    },
    // rows of the 定案總表: done = 定案, open = 待答
    decisions: { link: 'done', host: 'done', scope: 'done', packet: 'done', desktop: 'done', otg: 'open', portrait: 'open', full: 'open' },
    // number of checks in test.html; tools/check.mjs runs them and compares
    tests: 31
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CDStatus;
})(typeof window !== 'undefined' ? window : this);
