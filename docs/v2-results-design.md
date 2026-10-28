# v2 — 成績查詢 (exam results lookup): design

Status: **design only, nothing built yet.** v1 (座位查詢) stays live and untouched until the midterms end on **10/30 (Fri)**.

## 1. Goal

After the exams, students open the **same link** (same `/exec` URL, same short link, already used by 400+ students), type their details, and see **only their own** marks for the exam. The look stays the same as v1: black and white, Chinese/English, works on a phone.

Same project, same Sheet, same deployment. v2 adds a second mode and does not replace v1. For the finals (seats again → results again), Wei switches the mode in the Sheet with no code change.

## 2. The big difference from v1: marks are private

Seats were already posted publicly on the board, so v1 only needs 學號 + 姓名, and even the name check is loose (only the first and last character must match). **That is not safe for marks.** The roster PDF with every 學號 and masked name was posted publicly, so anyone could look up anyone else's marks.

v2 needs **a third thing that only the student knows**. Options:

| Option | How students get it | Security | Work for Wei |
|---|---|---|---|
| **A. 查詢碼** (recommended) | A random 6-character code per student, printed on slips by a menu item and handed out by 導師 or 班長 | Good | Print and hand out once. It works for every exam this year. |
| B. 生日 (YYYYMMDD) | Already known by the student | Medium: friends know it, and there are only ~1,000 likely values | Needs birthdays from the school |
| C. Sign in with a school Google account | Automatic | Good | Only works if every student has one. Many 僑生 don't. |

Whatever we choose, also add:
- **Rate limit:** 5 wrong tries per 學號 → locked for 15 minutes (`CacheService`). This stops guessing.
- **One error message** for a wrong name or a wrong code: "學號、姓名或查詢碼不正確", so the page never confirms which part was right.
- **Full-name check:** the exact name, after the same 簡/繁 normalization as v1. The v1 mask check (first and last character) is not enough here.

> **Before building anything:** check with 導師 / 教務組 that a student-run site is allowed to show marks, and find out where the marks come from (an Excel per class? per subject?). Marks are personal data under 個資法. Without the school's OK and the official file, v2 has nothing to show.

## 3. Sheet design (the same Sheet as v1)

Like v1, the script finds columns **by header name**.

**學生資料** (existing): add one column, **查詢碼** (option A). Everything else stays.

**成績-<exam>**, e.g. `成績-115-1期中`: one tab per exam.

| 學號 | 國文 | 英文 | 數學 | 地理 | 歷史 | 公憲 | 物理 | 化學 | 生物 | 備註 |
|---|---|---|---|---|---|---|---|---|---|---|
| 900000001 | 85 | 58 | 91 | 77 | 80 | 69 | | | | |

- **Empty cell = subject not taken.** So the page shows each student only their own subjects. This also solves v1's open question about which 組 takes which period-2 subject: no mapping is needed.
- Text such as `缺考` or `免考` is shown as-is and left out of averages.
- Any header that isn't 學號 / 姓名 / 班級 / 備註 counts as a subject. Adding a subject is just adding a column.

**設定** (new): a small key/value tab, so Wei controls the site from the Sheet without redeploying.

| 項目 | 值 | Meaning |
|---|---|---|
| 模式 | `座位` / `成績` | Which page `/exec` shows |
| 成績分頁 | `成績-115-1期中` | Which tab results come from |
| 考試名稱 | `115-1 期中考` | Title on the page |
| 開放查詢 | `是` / `否` | Kill switch: `否` shows "成績尚未公布" |
| 顯示班平均 | `是` / `否` | Show the class average per subject |
| 及格分數 | `60` | Marks below this are flagged |

**紀錄 / 統計**: same as v1. New 結果 values: 找到成績, 驗證失敗, 已鎖定, 尚未開放. **Marks are never logged.**

## 4. Server (Code.gs)

```
doGet()  → reads 設定!模式 → serves index.html (座位) or results.html (成績)

lookupResults(id, name, code, meta)
  ├─ 開放查詢 = 否                     → {type:'err', key:'closed'}
  ├─ locked_(id)? (CacheService)       → {type:'err', key:'locked'}
  ├─ getRow_(id) from 學生資料          (same as v1)
  ├─ checkIdentity_(row, name, code)   exact full name + 查詢碼
  │     fail → countFail_(id)          → {type:'err', key:'denied'}
  ├─ getRow_(id) from 成績 tab          → no row: {type:'err', key:'noMarks'}
  ├─ decideResults_(row, marksRow, cfg) pure logic, easy to test like decide_
  └─ logLookup_()                       anonymous, same as v1
```

The response contains **only** the student's own marks plus class averages (computed on the server, cached for 10 minutes):

