// V2 (sheet-only) test: loads Code.gs into a fake Apps Script, fills the fake Sheet from JSON
// exported from the real Sheet, then checks every student, the open/close rules and the page config.
// Usage: node tests/v2_test.js <students.json> <tabs.json> [out.html]
//   students.json: [[學號,姓名,班級,試場,座位,狀態,名單姓名,其他寫法,備註], ...]  (real data: keep it out of the repo)
//   tabs.json: {"考程": [[...]], "考程(英文)": [[...]], "試場": [[...]], "設定": [[...]]}
const fs = require('fs'), vm = require('vm'), path = require('path');
const { makeGlobals } = require('./fakegas');
const [students, tabs, outHtml] = process.argv.slice(2);
const rows = JSON.parse(fs.readFileSync(students, 'utf8'));
const T = JSON.parse(fs.readFileSync(tabs, 'utf8'));
const G = makeGlobals(); const ctx = vm.createContext(Object.assign({}, G));
vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8') +
  '\n;globalThis.__api = { setup, lookup, doGet, openState_, settings_, publicConfig_, parseTime_ };', ctx);
const api = ctx.__api, ss = G.ss;
const put = (name, grid) => { const sh = ss.getSheetByName(name) || ss.insertSheet(name); sh.grid = grid.map(r => r.slice()); };
put('學生資料', [['學號','姓名','班級','試場','座位','狀態','名單姓名','其他寫法','備註']].concat(rows));
ss.sheets = ss.sheets.filter(s => s.name !== '工作表1');
for (const k of ['設定', '考程', '考程(英文)', '試場']) put(k, T[k]);
const log = console.log; console.log = () => {}; api.setup(); console.log = log;
let fails = 0; const check = (ok, msg) => { if (!ok) { fails++; console.log('FAIL', msg); } };

// 1. every student with a 學號 gets their own seat
let ok = 0, skipped = 0;
for (const r of rows) {
  if (!r[0]) { skipped++; continue; }
  const res = api.lookup(r[0], r[1], {});
  const good = res.type === 'seat' && res.room === Number(r[3]) && res.seat === r[4];
  if (good) ok++; else check(false, 'student ' + r[0] + ' ' + JSON.stringify(res));
}
console.log('students:', ok, 'ok,', skipped, 'without 學號 skipped');
check(api.lookup(rows.find(r => r[0])[0], '王大明', {}).key === 'mismatch', 'wrong name → mismatch');
check(api.lookup('999999999', '王大明', {}).key === 'noId', 'unknown id → noId');
check(api.lookup('12', '王大明', {}).key === 'badId', 'short id → badId');
const logRows = ss.getSheetByName('紀錄').grid.length - 1;
check(logRows === ok + 3, 'log rows ' + logRows);
check(!JSON.stringify(ss.getSheetByName('紀錄').grid).includes(rows[0][1]), 'log has no names');

// 2. open / close rules
const set = k => ss.getSheetByName('設定').grid.find(r => r[0] === k);
const st = () => api.openState_(api.settings_()).state;
const keep = ['開放查詢','查詢開始','查詢結束'].map(k => set(k)[1]);
set('開放查詢')[1] = '否'; check(st() === 'closed', '否 → closed');
check(api.lookup(rows[0][0] || rows[1][0], rows[0][1], {}).key === 'closed', 'lookup refused when closed');
set('開放查詢')[1] = '是 '; check(st() === 'open', '"是 " → open');
set('查詢開始')[1] = '2099/01/01 08:00'; check(st() === 'notYet', 'future start → notYet');
check(api.openState_(api.settings_()).start === '2099/01/01 08:00', 'start shown in Taiwan time');
set('查詢開始')[1] = ''; set('查詢結束')[1] = '2020/01/01 00:00'; check(st() === 'ended', 'past end → ended');
set('查詢結束')[1] = '12/24/2099 12:00'; check(st() === 'open', 'm/d/y end in future → open');
const d = api.parseTime_('2026/12/20 18:00'); check(d.toISOString() === '2026-12-20T10:00:00.000Z', 'Taiwan time parse ' + d.toISOString());
['開放查詢','查詢開始','查詢結束'].forEach((k, i) => { set(k)[1] = keep[i]; });

// 3. page config: public info only
const cfg = api.publicConfig_(), js = JSON.stringify(cfg);
check(!rows.some(r => r[0] && js.includes(r[0])), 'no student IDs in page config');
check(Object.keys(cfg.rooms).length === T['試場'].length - 1, 'rooms ' + Object.keys(cfg.rooms).length);
console.log('config:', cfg.title, '|', cfg.sub, '|', JSON.stringify(cfg.open), '| room 35:', JSON.stringify(cfg.rooms[35]));
const page = api.doGet();
check(!/<\?/.test(page.html), 'template fully rendered');
console.log('page title:', page.title);
if (outHtml) fs.writeFileSync(outHtml, page.html);
console.log(fails ? fails + ' FAILED' : 'all checks passed');
process.exit(fails ? 1 : 0);
