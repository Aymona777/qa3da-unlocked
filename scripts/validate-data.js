/* validate-data.js — runs the data files in a sandbox, checks every category and question.
 * Run: node scripts/validate-data.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dataDir = path.join(__dirname, '..', 'public', 'data');
const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.js')).sort();

const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of files) {
  vm.runInContext(fs.readFileSync(path.join(dataDir, f), 'utf8'), sandbox, { filename: f });
}
const cats = sandbox.window.Q3DA_CATS || [];
let errors = 0;
const fail = (m) => { errors++; console.error('FAIL ' + m); };
const seenIds = new Set();
const seenQ = new Map();
const groups = new Set();
let totalQ = 0;

if (!cats.length) fail('no categories loaded');

for (const c of cats) {
  if (!c.id || !/^[a-z0-9-]+$/.test(c.id)) fail('bad category id: ' + c.id);
  if (seenIds.has(c.id)) fail('duplicate category id: ' + c.id);
  seenIds.add(c.id);
  if (!c.name) fail('category without name: ' + c.id);
  if (!c.icon) fail('category without icon: ' + c.id);
  if (!/^#[0-9a-fA-F]{6}$/.test(c.color || '')) fail('bad color on ' + c.id + ': ' + c.color);
  if (!c.group) fail('category without group: ' + c.id);
  groups.add(c.group);
  if (!Array.isArray(c.qs) || c.qs.length < 8) fail('category too small (' + (c.qs ? c.qs.length : 0) + '): ' + c.id);
  if (!c.desc) fail('category without desc: ' + c.id);

  for (const q of c.qs || []) {
    totalQ++;
    if (!q.q || typeof q.q !== 'string' || q.q.trim().length < 4) fail('bad question in ' + c.id + ': ' + JSON.stringify(q));
    if (!q.a || typeof q.a !== 'string' || q.a.trim().length < 1) fail('bad answer in ' + c.id + ' for: ' + q.q);
    if (q.y !== undefined && typeof q.y !== 'boolean') fail('y must be boolean: ' + q.q);
    if (q.y && !/^[\d\u0660-\u0669.\s]+$/.test(q.a.trim())) fail('y:true but answer not numeric: ' + q.q + ' => ' + q.a);
    if (q.d !== undefined && !(q.d === 1 || q.d === 2 || q.d === 3)) fail('d must be 1|2|3: ' + q.q);
    if (q.type !== undefined && !['tf', 'open', 'mc'].includes(q.type)) fail('bad type on: ' + q.q);
    if (q.type === 'tf' && !['صح', 'غلط'].includes(String(q.a).trim())) fail('tf answer must be صح/غلط: ' + q.q + ' => ' + q.a);
    if (q.opts !== undefined) {
      if (!Array.isArray(q.opts) || q.opts.length < 2) fail('opts must be an array: ' + q.q);
      else if (!q.opts.map(String).includes(String(q.a).trim())) fail('opts must include the answer: ' + q.q);
    }
    if (q.en !== undefined && (!q.en || typeof q.en.q !== 'string' || typeof q.en.a !== 'string' || !q.en.q.trim() || !q.en.a.trim())) fail('bad en block: ' + q.q);
    const key = q.q.trim() + '|' + (q.emoji || '');
    if (seenQ.has(key)) fail('duplicate question: "' + key + '" in ' + c.id + ' and ' + seenQ.get(key));
    else seenQ.set(key, c.id);
  }
}

console.log('files: ' + files.length + ' | categories: ' + cats.length + ' | questions: ' + totalQ + ' | groups: ' + [...groups].join('، '));
cats.sort((a, b) => b.qs.length - a.qs.length).forEach(c => console.log('  ' + c.id.padEnd(18) + String(c.qs.length).padStart(3) + '  ' + c.name));
if (errors) { console.error('\n' + errors + ' error(s)'); process.exit(1); }
console.log('\ndata: all checks passed');
