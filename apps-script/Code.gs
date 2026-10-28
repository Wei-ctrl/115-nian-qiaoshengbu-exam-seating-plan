/**
 * 期中考座位查詢 — Google Apps Script 版
 *
 * 這個專案綁定在一份 Google 試算表上：
 *   學生資料  每位學生一列（學號、全名、試場、座位…），只有你看得到
 *   紀錄      每次查詢自動加一列（匿名），用來證明有多少人在用
 *   統計      用公式自動算出總次數、不重複學生、每日次數…
 *
 * 網頁（index.html）只會拿到「查詢結果」，拿不到任何其他同學的資料。
 * 第一次使用：在上方選 setup → 執行，之後部署成網頁應用程式。
 */

const DATA_SHEET = '學生資料';
const LOG_SHEET = '紀錄';
const STATS_SHEET = '統計';

/* ============================== 網頁 ============================== */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('期中考座位查詢')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/**
 * 網頁用 google.script.run.lookup(...) 呼叫這裡。
 * 回傳 {type:'seat', name, cls, room, seat, kind} 或 {type:'err', key, cls?, opts?}
 * kind: 0 = 完全符合, 1 = 座位是推測的, 3 = 名字有一個字和座位表不同
 */
function lookup(rawId, rawName, meta) {
  const id = toDigits_(rawId);
  const name = norm_(rawName);
  let res;
  try {
    res = id.length !== 9 ? { type: 'err', key: 'badId' } : decide_(getRow_(id), name);
  } catch (e) {
    console.error(e);
    return { type: 'err', key: 'server' };
  }
  logLookup_(id, res, meta || {});
  return res;
}

/* ============================== 查詢邏輯 ============================== */

/** 用學號在「學生資料」找那一列，回傳 {欄位名稱: 值}，找不到回傳 null */
function getRow_(id) {
  const sh = ss_().getSheetByName(DATA_SHEET);
  if (!sh) throw new Error('找不到「' + DATA_SHEET + '」分頁，請先執行 setup');
  const lastCol = sh.getLastColumn(), lastRow = sh.getLastRow();
  if (lastRow < 2) return null;
  const head = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(s => String(s).trim());
  const idCol = head.indexOf('學號') + 1;
  if (!idCol) throw new Error('「' + DATA_SHEET + '」第一列沒有「學號」欄');
  const hit = sh.getRange(2, idCol, lastRow - 1, 1)
    .createTextFinder(id).matchEntireCell(true).findNext();
  if (!hit) return null;
  const vals = sh.getRange(hit.getRow(), 1, 1, lastCol).getDisplayValues()[0];
  const row = {};
  head.forEach((h, i) => { if (h) row[h] = String(vals[i]).trim(); });
  return row;
}

/** 純邏輯：依照那一列資料和輸入的名字決定回傳什麼（不讀試算表，方便測試） */
function decide_(row, name) {
  const err = (key, extra) => Object.assign({ type: 'err', key: key }, extra || {});
  if (!row) return err('noId');
  if (Array.from(name).length < 2) return err('shortName');

  const names = splitList_(row['姓名']);            // 「黃禮盛／黃金盛」= 還沒確認的兩個候選
  const alts = splitList_(row['其他寫法']);          // 也接受的寫法，例如 杜佳曉
  const masks = [row['名單姓名']].concat(names, alts)
    .filter(Boolean).map(s => maskOf_(norm_(s)));
  if (masks.indexOf(maskOf_(name)) < 0) return err('mismatch');

  const cls = row['班級'] || '', st = row['狀態'] || '';
  if (st.indexOf('特輔') >= 0) return err('notOnPlan', { cls: cls });

  const rooms = splitList_(row['試場']), seats = splitList_(row['座位']).map(pad4_);
  if (!rooms.length || !seats.length) return err('notFound', { cls: cls });

  if (names.length > 1) {
    const i = names.findIndex(n => norm_(n) === name);
    if (i >= 0 && rooms[i] && seats[i]) return seat_(name, cls, rooms[i], seats[i], 0);
    const n = Math.min(rooms.length, seats.length);
    const opts = [];
    for (let j = 0; j < n; j++) opts.push([Number(rooms[j]), seats[j]]);
    return err('maybe', { cls: cls, opts: opts });
  }

  const exact = names.concat(alts).some(n => norm_(n) === name);
  const kind = st.indexOf('推測') >= 0 ? 1 : exact ? 0 : 3;
  return seat_(name, cls, rooms[0], seats[0], kind);
}

