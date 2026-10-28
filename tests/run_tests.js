const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..');
const { makeGlobals } = require('./fakegas');
const G = makeGlobals();
const ctx = vm.createContext(Object.assign({}, G));
const src = fs.readFileSync(path.join(ROOT, 'apps-script/Data.gs'),'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'apps-script/Code.gs'),'utf8') +
  '\n;globalThis.__api = { setup, lookup, decide_, getRow_, norm_ };';
vm.runInContext(src, ctx);
const api = ctx.__api;
const logs = []; const origLog = console.log; console.log = (...a) => logs.push(a.join(' '));
api.setup();
console.log = origLog;
console.log('setup output:\n  ' + logs.join('\n  '));
const ss = G.ss;
console.log('tabs:', ss.sheets.map(s => s.name).join(', '), '| tz', ss.tz);
const data = ss.getSheetByName('學生資料');
console.log('data rows:', data.getLastRow() - 1, '| first row:', data.grid[1].join(' | '));

// every student vs the merged CSV
const csv = fs.readFileSync(path.join(ROOT, 'data/學生資料庫_學號全名座位.csv'),'utf8').replace(/^﻿/,'').trim().split('\n').slice(1)
  .map(l => l.split(','));
const meta = { lang: 'zh', mobile: true };
let ok = 0, bad = [];
for (const r of csv) {
  const [id, name, cls, no, room, seat, , st] = r;
  let res, want;
  if (st === '特輔班') { res = api.lookup(id, name.replace('O','某'), meta); want = res.type==='err' && res.key==='notOnPlan' && res.cls===cls; }
  else if (st === '座位表找不到') { res = api.lookup(id, name.replace('O','某'), meta); want = res.key==='notFound'; }
  else if (st === '姓名待確認') { continue; }
  else if (st.startsWith('推測')) { res = api.lookup(id, name.replace('O','某'), meta); want = res.type==='seat' && res.kind===1 && String(res.room)===room && res.seat===seat; }
  else { res = api.lookup(id, name, meta); want = res.type==='seat' && res.kind===0 && String(res.room)===room && res.seat===seat && res.cls===cls; }
  if (want) ok++; else bad.push([id, name, st, JSON.stringify(res)]);
}
console.log('bulk check:', ok, 'ok,', bad.length, 'bad'); bad.slice(0,10).forEach(b => console.log('  BAD', b.join(' ')));

const show = (id, name) => console.log(' ', id, JSON.stringify(name), '=>', JSON.stringify(api.lookup(id, name, meta)));
console.log('special cases:');
show('914100005','黃禮盛'); show('914100602','黃金盛'); show('914100602','黃某盛');
show('915100526','王莉莉'); show('915101387','王佳莉');
show('915101600','杜佳璇'); show('915101600','杜佳曉'); show('914101259','張參克');
show('914100649','熊继贤'); show('９１４１００６４９','熊 繼賢'); show('914100649','熊某賢'); show('914100649','王繼賢');
show('123','某某'); show('999999999','陳小明'); show('914100649','熊');
show('915101090','陶某雄'); show('915100675','胡某秀'); show('915100746','陳某耀');

const log = ss.getSheetByName('紀錄');
console.log('log rows:', log.getLastRow() - 1, '| header:', log.grid[0].join(','), '| sample:', log.grid[log.grid.length-1].join(' | '));
const stats = ss.getSheetByName('統計');
console.log('stats formulas:'); stats.grid.forEach((r,i) => r.forEach((v,j) => { if (String(v).startsWith('=')) console.log('  ', String.fromCharCode(65+j)+(i+1), v); }));
// check no other student data leaks: response keys
const keys = new Set(); for (const r of csv.slice(0,200)) Object.keys(api.lookup(r[0], r[1], meta)).forEach(k => keys.add(k));
console.log('response keys ever returned:', [...keys].join(','));
