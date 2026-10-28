# 期中考座位查詢 — Midterm exam seat lookup (僑先部, 115學年度 第1學期)

A web page where a student at NTNU's overseas preparatory program (僑先部) types their **學號 + 姓名** and gets their **試場 (exam room)** and **座位 (seat)**. It also shows a campus map with the room and floor highlighted, a seat grid, and the exam timetable. The UI is Chinese/English.

Built by Wei Phyoe Aung (班長) with Claude in a claude.ai chat, Oct 21–22, 2026. This file hands the project over to Claude Code.

## Status (as of 2026-10-28)

- **Live:** a Google Apps Script web app, bound to Wei's private Google Sheet **「期中考座位查詢」**. Students open the `/exec` link (shared through a short link).
- **Exams:** 10/27 (Tue), 10/28 (Wed), 10/30 (Fri).
- **Usage on 10/22 08:49, before exams:** 252 searches, 230 seats found, **214 unique students (17.5% of 1,223)**, 91.3% success rate.
- **The live Google project is the source of truth.** The code in `apps-script/` matches what was last handed over. Wei may have edited the live Sheet or script since, so pull the live code (see *Workflow*) before changing anything.

## Folder map

| Path | What it is |
|---|---|
| `apps-script/Code.gs` | Server: `doGet`, `lookup` (called by the page), matching logic `decide_`, usage log, `setup()`, `onOpen` menu |
| `apps-script/index.html` | The whole page (HTML + CSS + JS in one file, served by `HtmlService`) |
| `apps-script/Data.gs` | `STUDENT_DATA`: seed rows written into the Sheet **only by `setup()` the first time**. After that, the Sheet is the data. **Has real names + IDs.** |
| `apps-script/appsscript.json` | Manifest written here for reference: Asia/Taipei, V8, web app *execute as deployer*, *anyone, anonymous* |
| `data/學生資料庫_學號全名座位.csv/.xlsx` | Merged master database: 1,391 students, 學號 + full name + class + room + seat + status. **Has real names + IDs.** |
| `legacy/static-page-embedded-data.html` | Older standalone version (pre-Apps Script) with all data embedded in the page. Do not publish. Reference only. |
| `tests/` | Node harness that runs `Code.gs` against a fake Sheet (`fakegas.js`), plus a Playwright browser test |
| `source/` | Original documents: class roster PDF (0924), 試場分配圖 (campus room map), 考試科目時間表 (timetable) |

The 35 seat-chart photos (第1–35試場) are not included. They're on Wei's phone: originals IMG_2408–2442, retakes IMG_2459–2498. Their transcription is already in `data/`.

## Architecture

```
student phone ──> /exec (Apps Script web app, runs as Wei)
                    doGet() → index.html
                    page calls google.script.run.lookup(id, name, {lang, mobile})
                         │
                         ├─ getRow_(id): TextFinder on 學號 column of 「學生資料」 (one row read)
                         ├─ decide_(row, name): pure logic, returns ONLY this student's result
                         └─ logLookup_(): appendRow to 「紀錄」 (anonymous)
                 「統計」 tab = formulas over 「紀錄」 (proof of real usage)
```

The page holds **no student data**. No other student's name or ID ever reaches the browser.

### Sheet tabs

**學生資料** — one row per student. The script finds columns **by header name**, so columns can be reordered but headers can't be renamed. Tab names can't be renamed either.

| Column | Meaning |
|---|---|
| 學號 | 9 digits (stored as text) |
| 姓名 | Full name from the seat chart. `A／B` = unconfirmed pair. A masked name like `胡O秀` = full name unknown. |
| 班級, 班級座號 | From the roster |
| 試場, 座位 | e.g. `4`, `0501` (seat stored as text; the script pads to 4 digits anyway). `／`-separated for pairs. Empty if not on any chart. |
| 狀態 | Drives the page's behavior (table below) |
| 名單姓名 | Masked roster name, e.g. `黃O兒`. Identity check uses this. |
| 其他寫法 | Extra accepted spellings (`、`-separated), e.g. 杜佳曉, 張參克, 沈蕓瑾 |
| 備註 | Notes for Wei, never shown on the page |

| 狀態 | Page shows |
|---|---|
| 已確認 / 已確認（…） | Seat |
| 推測（部分名字可見）/ 推測（刪去法） | Seat + "※ 此座位為推測" |
| 姓名待確認 | Picks the seat by the typed full name; if no exact match, lists both options |
| 座位表找不到 | "座位表上查無此人" |
| 特輔班 | "<班級>不在本座位表內" |