function seat_(name, cls, room, seat, kind) {
  return { type: 'seat', name: name, cls: cls, room: Number(room), seat: seat, kind: kind };
}

/* ============================== 使用紀錄 ============================== */

const OUTCOME = {
  seat: '找到座位', badId: '學號格式錯誤', noId: '查無學號', shortName: '姓名太短',
  mismatch: '學號姓名不符', notOnPlan: '特輔班', notFound: '座位表找不到', maybe: '需到公告確認'
};

/** 每次查詢加一列。不存姓名和學號，只存一個打亂過的代碼，用來算「不重複學生數」 */
function logLookup_(id, res, meta) {
  try {
    const sh = ss_().getSheetByName(LOG_SHEET);
    if (!sh) return;
    const key = res.type === 'seat' ? 'seat' : res.key;
    const idExists = key !== 'badId' && key !== 'noId';
    sh.appendRow([
      new Date(),
      OUTCOME[key] || key,
      res.cls || '',
      res.room || '',
      idExists ? anonId_(id) : '',
      meta.lang === 'en' ? 'English' : '中文',
      meta.mobile ? '手機' : '電腦'
    ]);
  } catch (e) {
    console.error(e);   // 紀錄失敗不影響查詢
  }
}

function anonId_(id) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt_() + '|' + id, Utilities.Charset.UTF_8);
  return bytes.slice(0, 6).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function salt_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('SALT');
  if (!s) { s = Utilities.getUuid(); props.setProperty('SALT', s); }
  return s;
}

/* ============================== 初始設定 ============================== */

