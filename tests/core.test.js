/* Unit tests for js/core.js. Run in a browser via tests/index.html, or `node tests/run-node.js`. */
(function (root) {
const T = typeof module !== "undefined" && module.exports ? require("../js/core.js") : root.TK;
const results = [];
function test(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, err: e.message }); } }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || ""} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol ?? 0.01))) throw new Error(`${msg || ""} expected ≈${b}, got ${a}`); }

// The owner's rules from the prototype: $2 per real mile, $25/hr, $7 minimum, 1.5 mi to restaurant, car pace 2.2 min/mi.
const OWNER = { ...T.defaultsFor("US", "suv"), good: 2, bad: 2, hr: 25, minPay: 7, pick: 1.5, pace: 2.2 };
const run = (o) => T.analyze({ area: null, home: false, s: OWNER, learn: {}, op: false, ...o });

test("TAKE IT: $10 for 4 mi, busy area (matches prototype math)", () => {
  const A = run({ p: 10, d: 4 });
  eq(A.kind, "busy"); eq(A.empty, 1); eq(A.wait, 3);
  near(A.real, 2); near(A.mins, 19.5); near(A.hr, 30.77); eq(A.w, "TAKE IT");
});
test("PASS: under minimum pay", () => eq(run({ p: 6, d: 1 }).w, "PASS"));
test("PASS: slow area, low $/real mile", () => {
  const A = run({ p: 8, d: 6 });
  eq(A.kind, "some"); eq(A.empty, 2); eq(A.wait, 10); near(A.real, 1); eq(A.w, "PASS");
});
test("MAYBE: low $/mi but $/hr ≥ 1.2× target", () => { const A = run({ p: 12, d: 7, home: true }); eq(A.empty, 0); near(A.hr, 33.64); eq(A.w, "MAYBE"); });
test("MAYBE: good $/mi but under $/hr target", () => {
  const A = T.analyze({ p: 4, d: 2, area: null, home: true, s: { ...OWNER, minPay: 0 }, learn: {}, op: false });
  near(A.hr, 23.08); eq(A.w, "MAYBE");
});
test("Auto mode: drop-off within 1 mi of the hot zone counts as hot", () => { const A = run({ p: 10, d: 2.5 }); eq(A.kind, "hot"); eq(A.empty, 0); });
test("Dead zone: drive all the way back", () => {
  const A = T.analyze({ p: 20, d: 12, area: { id: "x", name: "Far", back: 14, kind: "dead" }, home: false, s: OWNER, learn: {}, op: false });
  eq(A.empty, 14); eq(A.wait, 0); eq(A.key, "x");
});
test("Off-peak shifts one step slower", () => { const A = run({ p: 10, d: 4, op: true }); eq(A.kind, "some"); eq(A.empty, 1); eq(A.wait, 10); });
test("Learned wait (3+ samples) overrides the band", () => {
  const A = run({ p: 10, d: 4, learn: { b0: [30, 30, 30] } }); eq(A.kind, "dead"); eq(A.empty, 3); eq(A.learned, true);
  eq(run({ p: 10, d: 4, learn: { b0: [30, 30] } }).kind, "busy");
});
test("learnFrom records gap minus delivery time", () => {
  const L = {};
  eq(T.learnFrom(L, { k: "r5", kd: "busy", t: 1, dm: 20 }, 1 + 35 * 6e4), true); eq(L.r5, [15]);
  eq(T.learnFrom(L, { k: "r1", kd: "hot", t: 1, dm: 20 }, 1 + 35 * 6e4), false);
  eq(T.learnFrom(L, { k: "r5", kd: "busy", t: 1, dm: 0 }, 1 + 120 * 6e4), false);
  eq(T.learnFrom(L, { k: "r5", kd: "busy", t: 1, dm: 0, home: true }, 1 + 10 * 6e4), false);
  const M = { a: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }; T.learnFrom(M, { k: "a", kd: "busy", t: 1, dm: 0 }, 1 + 9 * 6e4); eq(M.a.length, 10); eq(M.a[9], 9);
});
test("Vehicle cost per distance, every efficiency type", () => {
  near(T.costPerUnit({ unit: "mi", fuel: "gas", gas: 3.30, eff: 19, wear: 0.12 }), 0.2937, 0.001);
  near(T.costPerUnit({ unit: "mi", uk: 1, fuel: "gas", gas: 1.40, eff: 40, wear: 0.1 }), 0.2591, 0.001);
  near(T.costPerUnit({ unit: "km", fuel: "gas", gas: 1.55, eff: 8, wear: 0.1 }), 0.224, 0.001);
  near(T.costPerUnit({ unit: "mi", fuel: "ev", gas: 0.17, eff: 3.5, wear: 0.08 }), 0.1286, 0.001);
  near(T.costPerUnit({ unit: "km", fuel: "ev", gas: 0.3, eff: 18, wear: 0.08 }), 0.134, 0.001);
  near(T.costPerUnit({ unit: "km", fuel: "none", gas: 0, eff: 0, wear: 0.03 }), 0.03, 0.0001);
});
test("Country + vehicle defaults (Canada, car → km, L/100 km)", () => {
  const s = T.defaultsFor("CA", "car");
  eq(s.unit, "km"); eq(s.cur, "CAD"); eq(T.effType(s), "l100"); near(s.eff, 8.4, 0.05); near(s.pace, 1.37, 0.001); near(s.wear, 0.102, 0.001); eq(s.pick, 2.5);
});
test("Every country × vehicle gives usable settings", () => {
  for (const c in T.COUNTRIES) for (const v in T.VEHICLES) {
    const s = T.defaultsFor(c, v), cost = T.costPerUnit(s);
    if (!(cost > 0 && isFinite(cost) && s.pace > 0 && s.good > 0 && s.bad < s.good && s.apps.length >= 1)) throw new Error(`${c}/${v} bad: ${JSON.stringify(s)}`);
  }
});
test("km bands scale (busy ≤5, slow ≤13)", () => { eq(T.band(4, "km"), 0); eq(T.band(6, "km"), 1); eq(T.band(14, "km"), 2); eq(T.band(4, "mi"), 1); });
test("km user: $10 CAD for 6 km is TAKE IT", () => {
  const s = T.defaultsFor("CA", "car"), A = T.analyze({ p: 10, d: 6, area: null, home: false, s, learn: {}, op: false });
  eq(A.kind, "busy"); eq(A.empty, 2); near(A.real, 1.25); near(A.mins, 19.34, 0.02); eq(A.w, "TAKE IT");
});
test("applyVehicle switches to EV without touching goals", () => {
  const s = T.applyVehicle({ ...T.defaultsFor("US", "car"), goal: 999 }, "ev");
  eq(s.fuel, "ev"); eq(T.effType(s), "mikwh"); eq(s.eff, 3.5); eq(s.gas, 0.17); eq(s.goal, 999);
});
test("Miles → km → miles round trip", () => {
  const S0 = { ...T.freshState(), set: T.defaultsFor("US", "suv"), areas: [{ id: "a", name: "X", back: 10, kind: "dead" }], shifts: [{ d: "2026-01-01", hrs: 2, e: 50, mi: 30 }] };
  const K = T.convertUnits(S0, "km");
  eq(K.set.unit, "km"); eq(T.effType(K.set), "l100"); near(K.set.good, 1.243, 0.001); near(K.areas[0].back, 16.1, 0.01); near(K.shifts[0].mi, 48.3, 0.01);
  near(K.set.gas, 0.872, 0.001); near(K.set.eff, 12.4, 0.05);
  near(T.costPerUnit(K.set) * T.KM, T.costPerUnit(S0.set), 0.01, "same cost per mile");
  const M = T.convertUnits(K, "mi");
  near(M.set.good, 2, 0.01); near(M.areas[0].back, 10, 0.05); near(M.shifts[0].mi, 30, 0.1); near(M.set.eff, 19, 0.1); eq(M.set.gas, 3.3);
});
test("Migrates the owner's prototype data", () => {
  const raw = { set: { gas: 3.5, mpg: 17, r2: 1, r3: 1, good: 2, bad: 1.8, hr: 25, app1: "DoorDash", app2: "Uber", speak: 1 },
    shifts: [{ d: "2026-05-01", hrs: 3, dd: 40, ue: 20, mi: 30 }], learn: { "3": [5, 6, 7], b1: [20, 20, 20] },
    active: { start: 1, offers: [{ p: 9, mi: 4, z: 3, k: "3", t: 1 }, { pay: 8, mi: 2, z: -1, k: "b0", t: 2 }] } };
  const S = T.migrate(raw);
  eq(S.ver, 3); eq(S.set.unit, "mi"); eq(S.set.cur, "USD"); eq(S.set.eff, 17); eq(S.set.gas, 3.5); eq(S.set.bad, 1.8); eq(S.set.speak, 1); eq(S.set.apps, ["DoorDash", "Uber"]); eq(S.set.app1, undefined);
  eq(S.areas.length, 23); eq(S.areas[3].name, "Reading city"); eq(S.areas[3].id, "r3");
  eq(S.learn.r3, [5, 6, 7]); eq(S.learn["3"], undefined); eq(S.learn.b1, [20, 20, 20]);
  eq(S.shifts[0].e, 60); eq(S.active.offers[0].z, "r3"); eq(S.active.offers[0].k, "r3"); eq(S.active.offers[1].z, null); eq(S.active.offers[1].p, 8);
  near(T.costPerUnit(S.set), 3.5 / 17 + 0.12, 0.0001);
});
test("Old learning without r3 flag is dropped (stale zone indexes)", () => {
  const S = T.migrate({ set: { r2: 1, good: 2, bad: 2 }, shifts: [], learn: { "3": [5, 6, 7], b0: [4, 4, 4] } });
  eq(S.learn.r3, undefined); eq(S.learn.b0, [4, 4, 4]);
});
test("Fresh start needs setup", () => { const S = T.migrate(null); eq(S.set, null); eq(S.areas, []); });
test("Backup export → import round trip, rejects junk", () => {
  const S = { ...T.freshState(), set: T.defaultsFor("UK", "scooter"), shifts: [{ d: "2026-02-02", hrs: 1, e: 20, mi: 9 }], areas: T.starterAreas("reading_pa", "mi") };
  const back = T.importState(T.exportState(S));
  eq(back.set, S.set); eq(back.shifts, S.shifts); eq(back.areas.length, 23); eq(back.app, undefined);
  let threw = 0; try { T.importState("hello"); } catch (e) { threw++; } try { T.importState('{"a":1}'); } catch (e) { threw++; } eq(threw, 2);
});
test("Starter pack converts to km", () => { const A = T.starterAreas("reading_pa", "km"); eq(A.find(a => a.name === "Hamburg").back, 25.7); });
test("Insights: best day, best time, pass rate", () => {
  const t = (h, mi) => new Date(2026, 10, 20, h, mi || 0).getTime();
  const I = T.insights([
    { d: "2026-11-20", hrs: 2, e: 50, mi: 20, st: t(17), en: t(19), n: 2, ps: 1, off: [[t(17, 30), 20], [t(18, 30), 30]] }, // Friday
    { d: "2026-11-21", hrs: 2, e: 40, mi: 20, n: 3, ps: 5 },  // Saturday
    { d: "2026-11-23", hrs: 3, e: 60, mi: 20 },               // Monday, no counts
    { d: "bad", hrs: 1, e: 999, mi: 0 }
  ]);
  eq(I.n, 3); eq(I.bestDay.name, "Friday"); near(I.bestDay.hr, 25);
  eq(I.bestTime.name, "Dinner"); near(I.bestTime.hr, 25);
  eq(I.took, 5); eq(I.passed, 6); near(I.passRate, 6 / 11);
});
test("Money formatting uses the currency", () => {
  const usd = T.money(12.5, "USD", 2), gbp = T.money(12.5, "GBP", 2);
  if (!/12\.50/.test(usd) || !usd.includes("$")) throw new Error(usd);
  if (!gbp.includes("£")) throw new Error(gbp);
  eq(T.symbol("EUR"), "€");
});