```js
{ type:'marks', name:'王小明', cls:'一組一班', exam:'115-1 期中考',
  subjects:[ {s:'國文', score:'85', avg:72.4}, {s:'英文', score:'58', avg:70.1, low:true} ],
  total:412, mean:68.7 }
```

v1's `lookup()` and `decide_()` stay as they are, so the seat mode keeps working for the finals.

## 5. Page (results.html)

A copy of index.html's style. The seat map and timetable are left out.

```
┌──────────────────────────────┐
│ 期中考成績查詢           EN  │
│ 學號   [_______________]     │
│ 姓名   [_______________]     │
│ 查詢碼 [_______________]     │
│ [          查詢          ]   │
├──────────────────────────────┤
│ 王小明 · 一組一班            │
│ 115-1 期中考                 │
│ 科目        分數    班平均   │
│ 國文          85      72.4   │
│ 英文          58 ▲    70.1   │  ▲ = below 及格分數
│ 數學          91      66.0   │
│ …                            │
│ 總分 412 · 平均 68.7         │
│ [ 隱藏成績 ]                 │  for shared phones
└──────────────────────────────┘
僅供參考，正式成績以學校公告為準。
```

- Same 注意事項 pop-up first, updated text: what's shown, that 查詢碼 is personal, and the anonymous usage count.
- Nothing is saved in `localStorage` except the language. The form clears after a search, and the result hides after 5 minutes.

## 6. How to test v2 privately (without touching the live site)

### Why it's possible
- The live `/exec` URL runs a **fixed version** of the code. Saving or pushing new code changes nothing for students until someone edits the deployment and picks a new version.
- **Test deployments** (Deploy → Test deployments) give a `/dev` URL that always runs the **latest saved code**. Only people with **edit access** to the script can open it, which is just you.

The live project is still risky to test in, because it shares the live Sheet. v2 test searches would add rows to 紀錄 and spoil the real usage stats, a bug could write to 學生資料, and the `onOpen` menu always runs the newest code. So **test in a copy.**

### Stage 0: on your computer (no Google at all)
1. Make fake data: about 30 made-up students (`王小明`, 學號 `900000001`…) with fake marks and codes, kept in `tests/fixtures/`. **Never use real names.**
2. Extend `tests/fakegas.js` with `CacheService`, then add `tests/run_results_tests.js`: right code, wrong code, wrong name, lockout after 5 tries, empty subject, `缺考`, kill switch.
3. Extend the Playwright test for `results.html` on a phone-sized screen.

### Stage 1: a private copy in Google
1. Open the live Sheet → **File → Make a copy** → name it 「成績查詢（測試）」. The bound script is copied with it, as a **separate project** with its own Script ID. Deployments and triggers are **not** copied, so nothing links back to the live site.
2. In the copy: replace the 學生資料 rows with the fake students, clear 紀錄, and add a fake `成績-測試` tab and a 設定 tab.
3. Put the v2 code into the copy (Extensions → Apps Script, or `clasp` with the **copy's** Script ID in a separate folder).
4. **Deploy → Test deployments → Web app** → open the `/dev` URL on your phone while signed in to your Google account. Only you can open it.
5. To see it the way a student sees it (no Google login): in the **copy**, make a new deployment with access *Anyone*, test it in incognito or on a friend's phone, then **archive** that deployment. This is the copy's own URL and has nothing to do with the live short link.

### Stage 2: release on the live link (after 10/30 and after the school's OK)
1. **Write down the current live version number** (Deploy → Manage deployments). That's your rollback.
2. In the **live** Sheet: add the 設定 tab with 模式 = `座位` and 開放查詢 = `否`, the 查詢碼 column, and the real `成績-…` tab. v1 code ignores all of these, so students see no change.
3. Push the v2 code to the live project. Students are still on the old version.
4. Manage deployments → ✏️ on the **existing** deployment → Version: **New version** → Deploy. Same URL. Students still see seats, because 模式 = `座位`.
5. When results are ready: set 模式 = `成績` and 開放查詢 = `是` **in the Sheet**. No redeploy is needed, and switching back is just as quick.
6. If something breaks: 開放查詢 = `否` (instant), or Manage deployments → ✏️ → pick the old version number.

### In git
`main` = what's live. Build v2 on a `v2-results` branch and merge it at stage 2.

## 7. Open questions for Wei

1. Has 導師 / 教務組 agreed? Where will the marks file come from, and in what format?
2. Which identity check: **查詢碼 slips** (recommended), 生日, or school Google account?
3. Show class averages? (Rank is left out on purpose. It's sensitive and causes arguments.)
4. One exam at a time, or let students pick among past exams?
