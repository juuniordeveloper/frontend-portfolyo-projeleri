# Döküm

Drop an Excel or CSV file, ask a question in plain Turkish or English, and get the answer with its chart. The file never leaves the browser.

![A board answering "which product sold most last month?" over a million rows](docs/board.png)

A million rows are filtered and grouped in a few dozen milliseconds, on the visitor's own computer. There is no account, no upload and no database to run.

## What it does

- **Reads files as they are.** Turkish Excel exports with `1.234,56 ₺`, `24.12.2026`, semicolons and the windows-1254 encoding open without any clean-up. So do `.xlsx` workbooks with a cover sheet or title rows. Whatever it had to assume, it says.
- **Understands questions in two languages.** "geçen ay en çok hangi şehir satmış?" or "average duration by weather in summer". When it skips a word, it names the word.
- **Turns the board into a filter.** Click a bar and every other card answers for that bar only.
- **Shows its work.** Each card has its chart, its table and the SQL that ran, and can be changed with a few menus instead of a new question.
- **Shares results without a server.** A report link carries the answers inside the address, after the `#`, which browsers never send. Anyone who has the link can read the results in it.
- Saves answers as PNG or CSV, works with the keyboard, in light and dark, and on a phone.

## How a question becomes a chart

```mermaid
flowchart LR
  Q[Question] --> P{Every word<br>understood?}
  P -- yes --> Plan
  P -- no --> C[Claude<br>optional] --> Plan
  Plan[Typed plan] --> V[Checked against<br>the columns] --> SQL[SQL] --> D[(DuckDB in a<br>Web Worker)] --> Chart
```

The parser and Claude both produce the same thing: a small typed plan (`src/lib/plan/schema.ts`), never SQL. The plan is checked against the real columns and compiled by one function that quotes every name and value. A made-up column becomes a message, and text in the file cannot turn into a query.

Claude is optional and comes second. Only the question, the column names and types, and the last date in the file are sent, and the app shows that exact message to anyone who asks. A switch turns it off for good.

| Folder | What is in it |
| --- | --- |
| `src/lib/data` | Reading files, guessing column types, the DuckDB engine, the example data |
| `src/lib/plan` | The parser, the plan schema, plan to SQL |
| `src/lib/server` | The Claude call, rate limits, request checks |
| `src/lib/share` | Reports in links |
| `src/components` | The interface. The charts are hand-written SVG with d3 scales |

Built with Next.js, React, TypeScript, DuckDB-WASM, Zod and the Anthropic SDK.

## Run it

Needs Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

It works without any settings. To let Claude read the harder questions, sign in and start it with that profile:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
ANTHROPIC_PROFILE=default npm run dev
```

All settings are described in `.env.example`. Copy it to `.env.local` to use it.

## Test it

```bash
npm run check       # lint, types and unit tests, against a real DuckDB
npm run build
npm run test:e2e    # browser tests against the production build
```

The browser tests fail on any console error, blocked resource or request to another site. They also cover WCAG 2.2 AA checks with axe in both themes. No test calls the real Claude API.

## Put it online

On Vercel, import the repository and deploy. Nothing has to be configured.

To switch Claude on, add these to the project and deploy again:

| Variable | |
| --- | --- |
| `ANTHROPIC_API_KEY` | A key from the Claude Console. Give its workspace a monthly spend limit. |
| `DOKUM_DAILY_LIMIT` | Questions a day for all visitors together. Default 300. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shares the limits between server instances. Without it each instance counts on its own. |
| `DOKUM_MODEL` | Another Claude model. The default needs 30-day data retention on the Anthropic account. |

Any other host that runs Node.js works too: set `SITE_URL`, then `npm run build` and `npm start`. Serve it over HTTPS (the engine is sent compressed with Brotli, which browsers accept only there) and put it behind a proxy that sets `X-Forwarded-For`, because the limits per visitor rely on it.

## The films

Three short films for social media, also made from code, are in [`video`](video/README.md): how they are drawn, how the sound is tied to the picture, and how to render them.

## Security

- The page may only talk to its own server: `connect-src 'self'`, with a new script nonce for every response. The worker that holds the data has its own, stricter policy.
- Shared links are untrusted input. They are limited in size before and after unpacking, checked against a schema and shown as text.
- Cells that would run as formulas in a spreadsheet are defused in CSV exports.
- The Claude endpoint accepts requests from the site itself only, caps their size, checks every field and limits visitors per minute and per day.

## Limits

CSV up to 300 MB, Excel up to 40 MB, 200 columns, one table at a time. The old `.xls` format is not supported. The example data is made up.

![The home page in dark mode, with 2,000 orders arranged by weekday and hour](docs/home.png)