// ---- v3: fairer $/mi rule, 1–4 apps, per-app insights ----
const US = { ...T.defaultsFor("US", "suv"), pace: 2.2 }; // good $2, pass under $1.50, $25/hr, $7 min
const us = o => T.analyze({ area: null, home: true, s: US, learn: {}, op: false, ...o });
test("Defaults: Pass Under is 62.5% of Take It At", () => { eq(US.good, 2); eq(US.bad, 1.25); eq(T.defaultsFor("CA", "car").bad, 0.78); });
test("$1.75/mi with great $/hr (≥1.2× target) is TAKE IT", () => { const A = us({ p: 14, d: 8 }); near(A.real, 1.75); near(A.hr, 35.59); eq(A.w, "TAKE IT"); });
test("$1.75/mi with OK $/hr is MAYBE (not PASS)", () => { const A = us({ p: 7, d: 4 }); near(A.real, 1.75); near(A.hr, 28.38); eq(A.w, "MAYBE"); });
test("Under $1.25/real mi is still PASS", () => { const A = us({ p: 9, d: 8 }); near(A.real, 1.125); eq(A.w, "PASS"); });
test("$7 for 4 mi in a busy area ($1.75/mi offer, $1.40/real mi) is MAYBE", () => {
  const A = T.analyze({ p: 7, d: 4, area: null, home: false, s: US, learn: {}, op: false }); eq(A.empty, 1); near(A.real, 1.4); eq(A.w, "MAYBE");
});
test("$2/mi and target $/hr is TAKE IT", () => eq(us({ p: 10, d: 5 }).w, "TAKE IT"));
test("Strict rule still possible (Pass Under = Take It At)", () => {
  eq(T.analyze({ p: 14, d: 8, area: null, home: true, s: { ...US, bad: 2 }, learn: {}, op: false }).w, "MAYBE");
});
test("v2 data: strict $2/$2 rule relaxed to $1.25 floor, app1/app2 → apps", () => {
  const S = T.migrate({ ver: 2, set: { ...T.defaultsFor("US", "car"), good: 2, bad: 2, apps: undefined, app1: "DoorDash", app2: "Grubhub" }, shifts: [], learn: {}, areas: [] });
  eq(S.set.bad, 1.25); eq(S.set.apps, ["DoorDash", "Grubhub"]); eq(S.set.app1, undefined);
  const K = T.migrate({ ver: 2, set: { ...T.defaultsFor("US", "car"), good: 2, bad: 1.8 }, shifts: [] }); eq(K.set.bad, 1.8);
  const N = T.migrate({ ver: 3, set: { ...T.defaultsFor("US", "car"), good: 2, bad: 2 }, shifts: [] }); eq(N.set.bad, 2, "v3 strict choice is kept");
});
test("cleanApps: trims, dedupes, max 4, never empty", () => {
  eq(T.cleanApps([" DoorDash ", "", "DoorDash", "Uber Eats", "Grubhub", "Instacart", "Shipt"]), ["DoorDash", "Uber Eats", "Grubhub", "Instacart"]);
  eq(T.cleanApps(["", " "]), ["App 1"]);
});
test("Insights by app: orders, average pay, pay per distance", () => {
  const sh = [1, 2, 3].map(i => ({ d: "2026-11-1" + i, hrs: 2, e: 40, mi: 20, off: [[1, 10, "DoorDash", 5], [2, 6, "Uber Eats", 4], [3, 8, "DoorDash", 3]] }));
  const I = T.insights(sh), dd = I.apps.find(a => a.name === "DoorDash");
  eq(I.apps[0].name, "DoorDash"); eq(dd.n, 6); near(dd.avg, 9); near(dd.perDist, 18 / 8); near(I.apps[1].perDist, 1.5);
  eq(T.insights([{ d: "2026-11-11", hrs: 1, e: 5, mi: 1, off: [[1, 5]] }]).apps, []);
});
test("Unit switch converts per-offer distance in saved shifts", () => {
  const S0 = { ...T.freshState(), set: T.defaultsFor("US", "car"), shifts: [{ d: "2026-01-01", hrs: 1, e: 10, mi: 10, off: [[1, 10, "DoorDash", 10], [2, 5]] }] };
  const K = T.convertUnits(S0, "km"); near(K.shifts[0].off[0][3], 16.1, 0.01); eq(K.shifts[0].off[1], [2, 5]);
});

