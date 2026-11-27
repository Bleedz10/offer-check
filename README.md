# Offer Check

Know in two seconds whether a delivery offer is worth it.

Type the pay and distance → **TAKE IT / MAYBE / PASS**, with real pay per mile or km (including the drive back),
estimated pay per hour, and what you keep after fuel and wear. Tracks shifts, daily goal, earnings,
mileage deduction and tax set-aside, and learns how long you really wait after drop-offs in each area.

Works in any country, with miles or km, any currency, and cars, SUVs, hybrids, EVs, scooters or bikes.

## Run it
Quickest: double-click `index.html`.

To get the full app (offline mode and "Add to Home Screen"), serve the folder over http:

```
python -m http.server 5173
```

then open http://localhost:5173.

## Put it on your phone
Host the folder on any static host with HTTPS (GitHub Pages, Netlify, Cloudflare Pages), open the link on your phone,
then use **Add to Home Screen**. It works offline after the first visit.

## Tests
Serve the folder as above and open http://localhost:5173/tests/ — or, with Node.js installed, run `node tests/run-node.js`.

## Working on it with Claude Code
`CLAUDE.md` has the full product context, the verdict math, decisions already made, and the roadmap.

Not affiliated with DoorDash, Uber, Grubhub, Instacart or any delivery platform. Estimates only, not tax advice.
