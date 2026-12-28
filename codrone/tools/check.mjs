/* Consistency check of the CoDrone page. Fails when a fact was updated in one place but not in the others.
   node codrone/tools/check.mjs             check
   node codrone/tools/check.mjs --fix       rewrite the ?v= cache stamps in index.html, then check
   node codrone/tools/check.mjs --selftest  break copies of the files on purpose; every break must be caught */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function load() {
  const files = {};
  (function walk(dir) {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p); else files[relative(ROOT, p).replaceAll('\\', '/')] = /\.(html|js|css|mjs|py|txt)$/.test(n) ? readFileSync(p, 'utf8') : '';
    }
  })(ROOT);
  return files;
}
const stamp = text => createHash('sha256').update(text).digest('hex').slice(0, 8);
function restamp(files) {
  return files['index.html'].replace(/((?:href|src)=")((?:css|js)\/[\w./-]+)\?v=[^"]*"/g, (m, a, f) => a + f + '?v=' + stamp(files[f]) + '"');
}
function run(files, names) {
  const w = {}; w.window = w; const c = vm.createContext(w);
  for (const n of names) vm.runInContext(files[n], c, { filename: n });
  return w;
}
function packetTests(files) {
  const el = () => ({ appendChild() {}, textContent: '', className: '' });
  const ids = { out: el(), sum: el() }, w = { TextEncoder, document: { getElementById: i => ids[i], createElement: el, title: '' } };
  w.window = w; const c = vm.createContext(w);
  vm.runInContext(files['js/packet.js'], c);
  vm.runInContext(files['test.html'].match(/<script>([\s\S]*)<\/script>/)[1], c);
  const m = /(\d+) passed, (\d+) failed/.exec(ids.sum.textContent);
  return { pass: +m[1], fail: +m[2] };
}

function check(files) {
  const bad = [], html = files['index.html'], no = m => bad.push(m);
  const w = run(files, ['js/data.js', 'js/status.js', 'js/derive.js']), S = w.CDStatus, D = w.CDDerive.derive(S);
  const attrs = a => [...html.matchAll(new RegExp(' ' + a + '="([^"]*)"', 'g'))].map(m => m[1]);
  const same = (what, page, data) => {
    for (const x of new Set([...page, ...data])) {
      const n = page.filter(y => y === x).length;
      if (!data.includes(x)) no(`${what} ${x}: on the page, missing in status.js`);
      else if (n !== 1) no(`${what} ${x}: in status.js, on the page ${n} times`);
    }
  };
  // 1. page and status.js describe the same steps, stages and decisions
  same('step', attrs('data-step'), Object.keys(S.steps));
  same('stage', attrs('data-stage'), Object.keys(D.stages));
  same('decision', attrs('data-dec'), Object.keys(S.decisions));
  for (const k of attrs('data-out')) if (!(k in D.text)) no(`data-out="${k}" has no computed text`);
  for (const id of ['cur-stage', 'next-step', 'updated', 'work-now', 'work-done', 'work-todo']) if (!attrs('id').includes(id)) no(`#${id} is missing, derive.js needs it`);
  // 2. valid statuses; a finished step has a date and a run-log entry on that date
  const days = new Set(w.LOG.map(e => e.t.split(' ')[0]));
  for (const [id, s] of Object.entries(S.steps)) {
    if (s.from === 'decisions') continue;
    if (!['done', 'now', 'todo', 'parked'].includes(s.st)) no(`step ${id}: unknown status ${s.st}`);
    if (s.st === 'done' && !/^\d\d\/\d\d$/.test(s.on || '')) no(`step ${id}: done without a date (on: 'MM/DD')`);
    else if (s.st === 'done' && !days.has(s.on)) no(`step ${id}: done on ${s.on}, but data.js has no LOG entry for that day`);
  }
  for (const [k, v] of Object.entries(S.decisions)) if (!['done', 'open'].includes(v)) no(`decision ${k}: unknown status ${v}`);
  // 3. nobody typed a status or a count into the page
  for (const m of html.matchAll(/data-st="[^"]*"/g)) no(`index.html has a hand-written ${m[0]}; change js/status.js instead`);
  const text = html.replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, '');
  for (const m of text.matchAll(/\d+ 個(?:階段|完成)|\d+ 題待答|待答 \d+|定案 \d+ 條|(?:測試|跑) \d+ 項/g)) no(`index.html has a hand-written count "${m[0]}"; use data-out or data-meta`);
  // 4. test count is the real one
  const t = packetTests(files);
  if (t.fail) no(`test.html: ${t.fail} checks fail`);
  if (t.pass !== S.tests) no(`status.js says ${S.tests} tests, test.html passes ${t.pass}`);
  // 5. links lead somewhere
  const ids = new Set([...attrs('id'), ...w.QA.map(q => q.id), ...w.REFS.map(r => 'ref-' + r.id)]);
  if (attrs('id').length !== new Set(attrs('id')).size) no('index.html has a duplicate id');
  for (const h of [...attrs('href'), ...w.QA.flatMap(q => q.links)]) if (/^#[^/]/.test(h) && !ids.has(h.slice(1))) no(`link ${h} has no target`);
  for (const q of w.QA) for (const r of q.refs) if (!ids.has('ref-' + r)) no(`Q&A ${q.id}: reference ${r} does not exist`);
  for (const h of [...attrs('href'), ...attrs('src')]) if (/^(?:css|js|img|docs)\//.test(h) && !(h.split('?')[0] in files)) no(`file ${h} does not exist`);
  const keys = new Set(w.LOG.map(e => e.key));
  for (const m of files['js/site.js'].matchAll(/, '(n\d+)'\]/g)) if (!keys.has(m[1])) no(`site.js points to log key ${m[1]}, which is not in data.js`);
  // 6. old tab names (the run log keeps its old wording)
  const live = text + JSON.stringify([w.QA, w.REFS]);
  for (const m of live.matchAll(/(?:PROJECT|HARDWARE|FLOW|DOCS) ?(?:分頁|[A-Z] 區)/g)) no(`old tab name "${m[0]}"`);
  // 7. public site: no private card ids, machine names, local paths
  for (const [f, s] of Object.entries(files)) if (f !== 'tools/check.mjs') for (const m of s.matchAll(/\b(?:PGD|PF|BCI)-\d{4,8}|\b(?:DESKTOP|LAPTOP)-[A-Z0-9]{6,}|C:\\Users\\\w+|\/home\/user\//g)) no(`${f}: private text "${m[0]}"`);
  // 8. browsers must not mix an old script with a new page
  if (restamp(files) !== html) no('?v= stamps in index.html are old; run with --fix');
  return bad;
}

function selftest(good) {
  const sub = (f, a, b) => x => { if (!x[f].includes(a)) throw new Error(`selftest: "${a}" not in ${f}`); x[f] = x[f].replace(a, b); };
  const breaks = {
    'finished step without a date': sub('js/status.js', "'6.3': { st: 'todo' }", "'6.3': { st: 'done' }"),
    'finished step without a log entry': sub('js/status.js', "'6.3': { st: 'todo' }", "'6.3': { st: 'done', on: '01/02' }"),
    'step removed from status.js': sub('js/status.js', "'6.4': { st: 'todo' }", ''),
    'status typed into the page': sub('index.html', 'data-step="6.3"', 'data-step="6.3" data-st="done"'),
    'count typed into the page': sub('index.html', '<span class="hint" data-out="stages"></span>', '<span class="hint">6 個階段，4 個完成</span>'),
    'test count left behind': sub('js/status.js', 'tests: 31', 'tests: 18'),
    'broken link': sub('js/data.js', "'#hw-kit'", "'#hw-gone'"),
    'old tab name': sub('js/data.js', 'KIT 分頁 B 區', 'HARDWARE B 區'),
    'private card id': sub('js/data.js', '2026-11-27 對話', '2026-11-27 對話 PGD-0098'),
    'script changed, stamp not': sub('js/app.js', "'use strict'", "'use strict' ")
  };
  let miss = 0;
  for (const [name, f] of Object.entries(breaks)) {
    const x = { ...good }; f(x); if (name !== 'script changed, stamp not') x['index.html'] = restamp(x);
    const got = check(x); if (!got.length) miss++;
    console.log((got.length ? 'caught  ' : 'MISSED  ') + name + (got.length ? '  ->  ' + got[0] : ''));
  }
  // the example from daily use: one edit, everything follows
  const w = run(good, ['js/status.js', 'js/derive.js']), d = w.CDDerive.derive, S = JSON.parse(JSON.stringify(w.CDStatus));
  const a = d(S); S.steps['6.3'] = { st: 'done', on: '12/30' }; const b = d(S);
  const ok = a.next === '6.3' && b.next === '6.4' && b.steps['6.3'].label === '12/30' && a.stages['06'].meta !== b.stages['06'].meta;
  S.steps['6.4'] = { st: 'done', on: '12/30' }; S.steps['6.2b'] = { st: 'done', on: '12/30' };
  const c = d(S), ok2 = c.stages['06'].st === 'done' && c.next === null && c.count.done === a.count.done + 1 && c.text.stages !== a.text.stages;
  console.log((ok && ok2 ? 'ok      ' : 'FAILED  ') + 'one edit moves the step, stage, counts and next step together');
  return miss + (ok && ok2 ? 0 : 1);
}

let files = load();
if (process.argv.includes('--fix')) { files['index.html'] = restamp(files); writeFileSync(join(ROOT, 'index.html'), files['index.html']); }
const bad = check(files);
bad.forEach(m => console.log('FAIL  ' + m));
console.log(bad.length ? `${bad.length} problem(s)` : 'OK  page, status, log, links, tests and stamps agree');
let code = bad.length ? 1 : 0;
if (process.argv.includes('--selftest')) code = selftest(files) || code;
process.exit(code ? 1 : 0);
