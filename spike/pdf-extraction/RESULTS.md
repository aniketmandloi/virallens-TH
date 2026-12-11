# Spike #7: extracting long, table-heavy PDFs with page numbers

Throwaway prototype. Never merged. It answers one question: can a TypeScript backend turn long,
table-heavy PDFs into page-numbered text, with table rows still readable as rows, fast enough to
ingest on Vercel Hobby Functions (300 s max duration, 2 GB, 1 vCPU)?

**Answer: yes, with room to spare.** Use `pdfjs-dist` (legacy build). Read the page text in
content-stream order. Mark a cell boundary with ` | ` wherever two items on one line are more
than 1 em apart, and turn rotated text upright before grouping it (`pdfjs-stream` below). A
418-page dense statistics report took 5.4 s on one M1 performance core and 22 s on one M1
efficiency core, both single-threaded. Either way it uses a small fraction of 300 s. Every
approach got the page numbers right. A page counts as scanned when it has fewer than 20
characters of text and draws an image. That rule flagged all 75 pages of an image-only PDF and
none of the 570 born-digital pages.

Labels: **measured** means it was run here and the output was seen. **Inferred** means it comes
from reading code or docs. **Guess** means an assumption that was not checked.

## Test PDFs

They are not committed (`*.pdf` is in `.gitignore`). They were downloaded to a scratch
directory and passed to the scripts as paths.

| File | Source URL | Pages | Size | Kind |
|---|---|---|---|---|
| brk-2023ar.pdf | https://www.berkshirehathaway.com/2023ar/2023ar.pdf | 152 | 3,003,110 B (2.9 MB) | Berkshire Hathaway 2023 annual report. Contains the full Form 10-K, with financial statements and MD&A tables. |
| irs-p1304-2022.pdf | https://www.irs.gov/pub/irs-prior/p1304--2022.pdf | 418 | 13,417,954 B (12.8 MB) | IRS SOI Publication 1304, *Individual Income Tax Returns Complete Report*, Tax Year 2020. It has dense 12-column tables, landscape tables printed rotated on portrait pages, two-column prose, charts, and form facsimiles. |
| dec-statpac-scan.pdf | https://archive.org/download/bitsavers_decpdp15DE9_2628772/DEC-15-UFZA-D_STATPAC_Jun69.pdf | 75 | 2,628,772 B (2.5 MB) | A 1969 DEC PDP-15 STATPAC manual, scanned by bitsavers. This is the original "Image Container PDF", which has no text layer. |

Page counts come from `qpdf --show-npages` (measured).

## Approaches

| Id | Library and version | What it does |
|---|---|---|
| `pdfjs-lines` (A, geometric) | pdfjs-dist 6.5.438, `pdfjs-dist/legacy/build/pdf.mjs` | Loops over pages calling `getTextContent()`. Groups items by orientation, rotates each group upright, then groups items by y (tolerance max(2 pt, 0.5 em)) and sorts each line by x. A gap over 1 em becomes ` | `. |
| `pdfjs-stream` (A, stream order) | pdfjs-dist 6.5.438, legacy build | Takes the same items and rotation, but keeps content-stream order. A new line starts when y moves or x jumps back. A gap over 1 em becomes ` | `. |
| `unpdf-text` (B) | unpdf 3.0.0 (bundles its own PDF.js 6.5.438 serverless build) | `extractText(..., { mergePages: false })` |
| `unpdf-items-lines` (B2) | unpdf 3.0.0 | `extractTextItems()` passed to the same geometric rebuild as A. Its items carry x/y but no baseline direction. |
| `unpdf-inspect` (B3) | unpdf 3.0.0 | `inspectPages()`, using the README's scanned-page rule (`textLength - invisibleTextLength < 20 && imageCoverage > 0.8`) |
| `pdfparse-text` (C) | pdf-parse 2.4.5 (bundles pdfjs-dist 5.4.296) | `getText({ cellSeparator: " | " })`, one entry per page from `result.pages` |
| `pdfparse-table` (C2) | pdf-parse 2.4.5 | `getTable({ partial: [n] })`, one call per page |

Code: `src/lines.ts` (both line rebuilds), `src/approaches.ts`, `src/run.ts` (timing and sampled
RSS), `bench.sh` (runs each case in a fresh process under `/usr/bin/time -l`),
`src/summarize.ts`, and `src/check-pages.ts`.

