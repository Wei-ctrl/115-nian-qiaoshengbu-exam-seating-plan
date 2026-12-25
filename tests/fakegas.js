// Minimal fake of the Apps Script services Code.gs uses, backed by in-memory grids.
const crypto = require('crypto');
function colNum(s){ let n=0; for (const ch of s) n = n*26 + ch.charCodeAt(0)-64; return n; }
function makeSheet(ss, name){
  const sh = { name, grid: [], maxRows: 1000, frozen: 0, cf: [], fmt: {} };
  const ensure = (r,c) => { while (sh.grid.length < r) sh.grid.push([]); const row = sh.grid[r-1]; while (row.length < c) row.push(''); };
  const get = (r,c) => (sh.grid[r-1] && sh.grid[r-1][c-1] !== undefined) ? sh.grid[r-1][c-1] : '';
  function range(r,c,nr,nc){
    const R = {
      getRow: () => r,
      setValues(v){ v.forEach((row,i)=>row.forEach((x,j)=>{ ensure(r+i,c+j); sh.grid[r+i-1][c+j-1]=x; })); return R; },
      setValue(v){ ensure(r,c); sh.grid[r-1][c-1]=v; return R; },
      setFormula(v){ return R.setValue(v); },
      getDisplayValues(){ const o=[]; for(let i=0;i<nr;i++){const row=[]; for(let j=0;j<nc;j++) row.push(String(get(r+i,c+j))); o.push(row);} return o; },
      getValues(){ const o=[]; for(let i=0;i<nr;i++){const row=[]; for(let j=0;j<nc;j++) row.push(get(r+i,c+j)); o.push(row);} return o; },
      getDisplayValue(){ return String(get(r,c)); },
      setNumberFormat(){ return R; }, setFontWeight(){ return R; }, setBackground(){ return R; },
      setFontColor(){ return R; }, setFontSize(){ return R; },
      createTextFinder(text){ let whole=false; const F = { matchEntireCell(b){ whole=b; return F; }, findNext(){
        for(let i=0;i<nr;i++) for(let j=0;j<nc;j++){ const v=String(get(r+i,c+j)); if (whole ? v===text : v.includes(text)) return range(r+i,c+j,1,1); }
        return null; } }; return F; }
    };
    return R;
  }
  Object.assign(sh, {
    getName: () => sh.name, setName(n){ ss._rename(sh, n); return sh; },
    getLastRow: () => { for (let i=sh.grid.length;i>0;i--) if (sh.grid[i-1].some(x=>x!=='')) return i; return 0; },
    getLastColumn: () => Math.max(0, ...sh.grid.map(r => { for (let j=r.length;j>0;j--) if (r[j-1]!=='') return j; return 0; })),
    getMaxRows: () => Math.max(sh.maxRows, sh.grid.length),
    getRange(a, c, nr, nc){
      if (typeof a === 'number') return range(a, c, nr||1, nc||1);
      const m = a.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+)?)?$/);
      const c1 = colNum(m[1]), r1 = +m[2];
      if (!m[3]) return range(r1, c1, 1, 1);
      const c2 = colNum(m[3]), r2 = m[4] ? +m[4] : sh.getMaxRows();
      return range(r1, c1, r2-r1+1, c2-c1+1);
    },
    appendRow(v){ sh.grid.push(v.map(x => x instanceof Date ? x.toISOString() : x)); return sh; },
    setFrozenRows(n){ sh.frozen=n; }, setColumnWidths(){}, setColumnWidth(){},
    setConditionalFormatRules(r){ sh.cf=r; }, clear(){ sh.grid=[]; return sh; }
  });
  return sh;
}
function makeSpreadsheet(){
  const ss = { sheets: [], tz: null };
  ss._rename = (sh, n) => { sh.name = n; };
  ss.getSheetByName = n => ss.sheets.find(s => s.name === n) || null;
  ss.getSheets = () => ss.sheets;
  ss.insertSheet = (n, idx) => { const s = makeSheet(ss, n); if (idx === 0) ss.sheets.unshift(s); else ss.sheets.push(s); return s; };
  ss.setSpreadsheetTimeZone = tz => { ss.tz = tz; };
  ss.sheets.push(makeSheet(ss, '工作表1'));
  return ss;
}
function makeGlobals(){
  const ss = makeSpreadsheet();
  const props = {};
  const ruleBuilder = () => { const b = { whenFormulaSatisfied(){return b;}, setBackground(){return b;}, setRanges(){return b;}, build(){ return {}; } }; return b; };
  return {
    ss,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, newConditionalFormatRule: ruleBuilder, getUi(){ throw new Error('no ui'); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k,v) => { props[k]=v; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => { const t = new Date(d.getTime() + 8 * 3600e3), p = n => String(n).padStart(2, '0');
        return t.getUTCFullYear() + '/' + p(t.getUTCMonth() + 1) + '/' + p(t.getUTCDate()) + ' ' + p(t.getUTCHours()) + ':' + p(t.getUTCMinutes()); },
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(b => b > 127 ? b - 256 : b)
    },
    HtmlService: {
      createHtmlOutputFromFile(){ const o = { setTitle(){return o;}, addMetaTag(){return o;} }; return o; },
      // Only supports the <?!= name ?> scriptlets index.html uses
      createTemplateFromFile(name){
        const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'apps-script', name + '.html'), 'utf8');
        const t = { evaluate(){ const html = src.replace(/<\?!=\s*(\w+)\s*\?>/g, (m, k) => t[k]);
          const o = { html, title: '', setTitle(x){ o.title = x; return o; }, addMetaTag(){ return o; }, getContent(){ return html; } }; return o; } };
        return t;
      }
    },
    console
  };
}
module.exports = { makeGlobals };
