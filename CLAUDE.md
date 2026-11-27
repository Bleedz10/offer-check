# Offer Check (formerly "TakeIt" and "Dash Copilot")

A phone-first tool for food-delivery drivers (DoorDash, Uber Eats, Grubhub, etc.).
The driver types an offer's **pay** and **distance**, and the app says **TAKE IT / MAYBE / PASS**,
counting the empty drive back to a busy area, the cost of the vehicle, and the driver's $/hour target.

Owner: a US food-delivery driver (DoorDash/Uber Eats) who uses the app on real shifts.
This repo is public: keep personal details (name, home area, vehicle, email) out of code, comments and docs.
Goal: make it work for drivers anywhere and eventually sell it.

## Project layout (no build step, no dependencies)
- `index.html` – markup only. Loads `css/app.css`, `js/core.js`, `js/app.js` as classic scripts
  (not ES modules) so the app still opens straight from `file://`.
- `js/core.js` – **all math and data logic**, no DOM. Exposes global `TK` in the browser and
  `module.exports` under Node. Put anything testable here.
- `js/app.js` – UI: rendering, keypad, tabs, setup wizard, areas editor, settings, backup.
- `css/app.css` – styles. Look: native iPhone utility — system font (SF), flat iOS system colors, grouped lists
  (Money rows, Drop-Off sheet, setup pickers), no gradients/glows/pill chips, no web fonts. All inputs ≥16px (iOS zooms
  into smaller ones and the zoom can stick in a home-screen app). Short-screen (≤720px tall) rules keep Offer on one screen.
- `manifest.webmanifest`, `sw.js`, `icons/` – PWA. The service worker is **network-first** for app files (3 s timeout,
  then the saved copy) so updates show on the next open; when a new worker takes over, `app.js` reloads the page once
  (not while an offer is half-typed). Bump `VERSION` in `sw.js` on every release so the old offline copy is cleared.