Run it with `npm install`, then `REPEAT=3 bash bench.sh <pdf>...`, then
`node src/summarize.ts out/results.jsonl`.

## Measurements (measured)

Machine: Apple M1 (8 cores, 8 GB), Node v24.16.0, macOS. The system load average was about 4
during the runs, so expect around ±20% noise between runs. Each cell is the median of 3 runs, and
each run is a fresh `node` process.

- **wall s:** time inside the approach. It includes the dynamic `import()` of the library and
  excludes Node startup, which is about 50 ms.
- **process CPU s:** user + sys time from `/usr/bin/time` for the whole process, which also
  counts V8's helper threads.
- **max RSS:** `maximum resident set size` from `/usr/bin/time -l`.
- **near-empty pages:** pages whose text has fewer than 20 characters once whitespace is removed.

| PDF | approach | runs | pages | wall s (median) | process CPU s | pages/s (wall) | max RSS MB | near-empty pages | notes |
|---|---|---|---|---|---|---|---|---|---|
| brk-2023ar.pdf | pdfjs-lines | 3 | 152/152 | 1.21 | 1.45 | 126 | 170 | 2 | image-only pages: 0 |
| brk-2023ar.pdf | pdfjs-stream | 3 | 152/152 | 1.01 | 1.39 | 150 | 170 | 2 | image-only pages: 0 |
| brk-2023ar.pdf | unpdf-text | 3 | 152/152 | 0.90 | 1.22 | 169 | 151 | 2 |  |
| brk-2023ar.pdf | unpdf-items-lines | 3 | 152/152 | 0.86 | 1.25 | 176 | 148 | 2 |  |
| brk-2023ar.pdf | unpdf-inspect | 3 | 152/152 | 1.95 | 2.89 | 78 | 239 | 0 | inspectPages scanned: 0 |
| brk-2023ar.pdf | pdfparse-text | 3 | 152/152 | 1.00 | 1.32 | 152 | 180 | 2 |  |
| brk-2023ar.pdf | pdfparse-table | 3 | 152/152 | 1.95 | 2.79 | 78 | 310 | 152 | tables: 0 |
| irs-p1304-2022.pdf | pdfjs-lines | 3 | 418/418 | 4.49 | 5.61 | 93 | 455 | 2 | image-only pages: 0 |
| irs-p1304-2022.pdf | pdfjs-stream | 3 | 418/418 | 4.51 | 5.43 | 93 | 426 | 2 | image-only pages: 0 |
| irs-p1304-2022.pdf | unpdf-text | 3 | 418/418 | 4.04 | 5.05 | 103 | 419 | 2 |  |
| irs-p1304-2022.pdf | unpdf-items-lines | 3 | 418/418 | 4.10 | 5.33 | 102 | 494 | 2 |  |
| irs-p1304-2022.pdf | unpdf-inspect | 3 | 418/418 | 6.78 | 9.47 | 62 | 755 | 0 | inspectPages scanned: 0 |
| irs-p1304-2022.pdf | pdfparse-text | 3 | 418/418 | 4.83 | 5.40 | 87 | 428 | 2 |  |
| irs-p1304-2022.pdf | pdfparse-table | 3 | 418/418 | 7.90 | 9.92 | 53 | 771 | 355 | tables: 199; getTable threw on 12 pages |
| dec-statpac-scan.pdf | pdfjs-lines | 3 | 75/75 | 0.27 | 0.32 | 281 | 123 | 75 | image-only pages: 75 |
| dec-statpac-scan.pdf | pdfjs-stream | 3 | 75/75 | 0.21 | 0.32 | 349 | 123 | 75 | image-only pages: 75 |
| dec-statpac-scan.pdf | unpdf-text | 3 | 75/75 | 0.06 | 0.13 | 1364 | 101 | 75 |  |
| dec-statpac-scan.pdf | unpdf-items-lines | 3 | 75/75 | 0.06 | 0.13 | 1364 | 101 | 75 |  |
| dec-statpac-scan.pdf | unpdf-inspect | 3 | 75/75 | 0.08 | 0.50 | 987 | 238 | 0 | inspectPages scanned: 75 |
| dec-statpac-scan.pdf | pdfparse-text | 3 | 75/75 | 0.18 | 0.25 | 408 | 139 | 75 |  |
| dec-statpac-scan.pdf | pdfparse-table | 3 | 75/75 | 1.59 | 1.78 | 47 | 188 | 75 | tables: 0 |

