# 考試座位查詢 · Exam Seat Lookup

A small web app for the overseas Chinese preparatory program (僑生先修部) at National Taiwan Normal University. A student types their **學號 (student ID)** and **姓名 (name)** and sees their **試場 (exam room)** and **座位 (seat)**. The page also shows:

- a campus map with the room and floor highlighted,
- a seat grid drawn like the chart posted at the Administration Building,
- the exam timetable.

The page works in Chinese and English, follows dark mode, and is built for phones.

It ran for the 115學年度秋季班 midterm (October 2026) and final (December 2026) exams.

## How it works

```
student's phone ──> Apps Script web app (/exec), runs as the Sheet owner
                      doGet()   → index.html + public exam info from the Sheet
                      lookup()  → finds one row by 學號, checks the name,
                                  returns only that student's room and seat
                      log       → one anonymous row per search in 「紀錄」
```

- **Everything comes from one Google Sheet.** For a new exam you change the Sheet, not the code.
- **The page never receives other students' data.** It gets only the public exam info (title, timetable, room layouts) and the result of its own search.
- **Name check:** the typed name must match the masked roster name. It's masked as first character + `O`s + last character, e.g. 黃燕兒 → 黃O兒. Simplified and variant characters are converted to Traditional first, e.g. 黄 → 黃.
- **Anonymous usage stats:** each search is logged with a salted hash instead of the ID or name.

## Sheet tabs

| Tab | What it holds |
|---|---|
| 學生資料 | One row per student: 學號, 姓名, 班級, 試場, 座位, 狀態, 名單姓名, 其他寫法, 備註. Store every cell as text, so seats like `0101` keep their leading zero. |
| 設定 | 考試名稱, 副標題, 公告地點 (each with an English version), 開放查詢 (是/否), 查詢開始, 查詢結束 |
| 考程 / 考程(英文) | The timetable, laid out the way the page draws it. Row 1 holds the dates. |
| 試場 | 試場, 教室, 教室(英文), 欄數 (columns), 列數 (rows), 空位 (empty seats, e.g. `0206,0106`) |
| 紀錄 | Filled automatically: time, result, class, room, anonymous code, language, device |
| 統計 | Formulas over 紀錄: total searches, unique students, usage %, per-day counts |

The script finds columns by their header text, so you can reorder columns but must not rename headers or tabs.

**Seat codes** are `CCRR`: two digits for the column, then two for the row. Column `01` is on the right as you face the chart, and row `01` is nearest the blackboard.

**Opening and closing the lookup** needs no redeploy:

- Set 開放查詢 to 否 to close it.
- Use 查詢開始 / 查詢結束 to open and close it automatically, e.g. `2026/12/19 18:00` (Taiwan time).

## Setup

1. Make a Google Sheet and open **Extensions → Apps Script**.
2. Add the three files from `apps-script/`: `Code.gs`, `index.html` (as an HTML file named `index`) and `appsscript.json`.
3. Run `setup` once. It creates any missing tabs (empty 學生資料 with headers, 設定, 試場, 考程, 紀錄, 統計).
4. Fill in 學生資料, 設定, 考程 and 試場.
5. Go to **Deploy → New deployment → Web app**, with **Execute as: Me** and **Who has access: Anyone**.

**Updating the code later:** go to **Deploy → Manage deployments → ✏️ Edit → Version: New version**. Don't make a new deployment, because that changes the `/exec` URL and breaks any link you've already shared.

## Tests

```
node tests/v2_test.js <students.json> <tabs.json> [page.html]
```

This runs `Code.gs` against a fake Sheet (`tests/fakegas.js`). It checks:

- every student gets exactly their own seat,
- a wrong name, an unknown ID or a malformed ID is rejected,
- the open/close rules work,
- no student ID reaches the page.

Keep the input JSON files outside the repo, because they contain real student data.

## Privacy

- Real names and student IDs live only in the private Google Sheet.
- `.gitignore` keeps local data files (`apps-script/Data.gs`, `data/`) out of git.
- Searches are logged without names or IDs.
- Results are only ever the searching student's own.

## Folder map

| Path | What it is |
|---|---|
| `apps-script/Code.gs` | Server: `doGet`, `lookup`, name matching, Sheet settings, usage log, `setup` |
| `apps-script/index.html` | The whole page: HTML, CSS and JS in one file |
| `apps-script/appsscript.json` | Manifest: Asia/Taipei timezone, V8 runtime, web app settings |
| `tests/` | Fake Apps Script and the test scripts |
| `docs/` | Design notes |
| `source/` | The posted room map and timetable images |

---

Built by Wei Phyoe Aung (安偉朋), class leader, with Claude.