/** 第一次執行：寫入學生資料、建立「紀錄」和「統計」分頁、做一次測試查詢 */
function setup() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone('Asia/Taipei');
  salt_();

  // 1. 學生資料（已經有就不覆蓋，保留你改過的內容）
  let data = ss.getSheetByName(DATA_SHEET);
  if (!data) {
    const first = ss.getSheets()[0];
    data = first.getLastRow() === 0 ? first.setName(DATA_SHEET) : ss.insertSheet(DATA_SHEET, 0);
    if (typeof STUDENT_DATA === 'undefined') throw new Error('找不到 Data.gs 裡的 STUDENT_DATA');
    const rows = STUDENT_DATA.length, cols = STUDENT_DATA[0].length;
    const rng = data.getRange(1, 1, rows, cols);
    rng.setNumberFormat('@');                      // 全部當文字，座位 0104 才不會變成 104
    rng.setValues(STUDENT_DATA.map(r => r.map(v => String(v))));
    data.getRange(1, 1, 1, cols).setFontWeight('bold').setBackground('#000000').setFontColor('#ffffff');
    data.setFrozenRows(1);
    data.setColumnWidths(1, cols, 110);
    data.setColumnWidth(cols, 360);
    const stCol = columnLetter_(STUDENT_DATA[0].indexOf('狀態') + 1);
    const rule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($' + stCol + '2<>"",$' + stCol + '2<>"已確認",$' + stCol + '2<>"特輔班")')
      .setBackground('#FFF2CC')
      .setRanges([data.getRange(2, 1, Math.max(data.getMaxRows() - 1, 1), cols)])
      .build();
    data.setConditionalFormatRules([rule]);
    console.log('已寫入學生資料：' + (rows - 1) + ' 位');
  } else {
    console.log('「' + DATA_SHEET + '」已存在，沒有覆蓋');
  }

  // 2. 紀錄
  let log = ss.getSheetByName(LOG_SHEET);
  if (!log) {
    log = ss.insertSheet(LOG_SHEET);
    log.getRange(1, 1, 1, 7).setValues([['時間', '結果', '班級', '試場', '匿名代碼', '語言', '裝置']])
      .setFontWeight('bold').setBackground('#000000').setFontColor('#ffffff');
    log.setFrozenRows(1);
    log.getRange('A2:A').setNumberFormat('yyyy/mm/dd hh:mm:ss');
    log.setColumnWidth(1, 160);
  }

  // 3. 統計（每次 setup 都重建公式）
  let st = ss.getSheetByName(STATS_SHEET) || ss.insertSheet(STATS_SHEET);
  st.clear();
  const head = data.getRange(1, 1, 1, data.getLastColumn()).getDisplayValues()[0];
  const stc = columnLetter_(head.indexOf('狀態') + 1);
  const L = "'" + LOG_SHEET + "'!", D = "'" + DATA_SHEET + "'!";
  st.getRange('A1').setValue('使用統計（自動更新）').setFontWeight('bold').setFontSize(14);
  st.getRange('A3:B10').setValues([
    ['總查詢次數', '=COUNTA(' + L + 'A2:A)'],
    ['成功找到座位', '=COUNTIF(' + L + 'B2:B,"找到座位")'],
    ['不重複學生（找到座位）', '=IFERROR(COUNTUNIQUE(FILTER(' + L + 'E2:E,' + L + 'B2:B="找到座位")),0)'],
    ['座位表上的學生總數', '=COUNTA(' + D + 'A2:A)-COUNTIF(' + D + stc + '2:' + stc + ',"特輔班")'],
    ['已使用的學生比例', '=IFERROR(B5/B6,0)'],
    ['成功率', '=IFERROR(B4/B3,0)'],
    ['第一次查詢', '=IF(B3=0,"",MIN(' + L + 'A2:A))'],
    ['最近一次查詢', '=IF(B3=0,"",MAX(' + L + 'A2:A))']
  ]);
  st.getRange('B7:B8').setNumberFormat('0.0%');
  st.getRange('B9:B10').setNumberFormat('yyyy/mm/dd hh:mm');
  st.getRange('A3:A10').setFontWeight('bold');

  const q = (range, sql) => '=IFERROR(QUERY(' + L + range + ',"' + sql + '",0),"尚無資料")';
  st.getRange('A12:J12').setValues([['每日查詢次數', '', '', '各班使用（找到座位）', '', '', '裝置', '', '', '查詢結果']])
    .setFontWeight('bold');
  st.getRange('A13').setFormula(q('A2:B', "select toDate(A), count(A) where A is not null group by toDate(A) label toDate(A) '日期', count(A) '次數'"));
  st.getRange('D13').setFormula(q('B2:C', "select C, count(B) where B = '找到座位' group by C order by count(B) desc label C '班級', count(B) '次數'"));
  st.getRange('G13').setFormula(q('B2:G', "select G, count(B) where B is not null group by G label G '裝置', count(B) '次數'"));
  st.getRange('J13').setFormula(q('B2:B', "select B, count(B) where B is not null group by B order by count(B) desc label B '結果', count(B) '次數'"));
  st.getRange('A14:A').setNumberFormat('yyyy/mm/dd (ddd)');   // 日期欄：不然會顯示成 46316 這種數字
  st.setColumnWidth(1, 190);
  st.setColumnWidth(2, 150);
  st.setColumnWidth(4, 120);
  st.setColumnWidth(10, 120);

  // 4. 測試：用第一位學生查一次（不寫入紀錄）
  const sample = getRow_(String(data.getRange(2, head.indexOf('學號') + 1).getDisplayValue()));
  console.log('測試查詢：' + JSON.stringify(decide_(sample, norm_(sample['姓名']))));
  console.log('完成！接著按「部署 → 新增部署作業 → 網頁應用程式」。');
}

/** 試算表上方會多一個選單，可以重新建立統計 */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('座位查詢')
    .addItem('重新建立統計分頁', 'setup')
    .addToUi();
}

/* ============================== 小工具 ============================== */

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function toDigits_(s) {
  return String(s || '').replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '');
}

/** 去空白、簡體/異體字轉成座位表用的繁體 */
function norm_(s) {
  return Array.from(String(s || '').replace(/[\s　·・.．]/g, '')).map(ch => VARIANTS[ch] || ch).join('');
}

/** 黃燕兒 → 黃O兒；寧日瓊香 → 寧OO香（和編班名單的遮罩一樣） */
function maskOf_(n) {
  const a = Array.from(n);
  if (a.length < 2) return n;
  return a.length === 2 ? a[0] + 'O' : a[0] + 'O'.repeat(a.length - 2) + a[a.length - 1];
}

function splitList_(s) {
  return String(s || '').split(/[／\/、,，;；]/).map(x => x.trim()).filter(Boolean);
}