### Toward 1 vCPU (measured)

These runs use `pdfjs-stream` on the 418-page IRS report, run twice each:

| Setting | wall s | user + sys s |
|---|---|---|
| `node --single-threaded` (V8 helper threads off), P-core | 5.28, 5.42 | 5.24, 5.26 |
| `taskpolicy -c background node --single-threaded` (forced onto M1 efficiency cores) | 20.9, 22.8 | 18.4, 19.3 |

Page-range slices (`PAGE_FIRST`/`PAGE_LAST`, single-threaded, P-core) all return the right page
numbers:

| Slice | wall s | sampled RSS MB |
|---|---|---|
| 1–100 | 1.63 | 274 |
| 301–400 | 3.30 | 388 |
| 400–418 | 0.61 | 168 |

Opening the document costs about 0.2 s per slice.

### Will a 300-page PDF fit in 300 s on 1 vCPU?

- **Measured:** about 13 ms/page single-threaded on an M1 P-core and about 53 ms/page on an M1
  E-core for the IRS report. The forms section, pages 301–400, is the slowest at about 33 ms/page
  on a P-core.
- **Assumption (guess):** a Vercel 1-vCPU function runs single-threaded JS 2–4x slower than an M1
  P-core. That puts it in the range of the E-core measurement or better.
- **Estimate:** 300 pages ≈ 300 × 53 ms ≈ 16 s, about 5% of the 300 s budget. With a further
  safety factor of 3 for unknown hardware and heavier PDFs, it is still about 50 s.
- **Memory (measured):** max RSS was 426–455 MB for the whole 418-page document in one process,
  against a 2 GB limit.

One call to extract a whole 300-page PDF fits. Splitting is not needed for extraction itself.
The ingestion design should still keep extraction and embedding as separate steps:

1. Extract all pages in one invocation and persist `(document, page, text)` rows.
2. Embed the chunks in batches, in separate invocations or queue jobs, because embedding API
   latency rather than parsing is what will approach 300 s.

If a pathological PDF exceeds the budget, page ranges work: open the document, process
`PAGE_FIRST..PAGE_LAST`, persist, and enqueue the next range. This was measured to cost about
0.2 s per slice to reopen. A cap of about 100 pages per invocation would give a large margin.

## Page numbers (measured)

- Every approach returned exactly `numPages` entries in order, with entry *n* equal to PDF page
  *n*.
- I checked this independently with mutool (`mutool draw -F txt`, one file per page). For each
  page, the approach's tokens were compared (Jaccard) against mutool pages n−1, n and n+1 by
  `src/check-pages.ts`:
  - Berkshire: 150 of 150 non-empty pages best matched their own page in every approach.
  - IRS: 413 of 416 pages matched for A, B and C. The 3 "misses" (PDF pages 48–50) hold only the
    running header and a page number, so nearby pages tie. They are correct.
  - `unpdf-items-lines` also missed 6 rotated form pages because their text came out garbled
    (see below).
- **PDF page index differs from the printed folio:** Berkshire's PDF page 94 is printed "K-70"
  and has no `/PageLabels`. The IRS report has page labels: PDF page 91 is labelled "90", from
  `getPageLabels()`. Citations should store the 1-based PDF page index, which is what a viewer
  jumps to. They can also store the label when one exists.

## Scanned / no-text-layer detection (measured)

- **pdfjs:** if a page yields fewer than 20 non-whitespace characters, `getOperatorList()` is
  checked for `paintImageXObject`, `paintInlineImageXObject` or `paintImageMaskXObject`.
  - DEC scan: 75 of 75 pages flagged.
  - Born-digital PDFs: 0 flagged. The near-empty pages there (Berkshire pages 2 and 22, IRS
    pages 3 and 5) are blank pages with no images, so they are correctly *not* called scanned.
  - The operator list runs only on near-empty pages, so born-digital documents pay nothing.
- **unpdf `inspectPages`:** 75 of 75 scanned and 0 false positives. It does more:
  `invisibleTextLength` separates an OCR'd scan from a born-digital page. The cost is an
  operator list for every page: 1.5–2.2x the extraction time and up to 755 MB RSS on the IRS
  report.
- **All text approaches:** they return empty text for every scanned page, with no error. Without
  a check, a scanned PDF would be ingested silently as 75 empty pages.