// ---- Ends near another hot zone ----
test("Far trip ending near a hot zone: short drive back instead of the full way", () => {
  const o = { p: 30, d: 18, area: null, home: false, s: US, learn: {}, op: false };
  const main = T.analyze(o); eq(main.kind, "dead"); eq(main.empty, 17); eq(main.w, "PASS");
  const nA = T.analyze({ ...o, area: T.nearHot(US) }); eq(nA.empty, 1); eq(nA.wait, 3); eq(nA.key, "near"); eq(nA.w, "TAKE IT");
  const alt = T.altNear(o, main); eq(alt.w, "TAKE IT"); near(alt.hr, 35.79);
});
test("Second answer only when it changes the verdict, and not for busy/hot/home/picked areas", () => {
  const o = { p: 45, d: 12, area: null, home: false, s: US, learn: {}, op: false };
  eq(T.altNear(o, T.analyze(o)), null);                         // TAKE IT either way
  const b = { ...o, p: 10, d: 4 }; eq(T.altNear(b, T.analyze(b)), null);   // already busy
  const h = { ...o, p: 30, d: 18, home: true }; eq(T.altNear(h, T.analyze(h)), null);
  const a = { ...o, p: 30, d: 18, area: { id: "x", name: "Far", back: 15, kind: "dead" } }; eq(T.altNear(a, T.analyze(a)), null);
  eq(T.nearHot(T.defaultsFor("CA", "car")).back, 2);
});

