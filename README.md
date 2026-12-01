# Swipe Right on NYC

**A dating app where you swipe on New York neighborhoods, and they swipe back.** Answer four questions, swipe through 42 neighborhoods, and match only where the real city data says you'd be happy.

<p align="center">
  <img src="docs/demo.gif" alt="Demo: answer four questions, swipe, get rejected by Coney Island with data-backed reasons, match with Tottenville, read its open-data profile, open the chat" width="300">
</p>

## Highlights

- **Two-way matching.** Each neighborhood scores you on 9 factors (rent, commute, safety, rats and more), weighted by your answers. Below 60%, it swipes left on you and tells you why.
- **Every number is real.** 8 public datasets (NYC Open Data, MTA subway schedules, Zillow rents) are aggregated by a Python pipeline. Each profile cites the dataset behind every stat.
- **Chat with your match.** Gemini plays the neighborhood, answering from that neighborhood's own stats. The API key stays on the server.
- **No framework, no build step.** Vanilla JavaScript, HTML and CSS. The swiping works offline straight from `index.html`.

**Built with** JavaScript · Python (standard library only) · Gemini API · Vercel serverless function · NYC Open Data (Socrata)

## Run it

```
cp .env.example .env     # add your Gemini key to .env (git-ignored)
python3 server.py        # http://localhost:8000
```

Swiping works without a key. Only the chat needs `server.py` and a key. Open `/phone.html` for an iPhone-framed view, and add `?demo=1` for a scripted deck that is good for screen recordings.

<details>
<summary><b>How it works: data sources, files and known gaps</b></summary>

### Data sources

Neighborhoods are the 42 UHF areas from the NYC Health Dept ZIP table. Refresh the data with `python3 fetch_data.py` (about 15 seconds). It writes `data/neighborhoods.json` and `data/neighborhoods.js`; the app reads the `.js` so it works from `file://`.

| Factor | Source |
|---|---|
| Air | NYC Community Air Survey `c3uy-2p5r`, PM2.5 annual mean, UHF42 |
| Rats | Rodent Inspection `p937-wjvj`, share of initial inspections with active rat signs, last 12 months |
| Food | DOHMH Restaurant Inspections `43nn-pn8j`, distinct restaurants per sq km |
| Safety | NYPD Complaint Data (YTD) `5uac-w243`, felonies per 1,000 residents, placed by lat/long |
| Green | Parks Properties `enfh-gkve`, acres per 1,000 residents (multi-ZIP parks split evenly) |
| Density | MODZCTA `pri4-ifjk`, population over polygon area |
| Transit and commute | MTA subway GTFS, estimated subway time (see `meta.commute_method`) |
| Rent | Zillow ZORI by ZIP (all rental types and sizes mixed, no bedroom count), median across the area's ZIPs |

### Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | Shell and styles |
| `app.js` | Screens: onboarding, swipe deck, match / reject / "are you sure" sheets, results |
| `logic.js` | Pure logic: scoring, reasons, deck building, copy tokens (no DOM) |
| `chat.js` | Builds the neighborhood's persona prompt from real stats and calls `/api/chat` |
| `server.py` | Local server and Gemini chat proxy (reads `.env`) |
| `api/chat.js` | The same chat proxy as a Vercel serverless function |
| `art.js` | Illustrated fallback "photos" as inline SVG |
| `data/photos.js`, `photos/` | Wikimedia Commons photos with credit and license (`photos/credits.json`) |
| `data/profiles.js` | Hand-edited profile copy for each neighborhood |
| `data/neighborhoods.*` | Generated data, do not edit by hand |
| `fetch_data.py` | Data pipeline |
| `PRD.md` | Product spec |

### Known gaps

- **Commute** is null for areas with no subway route to the work area (Staten Island, parts of Queens). Ferries, buses and LIRR are not modeled.
- **Rent** is Zillow's index, not an official source and not broken out by bedrooms.
- **Crime** is January to June 2026 year-to-date; business districts look worse per resident.
- **Rat counts** come from inspections that are partly complaint-driven; some areas have small samples (`rat_initial_inspections`).
- **Quirky stories** in `data/profiles.js` are from general knowledge and need a fact-check.
- Match threshold is 60% and "top pick" is 75% (constants in `logic.js`).

</details>
