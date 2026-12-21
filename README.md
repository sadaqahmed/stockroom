<div align="center">
  <a href="https://sadaqahmed.github.io/stockroom/">
    <img src="./docs/banner.svg" alt="Stockroom — inventory, sales and reports" width="100%" />
  </a>

  <br />
  <br />

  **An inventory, sales and reporting dashboard that runs entirely in the browser.**

  No sign-up. No server. No build step. Open the link and you are looking at 90 days of trading data you can filter, analyse and export.

  [![Open the app](https://img.shields.io/badge/%E2%96%B6%20OPEN%20STOCKROOM-2ce8c0?style=for-the-badge&logoColor=0d1117&labelColor=0d1117)](https://sadaqahmed.github.io/stockroom/)
  [![Vanilla JS](https://img.shields.io/badge/vanilla-JS%20modules-f7df1e?style=flat-square&logo=javascript&logoColor=black)](#)
  [![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen?style=flat-square)](#)
  [![License](https://img.shields.io/badge/license-MIT-7aa2ff?style=flat-square)](LICENSE)

</div>

---

## Why this exists

Most "data analysis" projects are a notebook that nobody can open. This one is the opposite: a working tool a shop owner — or a hiring manager — can click into and use in ten seconds, then read the actual analysis behind every number.

It is a **small retail back office**: products, stock movements, sales, and the reports that fall out of them.

## What it does

| Section | What you get |
| --- | --- |
| **Dashboard** | Revenue, gross profit and margin, orders, units sold, stock value at cost, and a "needs attention" count. Plus a 7/30/90-day revenue trend, category mix donut, top products and a low-stock list. |
| **Inventory** | Every SKU with cost, price, margin %, stock, reorder level, stock value and a healthy / low / out status. Search, filter by category or status, sort, one-click ±1 stock adjustments, full add / edit / delete. |
| **Sales** | Build a sale from a product picker with stock validation, see the live total, record it — stock decrements automatically. Recent sales list with per-order profit, and "void" which restores the stock. |
| **Reports** | Date-range analysis: revenue, COGS, gross profit, margin, orders, AOV. A Pareto chart of revenue concentration with A/B/C grades, best sellers, and stock cover in days at the current run-rate (with reorder flags and dead-stock detection). |

Every table exports to CSV, and the whole report page is print-ready for a PDF.

## AI analyst (bring your own key)

The app is static and has no server to hide an API key in, so the AI is **bring-your-own-key** by design: you paste an OpenAI-compatible key, it is stored in `localStorage` on your device, and the browser calls the provider directly.

- **Ask anything about your numbers** — "What should I reorder first?", "Where am I losing margin?", "Which products should I stop stocking?"
- **Generate insight** — three prioritised, quantified actions for the selected date range.
- The model only sees a compact JSON snapshot of your data (summary, ABC ranking, category mix, inventory stats, lowest stock cover), not the whole store.
- No key saved? The buttons explain what to do and open the settings dialog — there is no silent failure and no fake answer.
- Streaming responses, a Stop button, and requests aborted on route or date changes.

Works with any OpenAI-compatible endpoint (OpenAI, Groq, Together, OpenRouter, a local llama.cpp server). The provider must allow browser CORS requests.



## The analysis, and why each metric is there

- **Gross margin per product** — `(price − cost) / price`. The inventory table shows it per SKU, so a fast-moving, thin-margin product is visible next to a slow mover with fat margin.
- **ABC / Pareto** — products are ranked by revenue and each gets a grade: **A** = the products that together make the first 80% of revenue, **B** = up to 95%, **C** = the tail. The chart overlays an 80% threshold line so the long tail is obvious.
- **Days of cover** — `stock on hand ÷ average units sold per day over the last 30 days`. This converts "12 units left" into "about 3 days left", which is what actually drives a reorder decision. Products with no sales in 30 days are flagged as dead stock instead of showing a meaningless number.
- **Average basket** — revenue ÷ orders, to separate "more customers" from "bigger baskets" when revenue moves.
- **Period-over-period deltas** — the dashboard compares the last 30 days to the 30 before it, so a number is never shown without context.

## How it is built

Plain ES modules, no framework, no bundler, no CDN:

```text
stockroom/
├── index.html          # shell: topbar, tabs, four view sections
├── styles.css          # design tokens, layout, tables, charts, print styles
├── js/
│   ├── core.js         # data model, deterministic seed, analytics, CSV
│   ├── charts.js       # hand-rolled SVG line / donut / Pareto charts
│   └── app.js          # routing, rendering, forms, events
└── docs/banner.svg
```

- **State** — one `state` object (`products`, `sales`, `settings`) persisted to `localStorage` under a versioned key, so the app survives a refresh and never needs a backend.
- **Demo dataset** — 35 products and ~90 days of orders generated by a seeded PRNG (`mulberry32`), with weekday seasonality and a power-law popularity curve, so the ABC analysis has a real shape instead of uniform noise. Because the seed is fixed, everyone sees the same numbers.
- **Charts** — `charts.js` returns SVG strings; the browser does the rendering. No chart library, no external requests, and the whole app works offline once loaded.
- **Date handling** — all dates are local `YYYY-MM-DD` strings built from a single helper, because `toISOString()` silently shifts the day across timezones and that is exactly the kind of bug that makes a report wrong.
- **Money** — `Intl.NumberFormat` with a currency selector (USD / EUR / GBP / CNY / KES) that re-renders every view instantly.
- **Escaping** — every user-entered string goes through an `esc()` helper before it reaches `innerHTML`.

## Run it locally

```bash
git clone https://github.com/sadaqahmed/stockroom.git
cd stockroom
npx serve .          # or: python -m http.server 8000
```

Open the printed URL. Opening `index.html` straight from disk will not work — ES modules need an HTTP origin. There is nothing to install and nothing to build.

## Limits (on purpose)

- **One browser, one user.** Data lives in `localStorage`, so it does not sync between devices and is lost if site data is cleared. That is the honest trade for zero infrastructure.
- **No auth.** Nothing here is sensitive; it is a demo you can reset at any time with one button.
- **No multi-currency conversion.** The currency setting formats numbers; it does not convert between currencies.

## Roadmap

- Optional JSON import/export so a dataset can move between devices.
- A purchases/supplier module to make stock movements a real ledger instead of ±1 adjustments.
- Restock suggestions driven by cover + lead time.
- Cohort view: repeat vs new customers once orders carry a customer id.
- A tiny backend (or IndexedDB + sync) for multi-device use.
- Tests for the analytics functions — `summarise`, `abcAnalysis` and `coverAnalysis` are pure and easy to unit test.

## License

MIT — see [LICENSE](LICENSE).

<div align="center">
  <sub>Built by <a href="https://github.com/sadaqahmed">Sadaq Ahmed</a> · a data analyst who would rather ship the tool than the notebook.</sub>
</div>