test("Shift crossing midnight counts as Late Night, not Morning", () => {
  const t = (d, h) => new Date(2026, 10, d, h).getTime();
  const sh = [20, 21, 22].map(d => ({ d: "2026-11-" + d, hrs: 3, e: 60, mi: 30, st: t(d, 22), en: t(d + 1, 1), off: [[t(d, 23), 30], [t(d + 1, 0) + 18e5, 30]] }));
  const I = T.insights(sh); eq(I.times.map(x => x.name), ["Late Night"]); near(I.bestTime.hr, 20);
});

test("Fri/Sat late-night rush is not off-peak; weeknight 10 pm is", () => {
  eq(T.offPeak(new Date(2026, 10, 27, 22, 0)), false);  // Friday
  eq(T.offPeak(new Date(2026, 10, 28, 21, 30)), false); // Saturday
  eq(T.offPeak(new Date(2026, 10, 25, 22, 0)), true);   // Wednesday
  eq(T.offPeak(new Date(2026, 10, 27, 23, 30)), true);  // Friday after the rush
});
test("Trip time for learning includes the empty drive back", () => {
  eq(T.tripMins(4, US), 15); eq(T.tripMins(4, US, 10), 32);
});
test("Dates are built as YYYY-MM-DD", () => { eq(T.ymd(new Date(2026, 0, 5, 23, 59)), "2026-01-05"); });

