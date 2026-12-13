# Hisaab حساب: the shaadi money agent

Built solo, from zero, in under 8 hours. I joined Olostep's Agents at Work hackathon at 2:10 AM on the final night with no idea and no code, and the deadline was 10:00 AM. Researching the idea, designing, building, deploying and recording the demo all happened in that window.

**What will this shaadi cost, today?** Hisaab is an AI agent that answers that question with live prices from the web, not a fixed table. It writes every cost into one register with a link to the page each price came from. It then helps the family keep the money straight: a **kharcha** ledger for what's paid, still owed and borrowed, and a **salami register** for money given and received at other families' shaadis.

Built for Olostep's *Agents at Work* hackathon (Lahore, Dec 2026).

**Live demo: https://hisaab-ai-deploy.vercel.app/**

## Screenshots

<p align="center">
  <img src="docs/estimate.png" alt="Hisaab estimate screen: planner form and the arch card showing the total for a standard shaadi in Lahore" width="900">
</p>

<p align="center">
  <img src="docs/kharcha.png" alt="Kharcha ledger with a budget set from the estimate" width="560">
  &nbsp;
  <img src="docs/mobile.png" alt="Hisaab on a phone: total, cost split and Track spending button" width="230">
</p>

*These screenshots were taken in sample mode (illustrative figures, labelled "Sample run, not live prices" in the app). With an API key, every line is live and carries a source link.*

## The problem

In Pakistan, a wedding is the biggest expense most families ever face, and prices move every week. With gold at several lakh rupees a tola and marquees refusing to fix rates far ahead, last year's numbers are useless. Families still plan with word of mouth and notebook sums, and the salami (who gave what, and what you owe back) lives in an elder's memory.

**Who it serves:** families planning a shaadi, and the wedding planners, marquees and caterers who need to give clients a realistic all-in quote on the spot.

## How Olostep is used

Olostep does the whole research job. Each estimate runs **8–9 Olostep calls in parallel** and streams the results into the register as they arrive.

| Olostep endpoint | What Hisaab asks it | Why |
|---|---|---|
| `POST /v1/answers` with `json_format` | Today's 22k gold rate per tola | Gold is the most volatile line. It's read live from Pakistani sarafa/bullion rate pages |
| `POST /v1/answers` with `json_format` | Per-head marquee + catering price in *your city* | The biggest line. Multiplied by guests at each function |
| `POST /v1/answers` with `json_format` | Stage decor, mehndi setup, photography, bridal dress, sherwani, bridal makeup (shaped by city + style tier) | Each comes back as `{low_pkr, high_pkr, what_it_covers}` plus `sources` |
| `POST /v1/searches` | Wedding halls in your city with per-head pricing | Gives the family real venues to call |

Why this needs Olostep: the prices sit on dozens of Pakistani vendor, designer and rate sites, and they change constantly. Olostep's Answers endpoint researches the live web and returns **structured JSON with the URLs it used**. That means Hisaab can (1) do arithmetic on real numbers and (2) show a source link next to every rupee. No separate LLM key is needed.

Code: [`lib/olostep.js`](lib/olostep.js) (API client), [`lib/agent.js`](lib/agent.js) (what gets asked and how answers become priced lines), [`app/api/estimate/route.js`](app/api/estimate/route.js) (streams the agent's progress).

### Agent flow

```
family's plan (city, guests per function, gold tolas, style)
        │
        ▼
 planLookups()  ──►  8 Olostep Answers calls + 1 Search, in parallel
        │                     │
        │          JSON {low, high, covers} + sources
        ▼                     ▼
 priced lines (qty × unit price) streamed live into the register
        │
        ▼
 total for chosen style, full low–high range, +8% buffer (labelled as our assumption)
        │
        ▼
 "Use as my budget"  ──►  Kharcha ledger  ──►  Salami register
```

Results are cached in memory for 6 hours per question, so repeat runs don't burn credits. The app says when a price was reused and when it was looked up, and counts only the new Olostep calls it made.

## Features

- **Live estimate** for mehndi, barat and walima, with a low/high range and a pick for Simple, Standard or Grand
- **A source link on every line.** Any price can be checked
- **Halls found** in your city, from Olostep Search
- **Kharcha ledger:** paid, still to pay, borrowed, lent; tracked against the budget; vendor balances can be marked paid
- **Salami register:** who gave what at which shaadi, and *what you owe back* to each family when their shaadi comes
- CSV download for both ledgers; the register prints cleanly
- No login. Ledgers stay in the browser

## Run it

```bash
git clone https://github.com/Junaidcodecrafter/hisaab-ai && cd hisaab-ai
npm install
cp .env.example .env.local   # add your OLOSTEP_API_KEY
npm run dev                  # http://localhost:3000
```

Without a key, the app runs a **sample mode** with illustrative figures, clearly labelled "Sample run, not live prices", so the interface can be tried. With a key, every number is live.

Deploy: import the repo on Vercel and add `OLOSTEP_API_KEY` as an environment variable. On the public site, sample mode is switched off: without a key, the app shows an error instead of made-up prices.

Spend protection: each IP can run 8 estimates and 12 hall searches per hour, and the site stops at 400 estimates and 300 hall searches a day (override with `HISAAB_ESTIMATES_PER_HOUR`, `HISAAB_ESTIMATES_PER_DAY`, `HISAAB_HALLS_PER_HOUR`, `HISAAB_HALLS_PER_DAY`). Counters live in server memory, so on serverless hosting use a shared store such as Vercel KV before serving heavy traffic.

Tests: `npm test` runs the money and budget-planner tests.

## Stack

Next.js 15 (App Router), React 19, plain CSS, self-hosted fonts (Cormorant Garamond, Plus Jakarta Sans, Gulzar). Olostep for all web data.

## How Hisaab keeps its numbers honest

- Only cities Hisaab knows are priced (pick from the list), so free text never reaches the agent's questions.
- Every price must be plausible for its category, or it is left out and shown as "Not priced". The total then says "Partial total" and names what is missing.
- Each line shows the pages the agent says it took the figures from, the exact wording of the price where it gave one, and what the price covers. Social media pages are never used as sources.
- The budget planner is plain arithmetic on the prices above. It stops once you are within budget.

## Honest limits

- Web prices are advertised prices. Real quotes vary, which is why Hisaab shows a range and its sources instead of one magic number.
- Gold is priced at the raw 22k rate; making charges are extra.
- Simple, Standard and Grand pick the low, middle and top of each researched price range. They are not three different sets of vendors.
- Hall prices and phone numbers are read from public listings and are not checked with the venues. Confirm before paying an advance.
- Invitations, transport, tax and family outfits are covered only by the 8% rule-of-thumb extras.
- The 8% buffer for cards, transport and gifts is a rule of thumb, and the app says so.