- `tests/core.test.js` – unit tests for `core.js`. Run by opening `tests/index.html` through a local
  server, or `node tests/run-node.js` if Node is installed (it was not on the owner's PC at setup).
- `.claude/launch.json` – `python -m http.server 5173` for local preview (service workers need http, not file://).

## Data
- Stored in `localStorage` key `takeit` (`ver: 3`) — the old name is kept on purpose so saved data survives renames; backups are tagged `app: "takeit"` for the same reason. On first load the app also reads the old prototype key
  `dashcopilot` and migrates it (`TK.migrate`): US, miles, SUV preset with the owner's numbers, the Reading
  starter areas, and learning keys renamed from zone indexes (`"3"`) to area ids (`"r3"`). The old key is left untouched.
- `S.set` is `null` until first-run setup finishes. Shape: `{ver,set,shifts,active,learn,areas,updated}`.
- Shifts saved since v2 also hold `st`/`en` (start/end ms), `n` (offers taken), `ps` (passes), `off` for Insights:
  `[time, pay]` (v2) or `[time, pay, app, distance]` (v3+).
- `TK.migrate` + `TK.cleanSet` sanitize everything loaded (damaged localStorage or a hand-edited backup must never crash
  the app): bad numbers fall back to defaults, junk shifts/learning/areas are dropped, an active shift without a start is removed.
- Shift distance = each accepted offer's distance + its estimated drive back. Edit Totals on the live shift saves
  corrections as `adjE`/`adjM` on top of the offers (`TK.shiftEarn`/`TK.shiftDist`), plus optional odometer `o0`/`o1`
  (when valid, odometer distance wins; saved shifts keep `o0`/`o1` for the tax log).
- Taxes (`TK.taxYear`): deduction = distance × `irs` rate; Save for Taxes = `tax`% of (earned − deduction). The two Money
  tiles are tappable and open a plain-language breakdown; US shows the next quarterly due date (`TK.nextTaxDue`).
  "Copy All for Taxes" is a mileage-log style CSV (date, start/end, odometer, distance, purpose, apps, orders, earned, deduction, yearly totals).
- Offers remember `lk` (the learning key their tap added a wait sample to) so Undo can remove that sample.
- A shift with nothing logged for 4+ hours shows "End at Last Order" (ends at last offer + its trip time).
- `set.apps` is a list of 1–4 app names (`TK.cleanApps`); v2's `app1`/`app2` are migrated into it.
- **Today's Apps:** a picker sheet (`#apSheet`) opened from the line at the top of Offer (before a shift) or
  "Driving For …" on Shift. `set.known` remembers apps used before so they stay one tap away.
- **Shopping apps** (`TK.SHOP_APPS`: Instacart, Shipt, Spark) add `set.shop` minutes (default 20) to an offer.
  `TK.shopMode(apps)`: all shopping apps → always added; mixed → a "Shopping Order?" toggle on Offer; none → never.
  The Accepted tap uses the tapped app to decide, so learned waits don't absorb shopping time.
- The `window.claude` block at the bottom of `app.js` only syncs when running as a claude.ai artifact.
  Remove it once real accounts exist.

## Product rules (decided with the owner — keep them)
- **Simple and fast.** Minimal text, big targets, one screen per job, usable one-handed in a parked car.
  The owner repeatedly asked for fewer taps and less text. Title Case for labels/buttons; units stay lowercase (mi, km, $/hr).
- **Never automate the delivery apps.** No reading their screens, no auto-accept, no scraping — it breaks
  DoorDash/Uber terms and gets drivers deactivated. Manual entry (or, later, the driver's own screenshot) only.
- **Safety:** check offers only when stopped; spoken verdict option exists.
- **Shift starts only when the driver taps Start Shift** (never automatically).
- Three tabs: **Offer**, **Shift**, **Money**. Areas, Insights, Settings and Backup live in Money.
- Neutral brand, no platform logos; app names are plain text the driver picks. Disclaimer is on setup and Money.

## How the verdict works (`TK.analyze` → `TK.verdict` in core.js)
All distances are in the user's unit (mi or km); money in the user's currency.
1. Driver enters pay and offer distance on a custom keypad (pay auto-jumps to distance after cents).
2. Drop-off distance from the hot zone is guessed as `offer − pick` (pick = distance to restaurant, 1.5 mi / 2.5 km),
   unless the driver picks one of **My Areas**.
3. Area type by band — mi: ≤3 **busy**, 3–8 **slow**, >8 **dead**; km: ≤5 / 5–13 / >13. Auto mode treats ≤1 mi / ≤1.5 km as hot.
   Empty distance: busy +1 mi (+2 km), slow +half the way back, dead +all of it.
   Off-peak (before 10:30, 2–4:30 pm, after 10 pm) shifts one step slower.
4. Real $/unit = pay ÷ (offer + empty). Minutes = offer×pace + 6 + empty×pace×(1.7/2.2) + expected wait.
   Plus shopping minutes for Instacart-style orders (see Today's Apps).
   `pace` is min per unit from the vehicle (car 2.2 min/mi, scooter 2.6, bike 4.5) — with 2.2 this is exactly the prototype formula.
5. PASS if pay < `minPay`, or real $/unit < `bad` (unless $/hr ≥ 1.2×target → MAYBE).
   TAKE IT if $/hr ≥ target and either real $/unit ≥ `good`, or real $/unit ≥ `bad` and $/hr ≥ 1.2×target. Otherwise MAYBE.
   Defaults: `good` $2/real mi, `bad` = 62.5% of good ($1.25), $25/hr. The owner asked for this (2026-11): a strict
   $2 cut-off made ordinary $1.75/mi offers PASS. The result line shows both real $/unit and the offer's own $/unit.
   v2 data with `bad` = `good` is relaxed once to the 62.5% floor; setting them equal again in v3 keeps a strict rule.
6. **Learning:** each "Accepted" tap stores time + area key; the gap until the next "Accepted" (minus delivery time)
   becomes the observed wait for that area/band. After 3 samples, real averages replace defaults.
7. **Ends near another hot zone:** a far trip may finish in some other busy area. `TK.nearHot` is a pseudo-area
   (`id: "near"`, busy, drive back 1 mi / 2 km) the driver can pick in the Drop-Off sheet, and `TK.altNear` gives the
   verdict for that case; the Offer screen shows it as a second line only when it differs from the main answer
   (main answer assumes the worst: full drive back). Waits for these trips are learned under key `near`.
8. Vehicle cost per unit (`TK.costPerUnit`) = fuel or power cost + upkeep, shown as "You Keep".
   Efficiency type follows unit + fuel: MPG (US gal), MPG (UK, price per litre), L/100 km, mi/kWh, kWh/100 km, or none (bike).

## Universal setup (roadmap step 1 — done)
- First run: Country → Vehicle → Apps (1–4) → Goals (4 short screens, most are one tap). "Run Setup Again" in Settings.
- Country sets currency, mi/km, starting thresholds, fuel price, tax %, mileage rate (`TK.COUNTRIES`).
  These are **rough starter numbers**; mileage rates for US (72.5¢/mi 2026), UK (45p/mi), Canada (~72¢/km), Australia (~88¢/km)
  are approximate, others are 0 so the user enters their own. Have them checked before charging money.
- Settings: Distance (switching converts every stored distance, area and shift — `TK.convertUnits`), Currency, Vehicle preset, and all numbers.
- My Areas: user hot zones/towns (name, distance back, type), editable. **Find Areas Near Me** builds them for wherever the
  driver is (offered at the end of setup, in My Areas, and in an empty Drop-Off sheet; or type a town):
  - Location (rounded to 2 decimals ≈ 1 km) → OpenStreetMap Overpass: restaurants/fast food within 12 km, places
    (city/town/village/suburb) within 35 km. Two public servers raced (`overpass-api.de`, `maps.mail.ru` mirror); answers
    with an error `remark` are rejected. Town search: Nominatim, Photon as backup. Show "© OpenStreetMap contributors".
  - `TK.areasFromMap`: ~1.2 km grid → densest cells (≥2.5 km apart, max 4) become hot zones named "Nearest place / most
    common street"; towns get back = straight line × 1.3 to the nearest hot zone, type from distance band and restaurant
    density (≥10 within 1.5 km), cities past the circle are at least "slow". `TK.mergeAreas` skips names already present.
  - Public servers are free but slow/flaky (seen: 406/403 from some clients, 10–40 s answers). Before charging money,
    move this to a keyed service or our own backend.
  - The old Reading, PA list (`TK.starterAreas("reading_pa")`) is only used to migrate the owner's prototype data.
- Offer screen: one "Accepted <App>" button per app plus Pass. 1–2 apps share a row with Pass; 3–4 apps get their own row.
- Insights (after 3 shifts): best weekday and time of day by $/hr, pass rate, and by app (orders, average pay, pay per
  distance — not $/hr, because multi-apping hours can't be split between apps).
- Backup: copy JSON to clipboard; paste to restore (tap twice to confirm).

## Roadmap (agreed direction)
1. ~~Universal version~~ (done).
2. **Real web app (PWA):** manifest, icons, service worker and unit tests are in place. Hosted on GitHub Pages at https://bleedz10.github.io/offer-check/ from
   the `main` branch (repo root) of github.com/Bleedz10/offer-check. Only `main` is public; `master` holds private history and must never be pushed. To release: bump `VERSION` in `sw.js`, commit, `git push`. Pages redeploys in ~1 min.
   Later: a custom domain (add a `CNAME` file + DNS). Consider Vite + TypeScript only if the code outgrows plain files.
3. **Accounts + payments:** simple auth and cloud sync (e.g. Supabase/Firebase), Stripe subscription.
4. **Native app (later):** React Native/Expo for GPS (real distance to hot zones, automatic mileage log), rush-hour
   notifications. Still no reading of other apps.
5. Have the tax/mileage wording reviewed before charging money; it is estimates, not tax advice.