function pad4_(s) {
  const d = String(s).replace(/\D/g, '');
  return d ? ('0000' + d).slice(-4) : String(s);
}

function columnLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** 簡體、異體字對照（輸入 黄 也能對到 黃） */
const VARIANTS = {"黄":"黃","蒋":"蔣","髙":"高","荣":"榮","寳":"寶","强":"強","藴":"蘊","麃":"麃","颜":"顏","梦":"夢","伟":"偉","恺":"愷","绣":"綉","宽":"寬","冯":"馮","贯":"貫","稳":"穩","韩":"韓","云":"雲","买":"買","凤":"鳳","飞":"飛","远":"遠","胜":"勝","萧":"蕭","圆":"圓","宝":"寶","觉":"覺","麦":"麥","坚":"堅","约":"約","贡":"貢","礼":"禮","术":"術","温":"溫","开":"開","灿":"燦","单":"單","罗":"羅","卫":"衛","农":"農","义":"義","传":"傳","烨":"燁","咏":"詠","聂":"聶","树":"樹","郑":"鄭","谊":"誼","谭":"譚","胆":"膽","语":"語","悦":"悅","马":"馬","纪":"紀","鹏":"鵬","张":"張","彦":"彥","杨":"楊","赖":"賴","运":"運","鲁":"魯","标":"標","积":"積","升":"昇","涛":"濤","经":"經","宁":"寧","汉":"漢","项":"項","诺":"諾","钧":"鈞","硕":"碩","启":"啟","韵":"韻","诗":"詩","钰":"鈺","赛":"賽","铵":"銨","红":"紅","广":"廣","观":"觀","瑶":"瑤","双":"雙","镕":"鎔","铀":"鈾","娴":"嫻","进":"進","声":"聲","阎":"閻","灏":"灝","孙":"孫","纹":"紋","致":"緻","欧":"歐","蔺":"藺","锦":"錦","凯":"凱","辅":"輔","诚":"誠","镇":"鎮","锋":"鋒","杰":"傑","禄":"祿","丽":"麗","扬":"揚","谋":"謀","钻":"鑽","卢":"盧","鸾":"鸞","邓":"鄧","刘":"劉","缘":"緣","达":"達","晓":"曉","赐":"賜","关":"關","尧":"堯","兰":"蘭","亿":"億","蕴":"蘊","资":"資","炜":"煒","连":"連","晋":"晉","种":"種","静":"靜","欢":"歡","焕":"煥","叶":"葉","梁":"樑","苔":"薹","贾":"賈","丰":"豐","樱":"櫻","腾":"騰","铃":"鈴","娇":"嬌","贤":"賢","汤":"湯","莹":"瑩","会":"會","锈":"銹","侨":"僑","显":"顯","长":"長","贺":"賀","乔":"喬","阳":"陽","国":"國","贞":"貞","诰":"誥","优":"優","书":"書","鸿":"鴻","邝":"鄺","谢":"謝","铭":"銘","东":"東","齐":"齊","联":"聯","业":"業","骐":"騏","颖":"穎","钏":"釧","吕":"呂","吴":"吳","玺":"璽","陈":"陳","兴":"興","继":"繼","桥":"橋","纮":"紘","鲍":"鮑","嫒":"嬡","权":"權","满":"滿","财":"財","润":"潤","乐":"樂","轩":"軒","锐":"銳","伦":"倫","爱":"愛","驰":"馳","许":"許","俪":"儷","军":"軍","艳":"艷","辂":"輅","玮":"瑋","来":"來","庄":"莊","统":"統","刚":"剛","辉":"輝","钦":"欽","诤":"諍","聪":"聰","钟":"鍾","儿":"兒","骏":"駿","闰":"閏","维":"維","顺":"順","韦":"韋","贝":"貝","寿":"壽","万":"萬","赵":"趙","贵":"貴","发":"發","应":"應","莲":"蓮","志":"誌","桦":"樺","绍":"紹","学":"學","龚":"龔","银":"銀","庆":"慶","婵":"嬋","圣":"聖","恒":"恆","陆":"陸","历":"歷","华":"華","琼":"瓊","铧":"鏵","泽":"澤","闺":"閨","苏":"蘇","绮":"綺","龙":"龍","从":"從","勋":"勳","鹰":"鷹","绒":"絨","仪":"儀","晖":"暉"};