Conditional formatting highlights rows that aren't 已確認 or 特輔班 in yellow.

**紀錄** — appended per search: `時間, 結果, 班級, 試場, 匿名代碼, 語言, 裝置`.
- **匿名代碼** = first 6 bytes (hex) of SHA-256(`SALT|學號`), with `SALT` in Script Properties, created by `setup()`. It's pseudonymous: whoever has the Sheet and the salt could match it back to a student. Never log names or IDs.
- **結果** values: 找到座位, 學號姓名不符, 查無學號, 學號格式錯誤, 姓名太短, 特輔班, 座位表找不到, 需到公告確認.

**統計** — formulas only, rebuilt by `setup()`, which is also on the menu 座位查詢 → 重新建立統計分頁.
- Cells: B3 total searches, B4 seats found, **B5 unique students**, B6 students on the plan (1,223), **B7 usage %**, B8 success %, B9/B10 first/last search.
- From row 13: QUERY tables for per-day counts, per-class use, device, and result breakdown.
- `A14:A` has a custom date format `yyyy/mm/dd (ddd)`, because QUERY `toDate()` output otherwise shows as serial numbers like 46316.

`setup()` never overwrites an existing 學生資料 tab and never touches 紀錄.

### Matching rules (`decide_` in Code.gs)

1. Normalize input: strip spaces/dots; map simplified/variant characters to Traditional with the `VARIANTS` table (240 chars, e.g. 黄→黃); full-width digits → ASCII.
2. **Mask check:** take the first and last character of the typed name, with every middle character as `O` (黃燕兒 → 黃O兒, 寧日瓊香 → 寧OO香). It must equal the mask of 名單姓名, 姓名 or 其他寫法. Otherwise → `mismatch`.
3. Then by 狀態 (table above). An exact full-name match gives `kind: 0`. A mask match with a different middle character still shows the seat, with `kind: 3` ("※ 姓名與座位表有一字不同"). This guards against characters misread from the photos. 推測 gives `kind: 1`.

**Server → page contract:** `{type:'seat', name, cls, room:Number, seat:'0105', kind}` or `{type:'err', key, cls?, opts?}`.
- `key` is one of `badId | noId | shortName | mismatch | notOnPlan | notFound | maybe | server`.
- `opts` = `[[room, seat], …]`, used for `maybe`.

### Page (`index.html`)

- **Look:** black and white, minimalist, rectangular seats, Noto Sans TC. Follows dark mode.
- **Order:** 注意事項 notice pop-up first (同意 checkbox + 送出; `main` is `inert` until agreed) → search form → timetable under the form → result.
- **Result:** room + location line (building, floor, whose classroom) → campus map with the room and floor label highlighted → seat code → seat grid.
- **Seat codes `CCRR`:** grid drawn like the posted chart. Board at the bottom, front door bottom-left, column `01` at the right edge of the drawing, row `01` nearest the board.
  - Rooms 1–31: 6×6. Rooms 32–34: 5 columns × 6 rows. Room 35: 5×5.
  - Empty seats: room 1 `0206`; 33 `0206,0106`; 34 `0206,0106,0205,0105`; 35 `0205,0105,0104`.
- **Campus map (`CAMPUS`):** 樂群樓 on the left (rooms 19–35, B-rooms), 敬業樓 on the right (rooms 1–18, A-rooms). Three blocks per building, top to bottom. Within each block, rows are floors **3F / 2F / 1F**, so rooms 19–21 are 1F and 22–24 are 2F.
  - Room 18 = 遠距教室. Every other room is a class homeroom (`WHERE` table).
- **Timetable:** 08:25 warning bell. Period 1 08:30–09:40: 國文 / 英文 / 數學 (no entry after 08:45, earliest exit 09:10). 10:05 bell. Period 2 10:10–11:20: 地理+物理 / 歷史+化學 / 公憲+生物 (no entry after 10:25, earliest exit 10:50). 下午停課. The poster doesn't say which 組 takes which period-2 subject, so both are shown.
- **EN/中文 toggle** in the header and in the pop-up; the choice is kept in `localStorage` (wrapped in try/catch).
- **Footer:** 僅供參考，正確座位請以行政大樓公告的座位表為準。

## Data provenance and open data issues