test("Damaged or hand-edited backups load safely", () => {
  const S = T.importState(JSON.stringify({ ver: 3, set: { ...T.defaultsFor("US", "car"), good: "abc", hr: "", eff: null, pace: "x", tax: 500, unit: "furlong", cur: "XYZ", country: "ZZ" },
    shifts: [null, "str", { d: "2026-11-01", hrs: "2", e: "x", mi: -5 }], learn: { b0: "abc", b1: { x: 1 }, b2: [1, "2", null, -4, 5] },
    areas: [{ id: "z", name: null, back: "-5", kind: "lol" }, { name: "noid" }], active: { offers: "x" } }));
  eq(S.set.good, 2); eq(S.set.hr, 25); eq(S.set.unit, "mi"); eq(S.set.cur, "USD"); eq(S.set.country, "US"); eq(S.set.tax, 100); near(S.set.pace, 2.2);
  eq(S.shifts.length, 1); eq(S.shifts[0].e, 0); eq(S.shifts[0].mi, 0); eq(S.shifts[0].hrs, 2);
  eq(Object.keys(S.learn), ["b2"]); eq(S.learn.b2, [1, 2, 0, 5]);
  eq(S.areas, [{ id: "z", name: "Area", back: 0, kind: "busy" }]); eq(S.active, null);
  const A = T.analyze({ p: 10, d: 4, area: null, home: false, s: S.set, learn: S.learn, op: false }); eq(A.w, "TAKE IT");
});
test("Active shift offers are cleaned, shift without a start is dropped", () => {
  const S = T.migrate({ ver: 3, set: T.defaultsFor("US", "car"), shifts: [], active: { start: 1000, offers: [null, { p: "9", mi: "3", t: 5 }] } });
  eq(S.active.offers.length, 1); eq(S.active.offers[0].p, 9); eq(S.active.offers[0].mi, 3);
});