## Excerpts of the same table region

### 1. Berkshire PDF page 94 (printed K-70), Consolidated Balance Sheets

`pdfjs-lines` and `pdfjs-stream` give identical rows here:

```
December 31,
2023 | 2022
ASSETS
Insurance and Other:
Cash and cash equivalents* | $ | 33,672 | $ | 32,260
Short-term investments in U.S. Treasury Bills | 129,619 | 92,774
Investments in fixed maturity securities | 23,758 | 25,128
Investments in equity securities | 353,842 | 308,793
```

`unpdf-text` and `pdfparse-text` give identical output to each other. Rows stay rows, but nothing
marks the cell boundaries:

```
December 31,
2023 2022
ASSETS
Insurance and Other:
Cash and cash equivalents* $ 33,672 $ 32,260
Short-term investments in U.S. Treasury Bills 129,619 92,774
Investments in fixed maturity securities 23,758 25,128
Investments in equity securities 353,842 308,793
```

`pdfparse-table`: no tables on any of the 152 pages. Its detector needs ruling lines, and these
tables have none.

### 2. Berkshire PDF page 66, MD&A, Insurance investment income (5 value columns)

`pdfjs-stream`, with `pdfjs-lines` giving the same:

```
2023 | 2022 | 2021 | 2023 vs 2022 | 2022 vs 2021
Dividend income | $ | 5,500 | $ | 6,039 | $ | 5,060 | (8.9)% | 19.3%
Interest and other investment income | 6,081 | 1,685 | 589 | * | 186.1
Pre-tax net investment income | 11,581 | 7,724 | 5,649 | 49.9 | 36.7
```

`unpdf-text` and `pdfparse-text`:

```
2023 2022 2021 2023 vs 2022 2022 vs 2021
Dividend income $ 5,500 $ 6,039 $ 5,060 (8.9)% 19.3%
Interest and other investment income 6,081 1,685 589 * 186.1
Pre-tax net investment income 11,581 7,724 5,649 49.9 36.7
```

### 3. IRS PDF page 51, Table 1.2 (12 columns, landscape table rotated 90° on a portrait page)

`pdfjs-stream`, with `pdfjs-lines` giving the same rows:

```
(1) | (2) | (3) | (4) | (5) | (6) | (7) | (8) | (9) | (10) | (11) | (12)
$1 under $5,000 | 10,356,653 | 24,087,842 | 86,775 | 2,288,374 | 10,267,875 | 118,516,405 | 274,376 | 345,363 | 191,766 | 30,532 | 191,766 | 30,532
$5,000 under $10,000 | 10,107,829 | 76,144,251 | 113,774 | 2,673,565 | 9,993,055 | 132,022,645 | 322,443 | 1,220,424 | 279,212 | 138,719 | 279,212 | 138,719
```

`unpdf-text` keeps the rows but not the cells:

```
$1 under $5,000 10,356,653 24,087,842 86,775 2,288,374 10,267,875 118,516,405 274,376 345,363 191,766 30,532 191,766 30,532
```

`unpdf-items-lines` (geometric rebuild without the baseline direction) produces unreadable
output. It treats rotated text as upright, so it runs columns together:

```
(12) | 1,934,1374,097,5676,817,09821,636,21328,710,13091,023,872 | 86,814,21651,676,91877,854,960 | ...
```

`pdfparse-text` puts one cell per line:

```
$1 under $5,000
 
10,356,653
 
24,087,842
```

The same thing happens on 160 IRS pages: 70,604 lines that hold only a number, against 480–933
for the pdfjs approaches.

`pdfparse-table`: no table found on any statistical-table page. It reported 199 "tables" on 64
pages, all of them form facsimiles, instruction boxes or chart frames. It also threw `TypeError:
Cannot read properties of undefined (reading 'from')` inside `Table.getRow` on 12 pages. A
whole-document `getTable()` call therefore fails outright; only per-page calls survive.

### Prose: two-column layout, IRS PDF page 23

`pdfjs-stream`, `unpdf-text` and `pdfparse-text` keep the columns apart:

```
Table 2.1 presents detailed statistics for individual returns with
itemized deductions, by type of deduction and size of AGI.
The largest itemized deduction for 2020 was charita-
```

`pdfjs-lines` (geometric) interleaves the two columns line by line, which would wreck prose
chunks:

```
Table 2.1 presents detailed statistics for individual returns with | ble contributions, followed by interest paid and taxes paid.
itemized deductions, by type of deduction and size of AGI. | Charitable contributions increased 7.7 percent from 2019 to
```

## Recommendation for v1

- **Library:** use `pdfjs-dist` directly, through the legacy build (`pdfjs-dist/legacy/build/pdf.mjs`).
- **Line rebuild:** the `pdfjs-stream` rebuild in `src/lines.ts`:
  - Group items by baseline orientation (multiples of 90°) and rotate each group upright.
  - Keep content-stream order.
  - Start a new line when y moves by more than max(2 pt, 0.5 em) or x jumps back.
  - Insert ` | ` where the gap between items on the same line exceeds 1 em.
- **Why `pdfjs-stream`:**
  - It was the only approach that gave delimited table rows (including rotated tables) *and*
    intact two-column prose on both test documents.
  - `pdfjs-lines` matches it on tables but scrambles multi-column prose and pie-chart pages.
  - `unpdf-text` is equally fast and keeps rows, but loses cell boundaries. Its items API lacks
    the baseline direction needed for rotated tables.
  - pdf-parse v2 breaks IRS tables into one cell per line, and `getTable()` is unusable here: it
    found no real tables, returned false positives, and crashed.
- **Scan detection:** fewer than 20 non-whitespace characters plus an image-painting operator.
  Mark those pages "no text layer" and surface that to the user rather than ingesting empty pages.
- **Citation page:** store the 1-based PDF page index, plus the page label when `getPageLabels()`
  has one.
- **Node version:** pin `engines.node` to `24.x`. Vercel currently offers 26.x (default), 24.x and
  22.x for Functions (https://vercel.com/docs/functions/runtimes/node-js/node-js-versions, checked
  2026-12-11). pdfjs-dist 6.5.438 declares `"node": ">=22.13.0 || >=24"` (inferred from its
  `package.json`). This spike ran only on Node 24.16.0. Node 26 is **unverified**.

### unpdf on Node 24

unpdf 3.0.0 ran without errors on Node v24.16.0 in every case (measured). Its README says "Works
in Node.js 24+". The other Node 24 remark (README line 310) is about the *default* `pdfjs-dist`
entry, which "fails on Node.js 24", when you swap in your own PDF.js through
`definePDFJSModule`. It does not describe unpdf itself, so this version of the README does not
contradict itself (inferred from reading it).

## Risks

1. **Stream order is not always reading order.**
   - Some generators write tables column by column. Rows then break into one value per line.
   - Measured on these PDFs: `pdfjs-stream` had 933 lone-number lines out of 40,855 on the IRS
     report and 43 of 7,121 on Berkshire. The worst page was an IRS pie-chart page.
   - Mitigation if needed: count lone-number lines per page and fall back to the geometric
     rebuild for that page.
2. **The 1 em cell gap misses tight columns.** IRS "All returns, total" printed
   `164,358,792 12,591,788,823` with no separator because the columns sit under 1 em apart. Row
   readability survives and the boundary is still a space. The threshold may need tuning on real
   user documents.
3. **Scanned PDFs get no text.** OCR (e.g. tesseract.js) is out of scope. It is a guess that OCR
   at several seconds per page on 1 vCPU would not fit 300 pages in 300 s. v1 should detect and
   reject or flag these pages.
4. **Upload size.** Vercel Functions accept request bodies up to 4.5 MB
   (https://vercel.com/docs/functions/limitations, checked 2026-12-11). The 12.8 MB IRS PDF could
   not be POSTed to a function. Uploads must go browser → Vercel Blob (client upload), and the
   function fetches from Blob.
5. **Hardware speed is a guess.** The Vercel vCPU speed factor (2–4x slower than an M1 P-core)
   was not measured. The first deployed ingestion should log pages/second.
6. **Bundle size.** pdfjs-dist is 67 MB on disk in `node_modules` (measured, `du`), within the
   250 MB uncompressed function limit. pdf-parse pins `@napi-rs/canvas` (24 MB). Leaving out
   pdf-parse avoids that native dependency.
7. **Hostile PDFs.** Untrusted uploads can carry huge images or deep object graphs. Cap
   `maxImageSize`, set the function `maxDuration`, and process page by page so that one bad page
   (as in pdf-parse's `getTable`) does not lose the whole document.