The seat charts (35 photos posted at 行政大樓) were transcribed by hand. They were then matched to the roster PDF by class + masked name, and that matching corrected about 30 misread characters. The original transcription script is not preserved; `data/` is the result.

Totals: 1,391 students on the roster = 1,223 in 一/二/三組 (on the seat plan) + 168 in 特輔一–五班 (not on the plan).

Still unresolved. Check on the board or ask the students:
- **Estimated seats (room 29, cells blurred):**
  - 陶O雄 `915101090` 二組一班 → 0402
  - 徐O慧 `915100650` 一組四班 → 0301 (by elimination)
- **On the roster but on no chart:** 胡O秀 `915100675` 一組八班, 楊O華 `915101567` 三組二班, 羅O弘 `915101457` 三組四班.
- **On a chart but not on the roster:** 林韓森, room 27 seat 0101 (no 學號).
- **Same-mask pairs in 一組五班:** the roster can't tell which ID is which name. The page resolves them by the full name typed.
  - 黃禮盛/黃金盛: `914100005`, `914100602` → room 2, seats 0104 / 0503
  - 王莉莉/王佳莉: `915100526`, `915101387` → room 3 0506 / room 20 0501
  - To confirm a pair: put a single name/room/seat in the row and set 狀態 = 已確認.
- **Uncertain characters:** 張麥克 (maybe 張參克), 沈薹瑾 (2nd character). 杜佳璇 is on the chart, while the roster says 杜O曉; both are accepted.

## Workflow in Claude Code

Recommended: use **clasp** (Google's Apps Script CLI) so code is edited locally and pushed.
1. Turn on the Apps Script API at https://script.google.com/home/usersettings.
2. Run `npm i -g @google/clasp` and then `clasp login`.
3. Find the Script ID under Apps Script → Project Settings → Script ID.
4. Run `clasp clone <SCRIPT_ID> --rootDir apps-script`. This pulls the **live** code over these files, which is intended.
5. Edit, then `clasp push`.
6. Redeploy **the existing deployment** so the `/exec` URL (and the short link) stays the same: the clasp deploy command with the existing deployment ID (check `clasp --help` for current syntax), or in the browser, Deploy → Manage deployments → ✏️ → New version.
   - **Never create a new deployment for updates.** That gives a new URL and breaks the shared link.
   - Changes to the Sheet (data, stats) need no redeploy. Changes to `index.html` or `Code.gs` do.

Deployment settings must stay at **Execute as: Me**, **Who has access: Anyone** (not "Anyone with a Google account"), or students get asked to log in.

**Tests** (needs Node; the browser test also needs Python Playwright):
- `node tests/run_tests.js` runs `setup()` plus all 1,391 students against `data/` and prints special cases and the stats formulas. Expected: `bulk check: 1387 ok, 0 bad`. The 4 pair rows are checked separately.
- `python3 tests/browser_test.py` drives `index.html` with a fake `google.script.run` wired to `Code.gs`.

## Privacy rules (keep these)

- `Data.gs`, `data/`, `legacy/` and the roster PDF contain the real names + student IDs of 1,391 students. `.gitignore` already excludes them. **Never push them to a public repo**, including a portfolio repo. Use fake sample data for anything public.
- Keep the Google Sheet unshared. The pop-up tells students usage is counted anonymously and names/IDs aren't recorded, so keep it that way.
- Lookups only ever return the asker's own result.

## Loose ends outside this folder

- **Old Claude artifact** https://claude.ai/artifact/4FDb4x3D9921g6RPkxh3b1 embeds every 學號 with class + seat (names hashed). Unpublish or delete it, and share only the Apps Script link.
- **Empty Google Sheet 「期中考座位查詢（後台）」** created by Claude and unused; Wei set things up in his own Sheet. Safe to delete.
- **Netlify project `midterm-seat-lookup-115`** was created but nothing was ever deployed. Abandoned.

## Ideas / next steps

- After the exams: screenshot 統計 (per-day spike on 10/27–10/30) for the professor/portfolio, plus a short note from 導師/staff if possible.
- If the 組 → period-2 subject mapping becomes known: show only the student's own subjects after a search.
- Reuse for finals: replace the 學生資料 rows (new seat data) and clear 紀錄 rows; the code stays the same.
- A portfolio write-up of the hard parts: transcribing 35 charts, mask-based roster matching, keeping IDs/names off the client, anonymous usage stats.
- Possible hardening: simple rate limiting with `CacheService` per anon code; caching the header row.