// ---- Find Areas Near Me (map data → areas) ----
const fakeMap = () => {
  const food = [];
  for (let i = 0; i < 30; i++) food.push({ lat: 40.0 + (i % 6) * 0.0008, lon: -80.0 + Math.floor(i / 6) * 0.0008, street: i < 20 ? "Main Street" : "Oak Road" }); // big cluster A
  for (let i = 0; i < 12; i++) food.push({ lat: 40.05 + (i % 4) * 0.0008, lon: -80.0 + Math.floor(i / 4) * 0.0008 });                                       // cluster B, ~5.6 km north
  for (let i = 0; i < 3; i++) food.push({ lat: 40.15 + i * 0.0005, lon: -80.0 });                                                                            // a few in a far village
  const places = [{ name: "Alpha", lat: 40.0005, lon: -80.0 }, { name: "Beta", lat: 40.05, lon: -80.001 }, { name: "Gamma", lat: 40.02, lon: -80.0 },
    { name: "Delta", lat: 40.10, lon: -80.0 }, { name: "Far", lat: 40.15, lon: -80.0 }, { name: "Gamma", lat: 40.021, lon: -80.0 }];
  return { food, places };
};
test("Areas from map: densest clusters become named hot zones", () => {
  const A = T.areasFromMap({ ...fakeMap(), unit: "mi" }), hot = A.filter(a => a.kind === "hot");
  eq(hot.map(h => h.name), ["Alpha / Main St", "Beta"]); eq(hot.every(h => h.back === 0), true);
});
test("Areas from map: towns get distance back and a type", () => {
  const A = T.areasFromMap({ ...fakeMap(), unit: "mi" }), by = n => A.find(a => a.name === n);
  eq(by("Gamma").kind, "busy"); near(by("Gamma").back, 1.6, 0.15);
  eq(by("Delta").kind, "some"); near(by("Delta").back, 4.5, 0.2);
  eq(by("Far").kind, "dead"); near(by("Far").back, 9, 0.3);
  eq(A.filter(a => a.name === "Gamma").length, 1, "duplicate names dropped");
  eq(A.filter(a => a.kind !== "hot").map(a => a.name), ["Gamma", "Delta", "Far"], "sorted nearest first");
  eq(new Set(A.map(a => a.id)).size, A.length, "unique ids");
});
test("Areas from map: a far-away city is slow, not dead", () => {
  const m = fakeMap(); m.places.push({ name: "Bigtown", lat: 40.2, lon: -80.0, type: "city" });
  const A = T.areasFromMap({ ...m, unit: "mi" }); eq(A.find(a => a.name === "Bigtown").kind, "some"); eq(A.find(a => a.name === "Far").kind, "dead");
});
test("Areas from map: km units, nothing found, merge without duplicates", () => {
  const K = T.areasFromMap({ ...fakeMap(), unit: "km" }); near(K.find(a => a.name === "Delta").back, 7.3, 0.3);
  eq(T.areasFromMap({ food: [], places: fakeMap().places, unit: "mi" }), []);
  const m = T.mergeAreas([{ id: "x", name: "gamma ", back: 2, kind: "busy" }], T.areasFromMap({ ...fakeMap(), unit: "mi" }));
  eq(m.areas.filter(a => a.name.trim().toLowerCase() === "gamma").length, 1); eq(m.added.length, 4);
});

