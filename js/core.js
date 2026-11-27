/* Offer Check core: pure logic, no DOM.
   Loaded as a classic script (global `TK`) so index.html still works from file://,
   and as a CommonJS module so tests can run under Node later (`node tests/run-node.js`). */
(function (root) {
"use strict";

const KM = 1.609344;          // km per mile
const GAL = 3.785411784;      // litres per US gallon
const IMP_GAL = 4.54609;      // litres per imperial gallon
const PACE_EMPTY = 1.7 / 2.2; // empty driving is quicker than delivering (no parking, no hand-off)
const STATE_VER = 3;

const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const r3 = x => Math.round(x * 1000) / 1000;
const num = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };

/* ---------- Countries: starting defaults only, every value is editable ----------
   fx = rough local currency per US dollar, used to scale upkeep.
   rate = mileage deduction per distance unit (starter estimate, not tax advice; 0 = user sets it). */
const COUNTRIES = {
  US: { name: "United States", cur: "USD", unit: "mi", fx: 1,    gas: 3.30, elec: 0.17, good: 2,    minPay: 7,  hr: 25,  goal: 150, tax: 25, rate: 0.725, apps: ["DoorDash", "Uber Eats"] },
  CA: { name: "Canada",        cur: "CAD", unit: "km", fx: 1.37, gas: 1.55, elec: 0.15, good: 1.25, minPay: 8,  hr: 30,  goal: 200, tax: 25, rate: 0.72,  apps: ["DoorDash", "Uber Eats"] },
  UK: { name: "United Kingdom",cur: "GBP", unit: "mi", fx: 0.79, gas: 1.40, elec: 0.25, good: 1.5,  minPay: 5,  hr: 18,  goal: 120, tax: 20, rate: 0.45,  apps: ["Uber Eats", "Deliveroo"], uk: 1 },
  AU: { name: "Australia",     cur: "AUD", unit: "km", fx: 1.53, gas: 1.95, elec: 0.30, good: 1.3,  minPay: 8,  hr: 35,  goal: 220, tax: 25, rate: 0.88,  apps: ["Uber Eats", "DoorDash"] },
  NZ: { name: "New Zealand",   cur: "NZD", unit: "km", fx: 1.68, gas: 2.70, elec: 0.30, good: 1.3,  minPay: 8,  hr: 32,  goal: 200, tax: 25, rate: 0,     apps: ["Uber Eats", "DoorDash"] },
  IE: { name: "Ireland",       cur: "EUR", unit: "km", fx: 0.92, gas: 1.75, elec: 0.35, good: 1.1,  minPay: 5,  hr: 22,  goal: 150, tax: 25, rate: 0,     apps: ["Deliveroo", "Just Eat"] },
  EU: { name: "Europe (Euro)", cur: "EUR", unit: "km", fx: 0.92, gas: 1.75, elec: 0.35, good: 1,    minPay: 5,  hr: 18,  goal: 120, tax: 25, rate: 0,     apps: ["Uber Eats", "Wolt"] },
  MX: { name: "Mexico",        cur: "MXN", unit: "km", fx: 18,   gas: 24,   elec: 2.5,  good: 12,   minPay: 45, hr: 120, goal: 800, tax: 0,  rate: 0,     apps: ["DiDi Food", "Rappi"] },
  XM: { name: "Other (Miles)", cur: "USD", unit: "mi", fx: 1,    gas: 3.30, elec: 0.17, good: 2,    minPay: 7,  hr: 25,  goal: 150, tax: 25, rate: 0,     apps: ["App 1", "App 2"] },
  XK: { name: "Other (km)",    cur: "USD", unit: "km", fx: 1,    gas: 0.90, elec: 0.17, good: 1.25, minPay: 7,  hr: 25,  goal: 150, tax: 25, rate: 0,     apps: ["App 1", "App 2"] }
};

const CURRENCIES = ["USD", "CAD", "GBP", "EUR", "AUD", "NZD", "MXN", "BRL", "INR", "ZAR", "SGD", "PHP", "JPY", "CHF", "SEK", "NOK", "DKK", "PLN"];

const APPS = ["DoorDash", "Uber Eats", "Grubhub", "Instacart", "Deliveroo", "Just Eat", "SkipTheDishes", "Menulog", "Wolt", "Rappi", "DiDi Food", "Amazon Flex", "Shipt", "Spark Driver", "Other"];
// Apps worth offering in the Today's Apps picker, by country (others see the full list).
const APPS_BY_COUNTRY = {
  US: ["DoorDash", "Uber Eats", "Grubhub", "Instacart", "Shipt", "Spark Driver", "Amazon Flex"],
  CA: ["DoorDash", "Uber Eats", "SkipTheDishes", "Instacart", "Amazon Flex"],
  UK: ["Uber Eats", "Deliveroo", "Just Eat", "Amazon Flex"],
  AU: ["Uber Eats", "DoorDash", "Menulog", "Amazon Flex"],
  NZ: ["Uber Eats", "DoorDash"],
  IE: ["Deliveroo", "Just Eat", "Uber Eats"],
  EU: ["Uber Eats", "Wolt", "Deliveroo", "Just Eat"],
  MX: ["DiDi Food", "Rappi", "Uber Eats"]
};
function appsFor(country) { return APPS_BY_COUNTRY[country] || APPS.filter(a => a !== "Other"); }
// Apps where the driver shops the order first; their offers take extra minutes (set.shop).
const SHOP_APPS = ["instacart", "shipt", "spark driver", "spark", "walmart spark"];
const isShop = name => SHOP_APPS.includes(String(name || "").trim().toLowerCase());

/* ---------- Vehicles (US units: mpg, or mi/kWh for EV; upkeep in USD/mi; pace in min/mi) ---------- */
const VEHICLES = {
  car:     { name: "Car",            fuel: "gas",  eff: 28,  wear: 0.12, pace: 2.2 },
  suv:     { name: "SUV / Truck",    fuel: "gas",  eff: 19,  wear: 0.15, pace: 2.2 },
  hybrid:  { name: "Hybrid",         fuel: "gas",  eff: 45,  wear: 0.10, pace: 2.2 },
  ev:      { name: "Electric",       fuel: "ev",   eff: 3.5, wear: 0.08, pace: 2.2 },
  scooter: { name: "Scooter / Moped",fuel: "gas",  eff: 80,  wear: 0.06, pace: 2.6 },
  bike:    { name: "Bike / E-Bike",  fuel: "none", eff: 0,   wear: 0.03, pace: 4.5 }
};

/* Efficiency types. `perGal` = litres in the unit the price is quoted in, for gas types. */
const EFF = {
  mpg_us: { label: "MPG",        price: "Gas (¤/gal)" },
  mpg_uk: { label: "MPG",        price: "Fuel (¤/L)" },
  l100:   { label: "L/100 km",   price: "Fuel (¤/L)" },
  mikwh:  { label: "mi/kWh",     price: "Power (¤/kWh)" },
  kwh100: { label: "kWh/100 km", price: "Power (¤/kWh)" },
  none:   null
};

/* Distance bands per unit. busy ≤3 mi (≈5 km), slow ≤8 mi (≈13 km), dead beyond.
   hot = auto mode treats drop-offs this close to the hot zone as still in it.
   back = empty distance assumed from a busy area. */
const UNITS = {
  mi: { busy: 3, slow: 8,  hot: 1,   back: 1, word: "Mile", pick: 1.5 },
  km: { busy: 5, slow: 13, hot: 1.5, back: 2, word: "km",   pick: 2.5 }
};

function effType(s) {
  if (s.fuel === "none") return "none";
  if (s.fuel === "ev") return s.unit === "km" ? "kwh100" : "mikwh";
  return s.unit === "km" ? "l100" : s.uk ? "mpg_uk" : "mpg_us";
}

/* Convert efficiency to/from "US equivalent" (mpg for gas, mi/kWh for EV). */
function effToUS(v, t) {
  v = num(v); if (!v) return 0;
  return t === "mpg_uk" ? v / (IMP_GAL / GAL) : t === "l100" ? 235.214583 / v : t === "kwh100" ? 62.1371192 / v : v;
}
function effFromUS(v, t) {
  v = num(v); if (!v) return 0;
  return t === "mpg_uk" ? v * (IMP_GAL / GAL) : t === "l100" ? 235.214583 / v : t === "kwh100" ? 62.1371192 / v : v;
}

/* Vehicle running cost per distance unit (fuel/power + upkeep), in the user's currency. */
function costPerUnit(s) {
  const t = effType(s), g = num(s.gas), e = num(s.eff), w = num(s.wear);
  if (t === "none" || !e) return w;
  if (t === "mpg_us" || t === "mikwh") return g / e + w;
  if (t === "mpg_uk") return g * IMP_GAL / e + w;
  return g * e / 100 + w; // l100, kwh100
}

function defaultsFor(countryKey, vehicleKey) {
  const c = COUNTRIES[countryKey] || COUNTRIES.US, v = VEHICLES[vehicleKey] || VEHICLES.car;
  const km = c.unit === "km", d = km ? KM : 1;
  const s = {
    country: COUNTRIES[countryKey] ? countryKey : "US", vehicle: VEHICLES[vehicleKey] ? vehicleKey : "car",
    cur: c.cur, unit: c.unit, uk: c.uk ? 1 : 0, fuel: v.fuel,
    goal: c.goal, hr: c.hr, good: c.good, bad: floorFor(c.good), minPay: c.minPay, pick: UNITS[c.unit].pick,
    gas: v.fuel === "ev" ? c.elec : v.fuel === "none" ? 0 : c.gas, eff: 0,
    wear: r3(v.wear * c.fx / d), pace: r2(v.pace / d),
    tax: c.tax, irs: c.rate, shop: 20, speak: 0, apps: c.apps.slice(), known: []
  };
  s.eff = r1(effFromUS(v.eff, effType(s)));
  return s;
}

/* Default "Pass Under" = 62.5% of "Take It At" ($2.00 → $1.25 per REAL mile, i.e. drive back included).
   A $7 / 4 mi offer looks like $1.75/mi in the delivery app but is $1.40/real mi in a busy area — that should
   be a MAYBE, not a PASS. Between the two lines, $/hr decides. */
function floorFor(good) { return r2(num(good) * 0.625); }

const MAX_APPS = 4;
function cleanApps(list) {
  const out = [];
  (Array.isArray(list) ? list : []).forEach(a => { a = String(a || "").trim().slice(0, 14); if (a && !out.includes(a) && out.length < MAX_APPS) out.push(a); });
  return out.length ? out : ["App 1"];
}

/* Apply only the vehicle part of a preset, keeping the user's goals/rules. */
function applyVehicle(s, vehicleKey) {
  const d = defaultsFor(s.country, vehicleKey), c = COUNTRIES[s.country] || COUNTRIES.US, v = VEHICLES[d.vehicle];
  const out = { ...s, vehicle: d.vehicle, fuel: v.fuel };
  const km = s.unit === "km", dist = km ? KM : 1;
  out.gas = v.fuel === "ev" ? c.elec : v.fuel === "none" ? 0 : (s.fuel === "gas" && v.fuel === "gas" ? s.gas : gasPriceFor(c, s));
  out.eff = r1(effFromUS(v.eff, effType(out)));
  out.wear = r3(v.wear * c.fx / dist);
  out.pace = r2(v.pace / dist);
  return out;
}
function gasPriceFor(c, s) {
  // Country price is quoted for its default unit; convert if the user switched mi/km.
  const want = effType({ ...s, fuel: "gas" }), have = c.unit === "km" ? "l100" : c.uk ? "mpg_uk" : "mpg_us";
  if (want === have) return c.gas;
  if (have === "mpg_us") return r2(c.gas / GAL);  // $/gal -> $/L
  if (want === "mpg_us") return r2(c.gas * GAL);  // $/L -> $/gal
  return c.gas;                                    // L <-> L
}

/* ---------- Time ---------- */
const hourOf = d => d.getHours() + d.getMinutes() / 60;
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function offPeak(d) {
  const h = hourOf(d), wd = d.getDay();
  if ((wd === 5 || wd === 6) && h >= 21 && h < 23) return false; // Fri/Sat late-night rush
  return h < 10.5 || (h >= 14 && h < 16.5) || h >= 22;
}
function rush(d) {
  const h = hourOf(d), wd = d.getDay();
  if (h >= 10.75 && h < 13.5) return ["Lunch Rush Now", 1];
  if (h >= 16.5 && h < 20.5) return ["Dinner Rush Now", 1];
  if ((wd === 5 || wd === 6) && h >= 21 && h < 23) return ["Late-Night Rush Now", 1];
  return [h < 10.75 ? "Next Rush: Lunch at 10:45 AM" : h < 16.5 ? "Next Rush: Dinner at 4:45 PM" : "Rushes: Lunch 10:45 AM · Dinner 4:45 PM", 0];
}

/* ---------- Areas & learning ---------- */
const band = (o, unit) => { const U = UNITS[unit] || UNITS.mi; return o <= U.busy ? 0 : o <= U.slow ? 1 : 2; };

function learnedWait(learn, key) {
  const a = (learn || {})[key] || [];
  return a.length >= 3 ? Math.round(a.reduce((t, x) => t + x, 0) / a.length) : null;
}
/* Distance from the drop-off back to the hot zone. Auto mode: offer distance minus the usual pickup leg. */
function outDist(area, d, s) { return area ? num(area.back) : Math.max(0, r1(num(d) - num(s.pick))); }
function areaKey(area, d, s) { return area ? area.id : "b" + band(outDist(null, d, s), s.unit); }
function baseKind(area, d, s) {
  if (area) return area.kind;
  const o = outDist(null, d, s), U = UNITS[s.unit] || UNITS.mi;
  return o <= U.hot ? "hot" : ["busy", "some", "dead"][band(o, s.unit)];
}
function kindOf(area, d, s, learn, op) {
  const b = baseKind(area, d, s);
  if (b === "hot") return "hot";
  const w = learnedWait(learn, areaKey(area, d, s));
  if (w !== null) return w <= 12 ? "busy" : w <= 25 ? "some" : "dead";
  if (op) return b === "busy" ? "some" : "dead";
  return b;
}
function emptyDist(kind, out, home, s) {
  if (home || kind === "hot") return 0;
  return kind === "busy" ? (UNITS[s.unit] || UNITS.mi).back : kind === "some" ? Math.round(out * 0.5) : Math.round(out);
}
function waitFor(kind, key, home, learn) {
  if (home) return 0;
  const w = learnedWait(learn, key);
  return kind === "busy" || kind === "some" ? (w !== null ? w : kind === "busy" ? 3 : 10) : 0;
}
/* Minutes the offer itself takes, plus the empty drive back, so learned waits don't count that drive twice. */
const tripMins = (d, s, empty, extra) => { const pace = num(s.pace) || 2.2; return Math.round(num(d) * pace + 6 + num(empty) * pace * PACE_EMPTY + num(extra)); };

/* After each "Took", the gap since the previous Took minus that delivery's time = observed wait in that area. */
function learnFrom(learn, prev, now) {
  if (!(prev && prev.k && prev.kd !== "hot" && !prev.home && prev.t)) return false;
  const g = (now - prev.t) / 6e4 - (prev.dm || 0);
  if (!(g >= 0 && g < 90)) return false;
  const a = learn[prev.k] = learn[prev.k] || [];
  a.push(Math.round(g)); if (a.length > 10) a.shift();
  return true;
}

/* ---------- Verdict ---------- */
function verdict(p, d, empty, wait, s, extra) {
  const pace = num(s.pace) || 2.2;
  const real = p / (d + empty), keep = p - (d + empty) * costPerUnit(s);
  const mins = d * pace + 6 + empty * pace * PACE_EMPTY + wait + num(extra), hr = p / (mins / 60);
  /* Three zones by real $/unit:
     ≥ good            → TAKE IT if $/hr meets the target, else MAYBE
     between bad–good  → TAKE IT if $/hr ≥ 1.2× target (great hourly makes up for it), MAYBE if ≥ target, else MAYBE
     < bad             → PASS, unless $/hr ≥ 1.2× target → MAYBE
     Under minimum pay is always PASS. */
  let w, c;
  const great = hr >= s.hr * 1.2;
  if (p < s.minPay) { w = "PASS"; c = "stop"; }
  else if (real < Math.min(s.bad, s.good)) { if (great) { w = "MAYBE"; c = "may"; } else { w = "PASS"; c = "stop"; } }
  else if (hr < s.hr) { w = "MAYBE"; c = "may"; }
  else if (real >= s.good || great) { w = "TAKE IT"; c = "go"; }
  else { w = "MAYBE"; c = "may"; }
  return { w, c, real, keep, mins, hr, great };
}

/* Everything the Offer screen needs from pay + distance + chosen drop-off. */
function analyze({ p, d, area, home, s, learn, op, shop }) {
  const kind = kindOf(area, d, s, learn, op), out = outDist(area, d, s), key = areaKey(area, d, s);
  const empty = emptyDist(kind, out, home, s), wait = waitFor(kind, key, home, learn);
  const extra = shop ? num(s.shop) : 0; // shopping time for Instacart-style orders
  const res = { kind, out, key, base: baseKind(area, d, s), empty, wait, extra, learned: learnedWait(learn, key) !== null };
  if (!p || !d) return res;
  return { ...res, ...verdict(p, d, empty, wait, s, extra) };
}

/* ---------- Starter pack: Reading / Berks County, PA (approx. road miles back to the nearest hot zone) ---------- */
const READING_PA = [["Wyomissing / Paper Mill Rd",0,"hot"],["Muhlenberg / N 5th St Hwy",0,"hot"],["Exeter / Perkiomen Ave",0,"hot"],
  ["Reading city",2,"busy"],["West Lawn",2,"busy"],["Temple",2,"busy"],["Mount Penn",3,"busy"],["Sinking Spring",3,"busy"],["Shillington",4,"busy"],
  ["Birdsboro",5,"some"],["Mohnton",6,"some"],["Leesport",6,"some"],["Wernersville",8,"some"],["Oley",9,"some"],["Kutztown",16,"some"],
  ["Fleetwood",10,"dead"],["Douglassville",10,"dead"],["Shoemakersville",11,"dead"],["Robesonia",11,"dead"],["Morgantown",14,"dead"],["Womelsdorf",14,"dead"],["Boyertown",15,"dead"],["Hamburg",16,"dead"]];
const STARTER_PACKS = { reading_pa: { name: "Reading, PA", unit: "mi", areas: READING_PA } };
function starterAreas(packKey, unit) {
  const p = STARTER_PACKS[packKey]; if (!p) return [];
  const f = p.unit === unit ? 1 : unit === "km" ? KM : 1 / KM;
  return p.areas.map((a, i) => ({ id: "r" + i, name: a[0], back: r1(a[1] * f), kind: a[2] }));
}
/* "Ends Near a Hot Zone": a far trip that finishes in some other busy area. Treated like a busy area
   (short drive back, short wait); its waits are learned under their own key "near". */
function nearHot(s) { return { id: "near", name: "Near a Hot Zone", back: (UNITS[s.unit] || UNITS.mi).back, kind: "busy" }; }
/* The answer if the trip ends near a hot zone — only when that would change the verdict. */
function altNear({ p, d, area, home, s, learn, op, shop }, main) {
  if (!p || !d || home || area || !main || main.kind === "hot" || main.kind === "busy") return null;
  const alt = analyze({ p, d, area: nearHot(s), home: false, s, learn, op, shop });
  return alt.w !== main.w ? alt : null;
}
const newId = () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- Areas from map data (OpenStreetMap) ----------
   Input: restaurants/fast food points and named places around the driver. No network here — app.js fetches.
   Hot zones = densest restaurant clusters. Towns get a distance back to the nearest hot zone and a type. */
const ROAD = 1.3; // straight-line → rough road distance
function kmBetween(a, b) {
  const R = 6371, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function mode(list) { const c = {}; let best = null; list.forEach(x => { if (!x) return; c[x] = (c[x] || 0) + 1; if (!best || c[x] > c[best]) best = x; }); return best && c[best] >= 3 ? best : null; }
function shortStreet(s) {
  return String(s).replace(/\bStreet\b/g, "St").replace(/\bRoad\b/g, "Rd").replace(/\bAvenue\b/g, "Ave").replace(/\bBoulevard\b/g, "Blvd")
    .replace(/\bHighway\b/g, "Hwy").replace(/\bDrive\b/g, "Dr").replace(/\bPike\b/g, "Pike").replace(/\bNorth\b/g, "N").replace(/\bSouth\b/g, "S")
    .replace(/\bEast\b/g, "E").replace(/\bWest\b/g, "W");
}
function areasFromMap({ food, places, unit, maxHot = 4, maxTowns = 30 }) {
  food = (food || []).filter(f => isFinite(f.lat) && isFinite(f.lon));
  places = (places || []).filter(p => p.name && isFinite(p.lat) && isFinite(p.lon));
  if (!food.length) return [];
  const toUnit = km => r1((unit === "km" ? km : km / KM) * ROAD);
  // 1. Grid cells about 1.2 km across; count restaurants per cell.
  const lat0 = food.reduce((t, f) => t + f.lat, 0) / food.length, step = 0.011, stepLon = step / Math.max(0.2, Math.cos(lat0 * Math.PI / 180));
  const cells = {};
  food.forEach(f => { const k = Math.floor(f.lat / step) + ":" + Math.floor(f.lon / stepLon); (cells[k] = cells[k] || []).push(f); });
  const ranked = Object.values(cells).sort((a, b) => b.length - a.length), top = ranked[0].length;
  // 2. Pick the densest cells as hot zones, at least 2.5 km apart.
  const hot = [];
  for (const c of ranked) {
    if (hot.length >= maxHot || c.length < Math.max(hot.length ? 6 : 1, top * 0.25)) break;
    const cLat = c.reduce((t, f) => t + f.lat, 0) / c.length, cLon = c.reduce((t, f) => t + f.lon, 0) / c.length;
    const center = { lat: cLat, lon: cLon };
    if (hot.some(h => kmBetween(h, center) < 2.5)) continue;
    const near = food.filter(f => kmBetween(f, center) < 1.2);
    const place = places.slice().sort((a, b) => kmBetween(a, center) - kmBetween(b, center))[0];
    const street = mode(near.map(f => f.street));
    const name = [place ? place.name : "Hot Zone", street ? shortStreet(street) : null].filter(Boolean).join(" / ");
    hot.push({ ...center, name, n: near.length });
  }
  // 3. Towns: distance back to the nearest hot zone; type from distance and how many restaurants are there.
  const U = UNITS[unit] || UNITS.mi, seen = new Set(hot.map(h => h.name.toLowerCase()));
  const towns = [];
  places.forEach(p => {
    const dKm = Math.min(...hot.map(h => kmBetween(h, p)));
    if (dKm < 1.5) return;                      // it's inside a hot zone
    const key = p.name.toLowerCase(); if (seen.has(key)) return; seen.add(key);
    const back = toUnit(dKm), b = band(back, unit), dense = food.filter(f => kmBetween(f, p) < 1.5).length;
    let kind = dense >= 10 ? (b === 0 ? "busy" : "some") : ["busy", "some", "dead"][b];
    if (kind === "dead" && p.type === "city") kind = "some"; // a city past the search circle still has its own orders
    towns.push({ name: p.name, back, kind });
  });
  towns.sort((a, b) => a.back - b.back);
  const maxBack = unit === "km" ? 40 : 25;
  return hot.map(h => ({ id: newId(), name: h.name.slice(0, 40), back: 0, kind: "hot" }))
    .concat(towns.filter(t => t.back <= maxBack).slice(0, maxTowns).map(t => ({ id: newId(), name: t.name.slice(0, 40), back: t.back, kind: t.kind })));
}
/* Add found areas to the driver's list without duplicating names they already have. */
function mergeAreas(have, found) {
  const names = new Set(have.map(a => a.name.trim().toLowerCase()));
  const add = found.filter(a => !names.has(a.name.trim().toLowerCase()));
  return { areas: have.concat(add), added: add };
}

/* ---------- State, migration, units ---------- */
function freshState() { return { ver: STATE_VER, set: null, shifts: [], active: null, learn: {}, areas: [], updated: 0 }; }
const pos = v => { v = +v; return isFinite(v) && v > 0 ? v : 0; };
const normShift = x => {
  const o = { d: String(x.d || ""), hrs: pos(x.hrs), e: pos(x.e != null ? x.e : (+x.dd || 0) + (+x.ue || 0) + (+x.ot || 0)), mi: pos(x.mi) };
  if (x.st) o.st = +x.st; if (x.en) o.en = +x.en; if (x.n != null) o.n = +x.n; if (x.ps != null) o.ps = +x.ps;
  if (pos(x.o0) && pos(x.o1) > pos(x.o0)) { o.o0 = pos(x.o0); o.o1 = pos(x.o1); } // odometer readings
  if (Array.isArray(x.off)) o.off = x.off.filter(a => Array.isArray(a)).map(a => a.length > 2 ? [+a[0] || 0, +a[1] || 0, String(a[2] || ""), +a[3] || 0] : [+a[0] || 0, +a[1] || 0]);
  return o;
};

/* Replace any non-number / negative setting with the default, and unknown choices with known ones. */
function cleanSet(o) {
  const country = COUNTRIES[o.country] ? o.country : "US", vehicle = VEHICLES[o.vehicle] ? o.vehicle : "car";
  const d = defaultsFor(country, vehicle), s = { ...o, country, vehicle };
  s.unit = UNITS[o.unit] ? o.unit : d.unit;
  s.fuel = ["gas", "ev", "none"].includes(o.fuel) ? o.fuel : d.fuel;
  let known = CURRENCIES; try { if (Intl.supportedValuesOf) known = Intl.supportedValuesOf("currency"); } catch (e) {}
  if (!known.includes(o.cur)) s.cur = d.cur;
  for (const k in d) if (typeof d[k] === "number") { const v = +o[k]; s[k] = isFinite(v) && v >= 0 ? v : d[k]; }
  ["goal", "hr", "good", "pace"].forEach(k => { if (!(s[k] > 0)) s[k] = d[k] || 1; });
  if (s.tax > 100) s.tax = 100;
  if (s.shop > 240) s.shop = 240;
  s.known = cleanKnown(o.known);
  return s;
}

/* Accepts anything previously saved (current format, the old "Dash Copilot" prototype, or null). */
function migrate(raw) {
  if (!raw || typeof raw !== "object") return freshState();
  const S = { ...freshState(), ...raw };
  // Everything below is defensive: saved data or a pasted backup may be damaged or hand-edited.
  S.shifts = (Array.isArray(raw.shifts) ? raw.shifts : []).filter(x => x && typeof x === "object").map(normShift);
  S.learn = {};
  if (raw.learn && typeof raw.learn === "object") for (const k in raw.learn) {
    const a = Array.isArray(raw.learn[k]) ? raw.learn[k].map(Number).filter(x => isFinite(x) && x >= 0) : [];
    if (a.length) S.learn[k] = a.slice(-10);
  }
  S.areas = Array.isArray(raw.areas) ? raw.areas.filter(a => a && a.id).map(a => ({ id: String(a.id), name: String(a.name || "Area").slice(0, 40), back: pos(a.back), kind: ["hot", "busy", "some", "dead"].includes(a.kind) ? a.kind : "busy" })) : [];
  if (S.active && (typeof S.active !== "object" || !isFinite(+S.active.start) || +S.active.start <= 0)) S.active = null;
  if (S.active) {
    const fin = v => isFinite(+v) ? +v : 0;
    S.active = { ...S.active, start: +S.active.start, passes: pos(S.active.passes), adjE: fin(S.active.adjE), adjM: fin(S.active.adjM), o0: pos(S.active.o0), o1: pos(S.active.o1),
      offers: (Array.isArray(S.active.offers) ? S.active.offers : []).filter(o => o && typeof o === "object").map(o => ({ ...o, p: pos(o.p != null ? o.p : o.pay), mi: pos(o.mi) })) };
  }

  if (!raw.ver && raw.set) {
    // Old prototype: US, miles, gas SUV, hard-coded Reading, PA zones.
    const o = raw.set, d = defaultsFor("US", "suv");
    S.set = { ...d,
      goal: num(o.goal) || d.goal, hr: o.hr != null ? num(o.hr) : 25, good: o.r2 ? num(o.good) : 2, bad: o.r2 ? num(o.bad) : 2,
      minPay: o.minPay != null ? num(o.minPay) : d.minPay, pick: o.pick != null ? num(o.pick) : 1.5,
      gas: o.gas != null ? num(o.gas) : d.gas, eff: num(o.mpg) || d.eff, wear: o.wear != null ? num(o.wear) : 0.12, pace: 2.2,
      tax: o.tax != null ? num(o.tax) : 25, irs: o.irs != null ? num(o.irs) : 0.725, speak: o.speak ? 1 : 0,
      apps: [o.app1 || "DoorDash", o.app2 || "Uber"] };
    S.areas = starterAreas("reading_pa", "mi");
    // Learning keys were zone indexes ("3") -> now area ids ("r3"). Band keys ("b1") are unchanged.
    const L = {}; for (const k in S.learn) { if (/^\d+$/.test(k)) { if (o.r3) L["r" + k] = S.learn[k]; } else L[k] = S.learn[k]; }
    S.learn = L;
    if (S.active) S.active.offers = S.active.offers.map(x => {
      const y = { ...x, p: x.p != null ? +x.p : +x.pay || 0, mi: +x.mi || 0 };
      y.z = typeof x.z === "number" && x.z >= 0 ? "r" + x.z : null;
      if (/^\d+$/.test(String(x.k || ""))) y.k = "r" + x.k;
      return y;
    });
  } else if (S.set) {
    const d = defaultsFor(S.set.country, S.set.vehicle), o = { ...S.set };
    if (!Array.isArray(o.apps)) o.apps = [o.app1, o.app2].filter(Boolean); // v2 had exactly two app names
    S.set = { ...d, ...o };
  }
  if (S.set) S.set = cleanSet(S.set);
  if (S.set) {
    // v3: "Pass Under" used to equal "Take It At" (a hard $2/mi cut-off). Give it a sensible floor so
    // e.g. a $1.75/mi offer is a MAYBE or TAKE IT (depending on $/hr) instead of a PASS.
    if ((raw.ver || 0) < 3 && num(S.set.bad) >= num(S.set.good)) S.set.bad = floorFor(S.set.good);
    S.set.apps = cleanApps(S.set.apps);
    delete S.set.app1; delete S.set.app2;
  }
  S.ver = STATE_VER;
  return S;
}

/* Switch every stored distance and per-distance value between miles and km. */
function convertUnits(S, to) {
  const s = S.set; if (!s || s.unit === to || !UNITS[to]) return S;
  const f = to === "km" ? KM : 1 / KM;            // distance multiplier
  const t0 = effType(s), ns = { ...s, unit: to }, t1 = effType(ns);
  ["good", "bad", "wear", "irs"].forEach(k => ns[k] = r3(num(s[k]) / f));
  ns.pick = r1(num(s.pick) * f); ns.pace = r2(num(s.pace) / f);
  ns.eff = r1(effFromUS(effToUS(s.eff, t0), t1));
  if (t0 === "mpg_us" && t1 === "l100") ns.gas = r3(num(s.gas) / GAL);
  else if (t0 === "l100" && t1 === "mpg_us") ns.gas = r2(num(s.gas) * GAL);
  return { ...S, set: ns,
    areas: S.areas.map(a => ({ ...a, back: r1(a.back * f) })),
    shifts: S.shifts.map(x => ({ ...x, mi: r1(x.mi * f), ...(x.o0 ? { o0: r1(x.o0 * f), o1: r1(x.o1 * f) } : {}), ...(x.off ? { off: x.off.map(o => o.length > 2 ? [o[0], o[1], o[2], r1(o[3] * f)] : o) } : {}) })),
    active: S.active ? { ...S.active, adjM: r1(num(S.active.adjM) * f), o0: r1(num(S.active.o0) * f), o1: r1(num(S.active.o1) * f), offers: S.active.offers.map(o => ({ ...o, mi: r1(num(o.mi) * f) })) } : null };
}

function exportState(S) { return JSON.stringify({ app: "takeit", ...S }); }
function importState(text) {
  let raw; try { raw = JSON.parse(String(text).trim()); } catch (e) { throw new Error("Not a Offer Check backup"); }
  if (!raw || typeof raw !== "object" || !raw.set || !Array.isArray(raw.shifts)) throw new Error("Not a Offer Check backup");
  delete raw.app;
  return migrate(raw);
}

/* ---------- Insights from past shifts ---------- */
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Late Night runs past midnight (21:00–04:00); a shift crossing midnight is not "Morning".
const SLOTS = [["Morning", 4, 10.5], ["Lunch", 10.5, 14], ["Afternoon", 14, 16.5], ["Dinner", 16.5, 21], ["Late Night", 21, 28]];
const slotOf = h => SLOTS.findIndex(x => (h < 4 ? h + 24 : h) >= x[1] && (h < 4 ? h + 24 : h) < x[2]);

function insights(shifts) {
  const L = shifts.filter(s => s.hrs > 0 && /^\d{4}-\d\d-\d\d$/.test(s.d));
  const day = DAYS.map(() => ({ e: 0, h: 0, n: 0 }));
  L.forEach(s => { const [y, mo, dd] = s.d.split("-").map(Number), x = day[new Date(y, mo - 1, dd).getDay()]; x.e += s.e; x.h += s.hrs; x.n++; });
  const days = day.map((x, i) => ({ name: DAYS[i], hr: x.h ? x.e / x.h : 0, n: x.n, h: x.h })).filter(x => x.n);
  const bestDay = days.length ? days.reduce((a, b) => b.hr > a.hr ? b : a) : null;

  // Time of day: split each timed shift into 15-minute steps, credit each taken offer to its slot.
  const sl = SLOTS.map(() => ({ e: 0, h: 0 }));
  L.forEach(s => {
    if (!s.st || !s.en || s.en <= s.st || !s.off) return;
    for (let t = s.st; t < s.en; t += 9e5) { const i = slotOf(hourOf(new Date(t))); sl[i].h += Math.min(9e5, s.en - t) / 36e5; }
    s.off.forEach(([t, p]) => { const i = slotOf(hourOf(new Date(t))); if (i >= 0) sl[i].e += p; });
  });
  const times = sl.map((x, i) => ({ name: SLOTS[i][0], hr: x.h ? x.e / x.h : 0, h: x.h })).filter(x => x.h >= 0.5);
  const bestTime = times.length ? times.reduce((a, b) => b.hr > a.hr ? b : a) : null;

  const counted = L.filter(s => s.n != null);
  const took = counted.reduce((t, s) => t + s.n, 0), passed = counted.reduce((t, s) => t + (s.ps || 0), 0);
  // By app: orders, average pay and pay per distance (offers logged since v3 carry app + distance).
  // Not $/hr: when multi-apping the same hour earns from several apps, so hours can't be split fairly.
  const ap = {};
  L.forEach(s => (s.off || []).forEach(o => { if (!o[2]) return; const x = ap[o[2]] = ap[o[2]] || { n: 0, e: 0, d: 0 }; x.n++; x.e += o[1]; x.d += o[3] || 0; }));
  const apps = Object.keys(ap).map(k => ({ name: k, n: ap[k].n, avg: ap[k].e / ap[k].n, perDist: ap[k].d ? ap[k].e / ap[k].d : 0, e: ap[k].e }))
    .sort((a, b) => b.e - a.e);
  return { n: L.length, days, bestDay, times, bestTime, took, passed, passRate: took + passed ? passed / (took + passed) : null, apps };
}

/* Today's apps → shopping time: "all" (every app shops, always add it), "none", or "mixed" (driver flags the offer). */
function shopMode(apps) { const n = (apps || []).filter(isShop).length; return !n ? "none" : n === (apps || []).length ? "all" : "mixed"; }
// Apps the driver has used before, so the Today's Apps picker can offer them again.
function cleanKnown(list) { const out = []; (Array.isArray(list) ? list : []).forEach(a => { a = String(a || "").trim().slice(0, 14); if (a && !out.includes(a) && out.length < 20) out.push(a); }); return out; }

/* ---------- Taxes (rough estimates, not tax advice) ---------- */
// One year's totals: mileage deduction = distance × rate; set aside = tax % of what's left after it.
function taxYear(shifts, s, year) {
  const L = shifts.filter(x => String(x.d).startsWith(String(year)));
  const e = L.reduce((t, x) => t + x.e, 0), h = L.reduce((t, x) => t + x.hrs, 0), d = L.reduce((t, x) => t + x.mi, 0);
  const ded = d * num(s.irs), profit = Math.max(0, e - ded);
  return { year: +year, n: L.length, e, h, d, ded, profit, save: profit * num(s.tax) / 100 };
}
// US estimated-tax due dates (Apr 15, Jun 15, Sep 15, Jan 15; a weekend date moves to Monday). Other countries: null.
function nextTaxDue(country, date) {
  if (country !== "US") return null;
  const y = date.getFullYear(), today = new Date(y, date.getMonth(), date.getDate());
  const list = [[y, 0], [y, 3], [y, 5], [y, 8], [y + 1, 0]].map(([yy, mo]) => {
    const d = new Date(yy, mo, 15), wd = d.getDay();
    if (wd === 6) d.setDate(17); else if (wd === 0) d.setDate(16);
    return d;
  });
  return list.find(d => d >= today);
}
// Live shift totals: logged offers plus the driver's own corrections; odometer readings win for distance.
function shiftEarn(a) { return Math.max(0, a.offers.reduce((t, o) => t + o.p, 0) + (+a.adjE || 0)); }
function shiftDist(a) {
  if (a.o0 > 0 && a.o1 > a.o0) return r1(a.o1 - a.o0);
  return Math.max(0, r1(a.offers.reduce((t, o) => t + o.mi, 0) + (+a.adjM || 0)));
}

/* ---------- Formatting ---------- */
const fmtCache = {};
function money(x, cur, dp) {
  const k = cur + dp;
  try { fmtCache[k] = fmtCache[k] || new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: dp, maximumFractionDigits: dp }); return fmtCache[k].format(dp ? x : Math.round(x)); }
  catch (e) { return "$" + (dp ? x.toFixed(dp) : Math.round(x).toLocaleString()); }
}
function symbol(cur) {
  try { const p = new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", currencyDisplay: "narrowSymbol" }).formatToParts(1).find(x => x.type === "currency"); return p ? p.value : "$"; }
  catch (e) { return "$"; }
}

const TK = { KM, GAL, STATE_VER, COUNTRIES, CURRENCIES, APPS, VEHICLES, EFF, UNITS, STARTER_PACKS, DAYS, SLOTS,
  effType, effToUS, effFromUS, costPerUnit, defaultsFor, applyVehicle, offPeak, rush, band, learnedWait, outDist, areaKey,
  baseKind, kindOf, emptyDist, ymd, hourOf, waitFor, tripMins, learnFrom, verdict, analyze, starterAreas, newId, kmBetween, areasFromMap, mergeAreas, freshState, migrate,
  convertUnits, exportState, importState, cleanSet, insights, money, symbol, num, r1, r2, floorFor, cleanApps, MAX_APPS, nearHot, altNear, taxYear, nextTaxDue, shiftEarn, shiftDist, isShop, SHOP_APPS, shopMode, cleanKnown, appsFor, APPS_BY_COUNTRY };
if (typeof module !== "undefined" && module.exports) module.exports = TK; else root.TK = TK;
})(typeof self !== "undefined" ? self : this);