test("Taxes: deduction is distance × rate, set aside is % of what's left", () => {
  const s = { irs: 0.725, tax: 25 }, sh = [{ d: "2026-03-01", hrs: 5, e: 1000, mi: 400 }, { d: "2026-04-01", hrs: 5, e: 0, mi: 0 }, { d: "2025-12-30", hrs: 4, e: 500, mi: 100 }];
  const X = T.taxYear(sh, s, 2026); eq(X.n, 2); near(X.ded, 290, 0.001); near(X.profit, 710, 0.001); near(X.save, 177.5, 0.001);
  eq(T.taxYear([{ d: "2026-01-01", hrs: 1, e: 10, mi: 100 }], s, 2026).save, 0, "deduction bigger than earnings → nothing to save");
  eq(T.taxYear(sh, s, 2025).e, 500);
});
test("Taxes: next US due date, weekends move to Monday, other countries none", () => {
  const f = d => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  eq(f(T.nextTaxDue("US", new Date(2026, 10, 27))), "2027-1-15");
  eq(f(T.nextTaxDue("US", new Date(2026, 3, 15, 20))), "2026-4-15", "due today still counts");
  eq(f(T.nextTaxDue("US", new Date(2026, 3, 16))), "2026-6-15");
  eq(f(T.nextTaxDue("US", new Date(2027, 4, 1))), "2027-6-15");
  eq(f(T.nextTaxDue("US", new Date(2028, 0, 2))), "2028-1-17", "Jan 15 2028 is a Saturday → Monday");
});
test("Shift totals: corrections and odometer", () => {
  const a = { offers: [{ p: 10, mi: 5 }, { p: 8, mi: 4 }] };
  eq(T.shiftEarn(a), 18); eq(T.shiftDist(a), 9);
  a.adjE = 2.5; a.adjM = 3; eq(T.shiftEarn(a), 20.5); eq(T.shiftDist(a), 12);
  a.offers.push({ p: 5, mi: 2 }); eq(T.shiftEarn(a), 25.5, "corrections survive new offers"); eq(T.shiftDist(a), 14);
  a.o0 = 1000; a.o1 = 1040.4; eq(T.shiftDist(a), 40.4, "odometer wins");
  a.o1 = 900; eq(T.shiftDist(a), 14, "bad odometer ignored");
  eq(T.shiftDist({ offers: [], adjM: -5 }), 0);
});
test("Odometer and corrections survive save/load and unit switch", () => {
  const S0 = { ...T.freshState(), set: T.defaultsFor("US", "suv"), shifts: [{ d: "2026-01-01", hrs: 2, e: 30, mi: 20, o0: 100, o1: 120 }, { d: "2026-01-02", hrs: 2, e: 30, mi: 20, o0: 100, o1: 50 }],
    active: { start: Date.now(), offers: [], o0: 5000, o1: "junk", adjE: "x", adjM: 4 } };
  const S = T.migrate(JSON.parse(JSON.stringify(S0)));
  eq(S.shifts[0].o1, 120); eq(S.shifts[1].o0, undefined, "bad odometer pair dropped");
  eq(S.active.o0, 5000); eq(S.active.o1, 0); eq(S.active.adjE, 0); eq(S.active.adjM, 4);
  const K = T.convertUnits(S, "km"); near(K.shifts[0].o1, 193.1, 0.1); near(K.active.adjM, 6.4, 0.1);
});

test("Shopping apps: which apps shop, and today's mode", () => {
  eq(T.isShop("Instacart"), true); eq(T.isShop(" shipt "), true); eq(T.isShop("DoorDash"), false);
  eq(T.shopMode(["Instacart"]), "all"); eq(T.shopMode(["DoorDash", "Uber Eats"]), "none"); eq(T.shopMode(["DoorDash", "Instacart"]), "mixed");
});
test("Shopping time lowers $/hr and can change the verdict", () => {
  const s = T.defaultsFor("US", "car"), base = { p: 20, d: 6, area: null, home: false, s, learn: {}, op: false };
  const a = T.analyze(base), b = T.analyze({ ...base, shop: true });
  eq(a.extra, 0); eq(b.extra, 20); near(b.mins - a.mins, 20, 0.001); eq(b.hr < a.hr, true);
  eq(a.w, "TAKE IT"); eq(b.w !== "TAKE IT", true, "20 extra minutes should cost the TAKE IT");
  eq(T.tripMins(6, s, 1, 20) - T.tripMins(6, s, 1), 20);
});
test("Shopping time setting and known apps are cleaned", () => {
  const c = T.cleanSet({ ...T.defaultsFor("US", "car"), shop: "junk", known: ["Instacart", "", "Instacart", 5, "A very long app name here"] });
  eq(c.shop, 20); eq(c.known, ["Instacart", "5", "A very long ap"]);
  eq(T.cleanSet({ ...T.defaultsFor("US", "car"), shop: 999 }).shop, 240);
  const old = T.migrate({ ver: 3, set: { ...T.defaultsFor("US", "car"), shop: undefined }, shifts: [] });
  eq(old.set.shop, 20, "older saves get the default"); eq(old.set.known, []);
});

test("Today's Apps list fits the country", () => {
  eq(T.appsFor("US").includes("Menulog"), false); eq(T.appsFor("US").includes("Instacart"), true);
  eq(T.appsFor("UK").includes("Deliveroo"), true); eq(T.appsFor("XM").includes("Other"), false); eq(T.appsFor("XM").length > 8, true);
});
if (typeof module !== "undefined" && module.exports) module.exports = results; else root.TEST_RESULTS = results;
})(typeof self !== "undefined" ? self : this);
