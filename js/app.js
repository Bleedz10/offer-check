/* Offer Check UI. All math lives in core.js (global TK). */
(() => {
"use strict";
const T = window.TK;
const KEY = "takeit", OLD_KEY = "dashcopilot";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n = T.num;

/* ---------- State ---------- */
let S;
{ let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
  if (!raw) try { raw = JSON.parse(localStorage.getItem(OLD_KEY) || "null"); } catch (e) {} // owner's prototype data
  S = T.migrate(raw); }
let ref = null, tm = null;
function save() {
  S.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  if (ref) { clearTimeout(tm); tm = setTimeout(() => ref.set(JSON.parse(JSON.stringify(S))).catch(() => {}), 1000); }
}
const st = () => S.set;
const m = x => T.money(x, st().cur, 2), m0 = x => T.money(x, st().cur, 0), mm = x => m(x).replace(/\.00$/, "");
const U = () => st().unit, Y = () => T.symbol(st().cur);
const unitWord = () => T.UNITS[U()].word;
const distLabel = () => U() === "km" ? "km" : "Miles";

/* ---------- Offer ---------- */
let F = { p: "", mi: "", shop: false }, slot = "p", spT, zId = null, home = false, lastV = "";
$("pad").innerHTML = ["1","2","3","4","5","6","7","8","9",".","0","⌫"].map(k => `<button data-k="${k}">${k}</button>`).join("");
function setSlot(s) { slot = s; $("slP").classList.toggle("on", s === "p"); $("slM").classList.toggle("on", s === "mi"); }
function show() { $("vP").textContent = F.p ? Y() + F.p : Y() + "–"; $("vM").textContent = F.mi || "–"; }
function clear() { F = { p: "", mi: "", shop: false }; zId = null; home = false; setSlot("p"); show(); calc(); }
$("slP").onclick = () => { if (F.p && F.mi) clear(); else setSlot("p"); };
$("slM").onclick = () => setSlot("mi");
$("pad").addEventListener("click", e => {
  const b = e.target.closest("[data-k]"); if (!b) return; const k = b.dataset.k;
  if (k === "⌫") { if (!F[slot] && slot === "mi") setSlot("p"); F[slot] = F[slot].slice(0, -1); }
  else if (k === ".") { if (!F[slot].includes(".")) F[slot] = (F[slot] || "0") + "."; }
  else if (F[slot].length < 5 && !/\.\d\d$/.test(F[slot])) F[slot] += k;
  if (slot === "p" && /\.\d\d$/.test(F.p)) setSlot("mi");
  $("msg").textContent = ""; show(); calc();
});
function say(t) { try { if (st().speak && window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } } catch (e) {} }

const area = (id = zId) => id === "near" ? T.nearHot(st()) : id ? S.areas.find(a => a.id === id) || null : null;
const op = () => T.offPeak(new Date());
const shopMode = () => T.shopMode(st().apps);
const shopNow = () => shopMode() === "all" || (shopMode() === "mixed" && F.shop); // add shopping time to this offer?
const now = () => T.analyze({ p: n(F.p), d: n(F.mi), area: area(), home, s: st(), learn: S.learn, op: op(), shop: shopNow() });
const areaKind = a => T.kindOf(a, 0, st(), S.learn, op());
const GH = { hot: "Hot Zones", busy: "Busy", some: "Slow", dead: "Dead: Drive Back Empty" };

function zRender() {
  const u = U(), off = op();
  let h = `<div class="zb"><button data-z="">Auto<small>Guess From the ${u === "km" ? "km" : "Miles"}</small></button><button data-z="near">Ends Near a Hot Zone<small>Short Drive Back</small></button></div>`;
  if (!S.areas.length) h += `<p class="mute" style="margin-top:14px;text-align:left">No areas yet. Find them once and Offer Check will know which drop-offs mean a long drive back.</p><button id="zFind">Find Areas Near Me</button>`;
  h += ["hot", "busy", "some", "dead"].map(k => {
    const L = S.areas.filter(a => areaKind(a) === k); if (!L.length) return "";
    return `<div class="zg">${GH[k]}${k !== "hot" && off ? " · Off-Peak" : ""}</div><div class="zb">${L.map(a => { const w = T.learnedWait(S.learn, a.id);
      return `<button data-z="${esc(a.id)}">${esc(a.name)}<small>${a.back ? a.back + " " + u + " Back" : "Hot Zone"}${w !== null ? ` · ~${w} Min Wait` : ""}</small></button>`; }).join("")}</div>`;
  }).join("");
  $("zList").innerHTML = h;
}
function zLabel(A) { return home ? "Heading Home" : area() ? area().name : n(F.mi) ? `~${Math.round(A.out)} ${U()} Out` : "Drop-Off"; }
function chips(A, info) {
  $("chips").innerHTML = `<button class="chip ${!home && n(F.mi) > 0 && A.kind !== "hot" ? "out" : ""}" id="zBtn">${esc(zLabel(A))} ▾</button>`
    + (shopMode() === "mixed" ? `<button class="chip ${F.shop ? "" : "off"}" id="shopB">${F.shop ? "✓ Shopping Order" : "Shopping Order?"}</button>` : "") + info.map(x => `<span class="chip ${x[1] || ""}">${esc(x[0])}</span>`).join("");
}
$("chips").addEventListener("click", e => {
  if (e.target.closest("#zBtn")) { zRender(); $("sheet").hidden = false; }
  else if (e.target.closest("#shopB")) { F.shop = !F.shop; calc(); }
});
$("sheetX").onclick = () => { $("sheet").hidden = true; };
addEventListener("keydown", e => { if (e.key === "Escape") { $("sheet").hidden = true; $("apSheet").hidden = true; } });
$("sheet").addEventListener("click", e => {
  const b = e.target.closest("[data-z]");
  if (b) { zId = b.dataset.z || null; home = false; }
  else if (e.target.id === "zFind") { findNearMe().then(() => { if (!$("sheet").hidden) zRender(); }); return; }
  else if (e.target.id === "homeBtn") home = true;
  else if (e.target.id === "editAreas") { $("sheet").hidden = true; return; }
  else if (e.target !== $("sheet")) return;
  $("sheet").hidden = true; calc();
});

function calc() {
  if (!st()) return;
  const p = n(F.p), d = n(F.mi), sg = $("sign"), s = st(), A = now();
  sg.className = "sign"; $("valt").hidden = true;
  if (!p || !d) {
    $("vw").textContent = "READY"; $("vh").textContent = "";
    $("vy").textContent = p ? `Now Enter ${distLabel()}` : d ? "Now Enter Pay" : op() ? "Off-Peak · Be Picky" : s.bad < s.good ? `Aim for ${mm(s.good)}/${U()} · Pass Under ${mm(s.bad)}` : `${mm(s.good)} a ${unitWord()} or It's a Pass`;
    chips(A, []); return;
  }
  lastV = $("vw").textContent;
  $("vw").textContent = A.w; $("vh").textContent = `${m0(A.hr)}/hr`;
  $("vy").textContent = `${m(A.real)}/Real ${U()} (${m(p / d)} Offer) · Keep ${m(A.keep)}`;
  sg.classList.add(A.c);
  if (A.w !== lastV) try { if (navigator.vibrate) navigator.vibrate(A.c === "go" ? [60] : A.c === "stop" ? [40, 60, 40] : [30]); } catch (e) {}
  const KS = { busy: ["Busy Area", ""], some: ["Slow Area", "warn"], dead: ["Dead Zone", "bad"] }, info = [];
  if (A.c === "may" && A.hr < s.hr) info.push([`Under ${m0(s.hr)}/hr`, "warn"]);
  else if (A.c === "may") info.push([`Under ${mm(s.good)}/${U()}`, "warn"]);
  if (A.c === "go" && A.real < s.good) info.push([`Great ${Y()}/hr`, ""]);
  if (!home && A.kind !== "hot") info.push(KS[A.kind]);
  if (A.empty) info.push([`+${A.empty} ${U()} Back`, ""]);
  if (A.extra && shopMode() === "all") info.push([`+${Math.round(A.extra)} Min Shopping`, ""]);
  if (A.learned) info.push(["Learned", ""]);
  const alt = T.altNear({ p, d, area: area(), home, s, learn: S.learn, op: op(), shop: shopNow() }, A);
  if (alt) { $("valt").textContent = `If It Ends Near a Hot Zone: ${alt.w} · ${m0(alt.hr)}/hr`; $("valt").hidden = false; }
  chips(A, info); $("msg").textContent = "";
  clearTimeout(spT); spT = setTimeout(() => say(`${A.w}. About ${m0(A.hr)} an hour.`), 800);
}

function took(app) {
  const p = n(F.p);
  if (!p || !n(F.mi) || !S.active) { $("msg").textContent = !S.active ? "Start Your Shift First" : !p ? "Enter Pay First" : `Enter ${distLabel()} First`; if (S.active && p) setSlot("mi"); return; }
  const t = Date.now(), A = now(), offers = S.active.offers;
  const prev = offers[offers.length - 1], learnt = T.learnFrom(S.learn, prev, t);
  offers.push({ app, p, mi: n(F.mi) + A.empty, z: zId, k: A.key, kd: A.base, home, t, dm: T.tripMins(n(F.mi), st(), A.empty, T.isShop(app) ? st().shop : 0), ...(learnt ? { lk: prev.k } : {}) });
  save(); clear(); $("msg").textContent = `+${m(p)} Logged`; renderStat();
}
function passOffer() { if (S.active) { S.active.passes = (S.active.passes || 0) + 1; save(); } clear(); $("msg").textContent = ""; };
$("clrB").onclick = () => { clear(); $("msg").textContent = ""; };
function startShift() { S.active = { start: Date.now(), offers: [], passes: 0 }; save(); renderStat(); }
$("startB").onclick = startShift;
function renderStat() {
  const a = S.active, el = $("stat"); $("onB").hidden = !a; $("offB").hidden = !!a;
  $("appsL").hidden = !!a; $("appsL").textContent = appsText() + " ›";
  if (!a) { el.hidden = true; return; }
  const h = (Date.now() - a.start) / 36e5, t = T.shiftEarn(a);
  el.hidden = false; el.textContent = `${Math.floor(h)}h ${Math.floor(h % 1 * 60)}m · ${m(t)}${h > .25 ? " · " + m0(t / h) + "/hr" : ""}`;
}
setInterval(renderStat, 30000);
function appBtns() {
  const A = st().apps, el = $("onB");
  el.className = "acts n" + A.length;
  el.innerHTML = A.map((a, i) => `<button data-app="${i}" class="${i % 2 ? "alt" : ""}"><small>Accepted</small><b>${esc(a)}</b></button>`).join("") + `<button id="pass" class="ghost">Pass</button>`;
}
$("onB").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "pass") passOffer(); else if (b.dataset.app) took(st().apps[+b.dataset.app]);
});

/* ---------- Today's Apps ---------- */
function appsText() { return st().apps.join(" · "); }
function appsRender(msg) {
  const s = st(), all = [...new Set(s.apps.concat(s.known || [], T.APPS.filter(a => a !== "Other")))];
  $("apList").innerHTML = `<div class="pick">${all.map(a => `<button data-ap="${esc(a)}" class="${s.apps.includes(a) ? "on" : ""}">${esc(a)}${T.isShop(a) ? `<small>Shopping · +${Math.round(s.shop)} min per order</small>` : ""}</button>`).join("")}</div>
    <div class="cityRow" style="margin-top:12px"><input id="apNew" placeholder="Other app" maxlength="14" autocomplete="off" enterkeyhint="done"><button class="ghost" id="apAdd">Add</button></div>
    <p class="mute" id="apMsg" style="margin:10px 0 0;text-align:left">${msg || `Pick up to ${T.MAX_APPS}. Each gets its own Accepted button.`}</p>`;
}
function appsSet(list) {
  const s = st(); s.apps = T.cleanApps(list); s.known = T.cleanKnown(s.apps.concat(s.known || []));
  F.shop = false; save(); appBtns(); renderStat(); calc(); if (location.hash === "#today") today();
}
function appsOpen() { appsRender(); $("apSheet").hidden = false; }
document.addEventListener("click", e => { if (e.target.closest("#appsL, .appsPick")) appsOpen(); });
$("apX").onclick = () => { $("apSheet").hidden = true; };
$("apSheet").addEventListener("click", e => {
  if (e.target === $("apSheet")) { $("apSheet").hidden = true; return; }
  const b = e.target.closest("[data-ap]");
  if (b) {
    const a = b.dataset.ap, cur = st().apps.slice(), i = cur.indexOf(a);
    if (i >= 0) { if (cur.length === 1) return appsRender("Keep at least one app."); cur.splice(i, 1); }
    else { if (cur.length >= T.MAX_APPS) return appsRender(`Up to ${T.MAX_APPS} at a time. Untick one first.`); cur.push(a); }
    appsSet(cur); appsRender(); return;
  }
  if (e.target.id === "apAdd") apAdd();
});
$("apSheet").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "apNew") { e.preventDefault(); apAdd(); } });
function apAdd() {
  const v = $("apNew").value.trim().slice(0, 14); if (!v) return;
  const cur = st().apps.slice();
  if (cur.some(a => a.toLowerCase() === v.toLowerCase())) return appsRender();
  if (cur.length >= T.MAX_APPS) { st().known = T.cleanKnown([v].concat(st().known || [])); save(); return appsRender(`Added. Untick one to use it, up to ${T.MAX_APPS} at a time.`); }
  appsSet(cur.concat(v)); appsRender();
}

/* ---------- Shift ---------- */
const CLOCK = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>';
function today() {
  const a = S.active, b = $("todayBody"), s = st();
  if (!a) {
    const r = T.rush(new Date());
    b.innerHTML = `<div class="hero"><div class="icon">${CLOCK}</div><h2 style="margin:0">Ready to Go?</h2><div class="sub" style="color:${r[1] ? "var(--signhi)" : "var(--mute)"}">${r[0]}</div><button id="st" class="bigbtn">Start Shift</button></div>
    <div class="kp" style="margin-top:10px"><div style="grid-column:auto;background:var(--card);border:1px solid var(--line);color:var(--ink)"><span style="color:var(--mute)">Daily Goal</span><b style="font-size:30px">${m0(s.goal)}</b></div><div><span>Target</span><b>${m0(s.hr)}/hr</b></div></div><button class="editlink appsPick" type="button">Driving For ${esc(appsText())} ›</button><a class="editlink" href="#settings" style="margin-top:0">Edit Goals &amp; Settings</a>`;
    $("st").onclick = () => { startShift(); today(); }; return;
  }
  const lastO = a.offers[a.offers.length - 1], lastMs = lastO ? lastO.t + (lastO.dm || 0) * 6e4 : a.start, lastAt = new Date(lastMs);
  const stale = Date.now() - lastMs > 4 * 36e5; // nothing logged for 4+ hours
  const h = (Date.now() - a.start) / 36e5, t = T.shiftEarn(a), d = T.shiftDist(a), odo = a.o0 > 0 && a.o1 > a.o0, pct = s.goal > 0 ? Math.min(100, t / s.goal * 100) : 100;
  b.innerHTML = `<div class="hero live"><div class="sub">On Shift · ${T.rush(new Date())[0]}</div><div class="timer">${Math.floor(h)}:${String(Math.floor(h % 1 * 60)).padStart(2, "0")}</div>
  <div class="row3"><div><span>Earned</span><b>${m0(t)}</b></div><div><span>Per Hour</span><b>${h > .1 ? m0(t / h) : "–"}</b></div><div><span>Offers</span><b>${a.offers.length}</b></div></div>
  <div class="goal"><div class="gl"><a href="#settings" style="color:inherit">Goal ${m0(s.goal)} ✎</a><b>${t >= s.goal ? "Goal Reached!" : m0(s.goal - t) + " to Go"}</b></div><div class="bar"><i style="width:${pct}%"></i></div><small>${t < s.goal && h > .25 && t > 0 ? "About " + ((s.goal - t) / (t / h)).toFixed(1) + " more hours at this pace" : "&nbsp;"}</small></div></div>
  ${stale ? `<div class="card stale"><b>Forgot to End Your Shift?</b><p class="mute">Last order ${lastAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${lastAt.toDateString() !== new Date().toDateString() ? " " + lastAt.toLocaleDateString([], { weekday: "short" }) : ""}. End it there so your hours stay right.</p><button id="endLast">End at Last Order</button></div>` : ""}
  <button id="end" class="endbtn">End Shift</button>
  <div class="two" style="margin-top:8px"><button class="ghost" id="undo" ${a.offers.length ? "" : "disabled style='opacity:.4'"}>Undo Last</button><button class="ghost" id="editT">Edit Totals</button></div>
  <button class="editlink appsPick" type="button">Driving For ${esc(appsText())} ›</button>
  <div class="card" id="edit" hidden style="margin-top:8px;padding:14px"><div class="grid"><label>Total Earned<input id="eE" inputmode="decimal" value="${t.toFixed(2)}"></label><label>Total ${distLabel()}<input id="eM" inputmode="decimal" value="${d.toFixed(1)}" ${odo ? "readonly" : ""}></label>
  <label>Odometer Start<input id="eO0" inputmode="decimal" placeholder="Optional" value="${a.o0 || ""}"></label><label>Odometer End<input id="eO1" inputmode="decimal" placeholder="Optional" value="${a.o1 || ""}"></label></div>
  <p class="mute" id="eMsg" style="font-size:13px;margin:10px 0 0">${odo ? "Using your odometer for the distance." : "Odometer gives the most accurate distance for taxes."}</p></div>`;
  // Edits are saved right away (as corrections on top of the logged offers), so closing the panel or new offers don't lose them.
  $("edit").addEventListener("input", e => {
    const v = n(e.target.value), id = e.target.id;
    if (id === "eE") a.adjE = v - a.offers.reduce((x, o) => x + o.p, 0);
    else if (id === "eM") a.adjM = v - a.offers.reduce((x, o) => x + o.mi, 0);
    else if (id === "eO0") a.o0 = v; else if (id === "eO1") a.o1 = v;
    save();
    if (id === "eO0" || id === "eO1") {
      const on = a.o0 > 0 && a.o1 > a.o0; $("eM").readOnly = on; $("eM").value = T.shiftDist(a).toFixed(1);
      $("eMsg").textContent = on ? "Using your odometer for the distance." : a.o0 > 0 && a.o1 ? "End must be more than Start." : "Odometer gives the most accurate distance for taxes.";
    }
  });
  $("editT").onclick = () => { $("edit").hidden = !$("edit").hidden; };
  $("end").onclick = e => {
    if (!e.currentTarget.dataset.sure) { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = "Tap Again to End Shift"; return; }
    endShift(Date.now());
  };
  if (stale) $("endLast").onclick = () => endShift(Math.max(a.start, lastMs));
  function endShift(en) {
    const hrs = (en - a.start) / 36e5;
    S.shifts.unshift({ d: T.ymd(new Date(a.start)), hrs: Math.round(hrs * 100) / 100, e: T.r2(T.shiftEarn(a)), mi: T.shiftDist(a),
      ...(a.o0 > 0 && a.o1 > a.o0 ? { o0: a.o0, o1: a.o1 } : {}), st: a.start, en, n: a.offers.length, ps: a.passes || 0, off: a.offers.map(o => [o.t, o.p, o.app || "", T.r1(o.mi || 0)]) });
    S.active = null; save(); today(); location.hash = "more";
  }
  $("undo").onclick = () => {
    if (!a.offers.length) return;
    const o = a.offers.pop(), L = o.lk && S.learn[o.lk];
    if (L && L.length) { L.pop(); if (!L.length) delete S.learn[o.lk]; }   // forget the wait this tap taught
    save(); today(); renderStat();
  };
}
/* Redraw the live shift every 30 s and when the app comes back to the screen — but never while the driver is
   editing totals or has tapped End once (a redraw would undo that). */
function todayTick() {
  if (location.hash !== "#today" || document.activeElement.matches("input")) return;
  const ed = $("edit"), end = $("end");
  if ((ed && !ed.hidden) || (end && end.dataset.sure)) return;
  today();
}
setInterval(todayTick, 30000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { todayTick(); renderStat(); calc(); } });

/* ---------- Money ---------- */
let taxTip = null; // which tax tile's explanation is open: "ded", "save" or null
function money() {
  const s = st(), yr = new Date().getFullYear(), y = String(yr); $("yr").textContent = y + " So Far";
  const X = T.taxYear(S.shifts, s, yr), due = T.nextTaxDue(s.country, new Date());
  const dueTxt = due ? "Next Payment " + due.toLocaleDateString([], { month: "short", day: "numeric" }) : "Tap to See How";
  const tile = (label, val, tip, sub) => `<div${tip ? ` class="tap${taxTip === tip ? " on" : ""}" data-tip="${tip}" role="button" tabindex="0"` : ""}><span>${label}${tip ? " ›" : ""}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  $("kp").innerHTML = tile("Earned", m0(X.e)) + tile("Per Hour", X.h ? m(X.e / X.h) : "–") + tile("Hours", X.h.toFixed(1))
    + tile(cap(distLabel()), Math.round(X.d).toLocaleString()) + tile("Tax Deduction", s.irs ? m0(X.ded) : "Set Rate", "ded")
    + tile("Save for Taxes", m0(X.save), "save", dueTxt);
  taxView(X, due);
  $("list").innerHTML = S.shifts.length ? S.shifts.map((x, i) => `<div class="li"><span>${esc(x.d)} · ${x.hrs.toFixed(1)}h · ${x.mi} ${U()}</span><b>${m(x.e)} <button class="ghost" data-del="${i}" style="width:auto;min-height:34px;padding:2px 10px;font-size:13px">Delete</button></b></div>`).join("") : `<p class="mute">No Shifts Yet</p>`;
  $("pML").firstChild.textContent = distLabel();
  insightsView(); hotList(); howView();
}
$("list").addEventListener("click", e => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Sure?"; return; }
  S.shifts.splice(+b.dataset.del, 1); save(); money();
});
$("pAdd").onclick = () => {
  if (!$("pD").value) return;
  const hrs = n($("pH").value), e = n($("pE").value), d = n($("pM").value), bad = [];
  if (!(hrs > 0 && hrs <= 24)) bad.push("Hours"); if (!(e >= 0 && e < 1e5)) bad.push("Earned"); if (!(d >= 0 && d < 5000)) bad.push(distLabel());
  ["pH", "pE", "pM"].forEach(i => $(i).style.borderColor = "");
  if (bad.length) { bad.forEach(b => $({ Hours: "pH", Earned: "pE" }[b] || "pM").style.borderColor = "var(--stop)"); $("csvMsg").textContent = "Check " + bad.join(" and "); return; }
  $("csvMsg").textContent = "";
  S.shifts.push({ d: $("pD").value, hrs, e, mi: d });
  S.shifts.sort((a, b) => b.d.localeCompare(a.d)); ["pD", "pH", "pE", "pM"].forEach(i => $(i).value = ""); save(); money();
};
async function copy(text, el, ok) {
  try { await navigator.clipboard.writeText(text); el.textContent = ok; }
  catch (e) { el.textContent = "Couldn't copy here."; }
}
$("csv").onclick = () => {
  const s = st(), u = U(), c = s.cur, q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
  const tm = ms => ms ? new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const L = S.shifts.slice().sort((a, b) => a.d.localeCompare(b.d) || (a.st || 0) - (b.st || 0));
  const rows = [["Date", "Start", "End", "Hours", "Odometer Start", "Odometer End", u === "km" ? "Km" : "Miles", "Purpose", "Apps", "Orders", `Earned (${c})`, `Mileage Deduction (${c})`]];
  const tot = {};
  L.forEach(x => {
    const apps = [...new Set((x.off || []).map(o => o[2]).filter(Boolean))].join(" + ");
    rows.push([x.d, tm(x.st), tm(x.en), x.hrs.toFixed(2), x.o0 || "", x.o1 || "", x.mi, "Food delivery", apps, x.n != null ? x.n : "", x.e.toFixed(2), (x.mi * s.irs).toFixed(2)]);
    const Y = x.d.slice(0, 4), t = tot[Y] = tot[Y] || { h: 0, d: 0, n: 0, e: 0 }; t.h += x.hrs; t.d += x.mi; t.n += x.n || 0; t.e += x.e;
  });
  Object.keys(tot).forEach(Y => { const t = tot[Y]; rows.push([`Total ${Y}`, "", "", t.h.toFixed(2), "", "", T.r1(t.d), "", "", t.n, t.e.toFixed(2), (t.d * s.irs).toFixed(2)]); });
  copy(rows.map(r => r.map(q).join(",")).join("\n"), $("csvMsg"), "Copied. Paste it into a note, email or spreadsheet.");
};

function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
function taxView(X, due) {
  const el = $("taxInfo"), s = st(), u = U(), row = (a, b) => `<div class="li"><span>${a}</span><b>${b}</b></div>`;
  if (!taxTip) { el.hidden = true; return; }
  const dist = Math.round(X.d).toLocaleString() + " " + u, cents = { USD: "¢", CAD: "¢", AUD: "¢", NZD: "¢", GBP: "p" }[s.cur],
    rate = s.irs < 1 && cents ? T.r2(s.irs * 100) + cents + "/" + u : m(s.irs) + "/" + u;
  let h;
  if (taxTip === "ded") {
    h = `<h3>Tax Deduction</h3>` + (s.irs ? row(`${dist} × ${rate}`, m0(X.ded)) : `<p>Set your mileage rate in Settings → Taxes to see this.</p>`)
      + `<p>This isn't cash back. It's taken off what you earned before tax is worked out, so you pay tax on less.</p>
      <p>Each accepted offer adds its distance plus the drive back. For the most exact number, enter your odometer in Shift → Edit Totals.</p>`;
  } else {
    const per100 = X.e ? Math.round(X.save / X.e * 100) : Math.round(s.tax);
    h = `<h3>Save for Taxes</h3>` + row("Earned", m0(X.e)) + row("− Tax Deduction", m0(X.ded)) + row("= Taxable Profit", m0(X.profit)) + row(`× ${s.tax}%`, m0(X.save))
      + `<p>Put aside about <b>${m0(per100)} of every ${m0(100)}</b> you make.</p>`
      + (s.country === "US" ? `<p>Gig drivers pay about 15% self-employment tax plus income tax, so 25–30% is common. Pay 4 times a year: Apr 15, Jun 15, Sep 15 and Jan 15${due ? ` (next: <b>${due.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</b>)` : ""}.</p>` : "");
    const now = new Date(), L = T.taxYear(S.shifts, s, now.getFullYear() - 1);
    if (now.getMonth() < 4 && L.n) h += `<div class="zg">Last Year (${L.year})</div>` + row("Earned", m0(L.e)) + row("Tax Deduction", m0(L.ded)) + row("Save for Taxes", m0(L.save));
  }
  el.innerHTML = h + `<p class="mute">Change the rate or % in Settings → Taxes. Estimates only, not tax advice.</p><button class="closeSec" id="taxX" type="button">Close</button>`;
  el.hidden = false;
}
$("kp").addEventListener("click", e => {
  const t = e.target.closest("[data-tip]"); if (!t) return;
  taxTip = taxTip === t.dataset.tip ? null : t.dataset.tip; money();
  if (taxTip) setTimeout(() => $("taxInfo").scrollIntoView({ block: "nearest", behavior: "smooth" }), 30);
});
$("kp").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.tip) { e.preventDefault(); e.target.click(); } });
$("taxInfo").addEventListener("click", e => { if (e.target.id === "taxX") { taxTip = null; money(); } });

function insightsView() {
  const I = T.insights(S.shifts), row = (a, b) => `<div class="li"><span>${a}</span><b>${b}</b></div>`;
  if (I.n < 3) { $("ins").innerHTML = `<p class="mute">Finish ${3 - I.n} more shift${3 - I.n > 1 ? "s" : ""} to see your best days and times.</p>`; return; }
  let h = "";
  if (I.bestDay) h += row("Best Day", `${I.bestDay.name} · ${m0(I.bestDay.hr)}/hr`);
  if (I.bestTime) h += row("Best Time", `${I.bestTime.name} · ${m0(I.bestTime.hr)}/hr`);
  if (I.passRate !== null) h += row("Pass Rate", `${Math.round(I.passRate * 100)}% <small>${I.passed} of ${I.took + I.passed}</small>`);
  if (I.apps.length) h += `<div class="zg">By App</div>` + I.apps.map(x => row(esc(x.name), `${m(x.avg)} avg${x.perDist ? ` · ${m(x.perDist)}/${U()}` : ""} <small>${x.n}×</small>`)).join("");
  const days = I.days.slice().sort((a, b) => b.hr - a.hr);
  if (days.length > 1) h += `<div class="zg">By Day</div>` + days.map(x => row(x.name, `${m0(x.hr)}/hr <small>${x.n}×</small>`)).join("");
  if (I.times.length > 1) h += `<div class="zg">By Time</div>` + I.times.slice().sort((a, b) => b.hr - a.hr).map(x => row(x.name, `${m0(x.hr)}/hr <small>${x.h.toFixed(1)}h</small>`)).join("");
  $("ins").innerHTML = `<div class="ins">${h}</div>`;
}
function hotList() {
  const hot = S.areas.filter(a => a.kind === "hot").map(a => esc(a.name));
  $("hotList").innerHTML = hot.length ? `Your Hot Zones: ${hot.join(" · ")}. Wait in whichever one is closest.` : `Wait near the busiest group of restaurants. Add it as a Hot Zone in My Areas.`;
}
function howView() {
  const s = st(), u = U();
  const rows = [["Real " + (u === "km" ? "km" : "Miles"), "Offer + Drive Back"], ["TAKE IT", `${mm(s.good)}+/${u} &amp; ${m0(s.hr)}+/hr`]];
  if (s.bad < s.good) rows.push(["Also TAKE IT", `${mm(s.bad)}+/${u} &amp; ${m0(s.hr * 1.2)}+/hr`]);
  rows.push(["PASS", `Under ${mm(Math.min(s.bad, s.good))}/${u} or Under ${mm(s.minPay)}`], ["MAYBE", "Anything In Between"]);
  $("how").innerHTML = rows.concat([["You Keep", `Pay − ${m(T.costPerUnit(s))}/${u} Vehicle Cost`], ["Learns", "Your Wait After Each Drop-Off"]])
    .map(r => `<div class="li"><span>${r[0]}</span><b>${r[1]}</b></div>`).join("");
}

/* ---------- My Areas ---------- */
const KINDS = [["hot", "Hot"], ["busy", "Busy"], ["some", "Slow"], ["dead", "Dead"]];
function areasView() {
  const u = U();
  $("areas").innerHTML = S.areas.length
    ? `<div class="areaHead"><span>Name</span><span>${u} Back</span><span>Type</span><span></span></div>` + S.areas.map(a => `<div class="area" data-id="${esc(a.id)}"><input data-f="name" maxlength="40" value="${esc(a.name)}" aria-label="Name"><input data-f="back" inputmode="decimal" value="${a.back}" aria-label="${u} back to hot zone"><select data-f="kind" aria-label="Type">${KINDS.map(k => `<option value="${k[0]}"${a.kind === k[0] ? " selected" : ""}>${k[1]}</option>`).join("")}</select><button data-del="1" aria-label="Delete">✕</button></div>`).join("")
    : `<p class="mute">Add your hot zones (where you wait) and the towns you deliver to, with how far each is back to a hot zone.</p>`;
}
$("areas").addEventListener("input", e => {
  const row = e.target.closest("[data-id]"), f = e.target.dataset.f; if (!row || !f) return;
  const a = S.areas.find(x => x.id === row.dataset.id); if (!a) return;
  if (f === "back") { const v = n(e.target.value); if (e.target.value !== "" && v >= 0) { a.back = v; e.target.style.borderColor = ""; } else { e.target.style.borderColor = "var(--stop)"; return; } }
  else if (f === "kind") { a.kind = e.target.value; if (a.kind === "hot") { a.back = 0; row.querySelector("[data-f=back]").value = 0; } }
  else a[f] = e.target.value.trim() || "Area";
  save(); calc(); hotList();
});
$("areas").addEventListener("change", e => { if (e.target.dataset.f === "kind") e.target.dispatchEvent(new Event("input", { bubbles: true })); });
$("areas").addEventListener("click", e => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "?"; return; }
  const id = b.closest("[data-id]").dataset.id; S.areas = S.areas.filter(a => a.id !== id); delete S.learn[id];
  if (zId === id) zId = null; save(); areasView(); calc(); hotList();
});
$("aAdd").onclick = () => {
  S.areas.push({ id: T.newId(), name: S.areas.some(a => a.kind === "hot") ? "New Town" : "My Hot Zone", back: 0, kind: S.areas.some(a => a.kind === "hot") ? "busy" : "hot" });
  save(); areasView(); hotList();
  const ins = $("areas").querySelectorAll("[data-f=name]"); const last = ins[ins.length - 1]; if (last) { last.focus(); last.select(); }
};
/* ---------- Find Areas Near Me (OpenStreetMap) ----------
   Location is rounded to 2 decimals (~1 km) before it leaves the phone, and only goes to OpenStreetMap services. */
// Public OpenStreetMap map servers. Asked at the same time; the first good answer wins (they are often busy).
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
let finding = false;
function setFindMsg(t) { $("aMsg").textContent = t; $("msg").textContent = t; }
async function fetchJSON(url, ms, ac = new AbortController()) {
  const timer = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
  finally { clearTimeout(timer); }
}
async function fetchMap(q) {
  const acs = OVERPASS.map(() => new AbortController());
  // A busy server can answer "200 OK" with half the data and a "remark" about timing out — treat that as a failure.
  const one = (u, i) => fetchJSON(u + "?data=" + encodeURIComponent(q), 90000, acs[i]).then(j => { if (j.remark && /error|timed out|out of memory/i.test(j.remark)) throw new Error(j.remark); return j; });
  try { return await Promise.any(OVERPASS.map(one)); }
  finally { acs.forEach(a => a.abort()); } // stop the slower one
}
async function findAreas(where) {
  if (finding) return; finding = true; $("aFind").disabled = true;
  try {
    setFindMsg(`Finding restaurants near ${where.label || "you"}… This can take up to a minute.`);
    const lat = +where.lat.toFixed(2), lon = +where.lon.toFixed(2);
    const [foodData, placeData] = await Promise.all([
      fetchMap(`[out:json][timeout:60];nwr["amenity"~"^(restaurant|fast_food)$"](around:12000,${lat},${lon});out center qt;`),
      fetchMap(`[out:json][timeout:30];node["place"~"^(city|town|village|suburb)$"](around:35000,${lat},${lon});out qt;`)]);
    const data = { elements: (foodData.elements || []).concat(placeData.elements || []) };
    const food = [], places = [];
    (data.elements || []).forEach(el => {
      const t = el.tags || {}, la = el.lat != null ? el.lat : el.center && el.center.lat, lo = el.lon != null ? el.lon : el.center && el.center.lon;
      if (t.amenity) food.push({ lat: la, lon: lo, street: t["addr:street"] }); else if (t.place && t.name) places.push({ name: t.name, lat: la, lon: lo, type: t.place });
    });
    const found = T.areasFromMap({ food, places, unit: U() });
    if (!found.length) { setFindMsg("Couldn't find restaurants there. Try a bigger town nearby."); return; }
    const r = T.mergeAreas(S.areas, found), hz = r.added.filter(a => a.kind === "hot").length, tw = r.added.length - hz;
    S.areas = r.areas; save(); areasView(); hotList(); calc();
    setFindMsg(r.added.length ? `Added ${hz} hot zone${hz === 1 ? "" : "s"} and ${tw} town${tw === 1 ? "" : "s"}. Check them in My Areas.` : "Those areas are already in your list.");
  } catch (e) {
    setFindMsg(navigator.onLine === false ? "No signal. Try again when you're connected." : "Couldn't reach the map service. Try again in a minute.");
  } finally { finding = false; $("aFind").disabled = false; }
}
function findNearMe() {
  if (!navigator.geolocation) { setFindMsg("Location isn't available here. Type a town instead."); return Promise.resolve(); }
  setFindMsg("Getting your location…");
  return new Promise(done => navigator.geolocation.getCurrentPosition(
    p => findAreas({ lat: p.coords.latitude, lon: p.coords.longitude }).then(done),
    e => { setFindMsg(e.code === 1 ? "Location is off for this app. Type a town instead, or allow it in iPhone Settings." : "Couldn't get your location. Type a town instead."); done(); },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 6e5 }));
}
async function findByTown(q) {
  q = q.trim(); if (!q || finding) return;
  setFindMsg(`Looking up ${q}…`);
  let hit;
  try { hit = (await fetchJSON("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(q), 15000))[0]; }
  catch (e) {
    try { const f = (await fetchJSON("https://photon.komoot.io/api/?limit=1&q=" + encodeURIComponent(q), 15000)).features[0];
      if (f) hit = { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], display_name: f.properties.name }; }
    catch (e2) { setFindMsg("Couldn't reach the map service. Try again in a minute."); return; }
  }
  if (!hit) { setFindMsg(`Couldn't find "${q}". Try adding the state or country.`); return; }
  await findAreas({ lat: +hit.lat, lon: +hit.lon, label: String(hit.display_name || q).split(",")[0] });
}
$("aFind").onclick = () => findNearMe();
$("aCityGo").onclick = () => findByTown($("aCity").value);
$("aCity").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("aCity").blur(); findByTown($("aCity").value); } });

/* ---------- Settings ---------- */
function labels() {
  const u = U(), y = Y(), t = T.effType(st()), E = T.EFF[t];
  return { goal: `Daily Goal (${y})`, hr: `Target (${y}/hr)`, good: `Take It At (${y}/${u})`, bad: `Pass Under (${y}/${u})`, minPay: `Minimum Pay (${y})`,
    pick: u === "km" ? "km to Restaurant" : "Miles to Restaurant", gas: E ? E.price.replace("¤", y) : "", eff: E ? E.label : "",
    wear: `Upkeep (${y}/${u})`, pace: `Drive Time (min/${u})`, tax: "Save for Taxes (%)", shop: "Shopping Time (min)", irs: `Mileage Rate (${y}/${u})` };
}
const HELP = { pick: "How far restaurants usually are from where you wait", wear: "Tires, oil and repairs", bad: "In between, a strong $/hr still makes it a Take It",
  shop: "Added to Instacart, Shipt and Spark orders for the shopping",
  irs: "Deduction per distance driven for work. Check your local tax rules", tax: "Share of profit (after the deduction) to put aside", pace: "Average minutes per distance while delivering" };
const TEXT = {};
function setup() {
  const s = st(), L = labels(), fuel = s.fuel !== "none";
  const groups = [["Goals", ["goal", "hr"]], ["Offer Rules", ["good", "bad", "minPay", "pick", "shop"]], ["Vehicle", (fuel ? ["gas", "eff"] : []).concat(["wear", "pace"])], ["Taxes", ["tax", "irs"]]];
  const sel = (id, opts, val) => `<select data-s="${id}">${opts.map(o => `<option value="${esc(o[0])}"${o[0] === val ? " selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`;
  $("set").innerHTML = `<div class="zg">Basics</div><div class="grid">
    <label>Distance${sel("unit", [["mi", "Miles (mi)"], ["km", "Kilometres (km)"]], s.unit)}</label>
    <label>Currency${sel("cur", T.CURRENCIES.map(c => [c, c + " " + T.symbol(c)]), s.cur)}</label>
    <label style="grid-column:1/-1">Vehicle${sel("vehicle", Object.entries(T.VEHICLES).map(([k, v]) => [k, v.name]), s.vehicle)}</label></div>` +
    groups.map(g => `<div class="zg">${g[0]}</div><div class="grid">${g[1].map(k => `<label>${L[k]}<input data-k="${k}" ${TEXT[k] ? 'maxlength="14" list="appList"' : 'inputmode="decimal"'} value="${esc(s[k])}">${HELP[k] ? `<small style="display:block;margin-top:2px">${HELP[k]}</small>` : ""}</label>`).join("")}</div>`).join("") +
    `<div class="zg">Apps <small style="font-weight:400">(up to ${T.MAX_APPS}, leave blank to remove)</small></div><div class="grid">${Array.from({ length: T.MAX_APPS }, (_, i) => `<label>App ${i + 1}<input data-ai="${i}" maxlength="14" list="appList" value="${esc(s.apps[i] || "")}"></label>`).join("")}</div>` +
    `<datalist id="appList">${T.APPS.filter(a => a !== "Other").map(a => `<option value="${esc(a)}">`).join("")}</datalist>`;
  $("spk").textContent = "Speak Verdict: " + (s.speak ? "On" : "Off"); appBtns();
}
function refreshAll() { $("slML").textContent = distLabel(); setup(); show(); calc(); money(); areasView(); renderStat(); if (location.hash === "#today") today(); }
$("set").addEventListener("change", e => {
  const k = e.target.dataset.s; if (!k) return; const v = e.target.value;
  if (k === "unit") { S = T.convertUnits(S, v); clear(); }
  else if (k === "cur") S.set = { ...st(), cur: v };
  else if (k === "vehicle") S.set = T.applyVehicle(st(), v);
  save(); refreshAll();
});
$("set").addEventListener("input", e => {
  if (e.target.dataset.ai != null) { st().apps = T.cleanApps([...$("set").querySelectorAll("[data-ai]")].map(x => x.value)); st().known = T.cleanKnown(st().apps.concat(st().known || [])); appBtns(); renderStat(); save(); calc(); return; }
  const k = e.target.dataset.k; if (!k) return; const raw = e.target.value;
  const v = /^\s*(\d+\.?\d*|\.\d+)\s*$/.test(raw) ? n(raw) : NaN;
  const mustBePositive = { goal: 1, hr: 1, good: 1, pace: 1, eff: st().fuel !== "none" };
  if (v >= 0 && !(mustBePositive[k] && v === 0) && (k !== "tax" || v <= 100)) { st()[k] = v; e.target.style.borderColor = ""; save(); calc(); money(); }
  else e.target.style.borderColor = "var(--stop)";
});
$("rsLearn").onclick = e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = "Tap Again to Reset"; return; } S.learn = {}; save(); calc(); e.target.dataset.sure = ""; e.target.textContent = "Learning Cleared"; };
$("reSetup").onclick = () => wizard(true);
$("spk").onclick = () => { st().speak = st().speak ? 0 : 1; save(); setup(); say("Verdicts on"); };

/* ---------- Backup ---------- */
$("bCopy").onclick = () => copy(T.exportState(S), $("bMsg"), "Backup copied. Paste it into a note or email to keep it safe.");
$("bLoad").onclick = e => {
  const txt = $("bText").value; if (!txt.trim()) { $("bMsg").textContent = "Paste a backup first."; return; }
  let next; try { next = T.importState(txt); } catch (err) { $("bMsg").textContent = "That doesn't look like an Offer Check backup."; return; }
  if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = `Tap Again: Replace With ${next.shifts.length} Shift${next.shifts.length === 1 ? "" : "s"}${S.active ? " (Keeps Current Shift)" : ""}`; return; }
  e.target.dataset.sure = ""; e.target.textContent = "Restore From Backup";
  if (S.active) next.active = (next.set.unit === st().unit ? S : T.convertUnits(S, next.set.unit)).active; // keep the shift in progress
  else if (next.active && Date.now() - next.active.start > 864e5) next.active = null;           // don't revive an old shift
  S = next; save(); $("bText").value = ""; $("bMsg").textContent = "Restored."; refreshAll();
};

/* ---------- First-run setup ---------- */
let W = null;
function wizard(again) {
  const s = st() || {};
  W = { step: 0, again: !!again, find: !S.areas.length, country: s.country || guessCountry(), vehicle: s.vehicle || "car", apps: null, goal: null, hr: null, good: null };
  $("setup").hidden = false; wRender();
}
function guessCountry() {
  const l = (navigator.language || "en-US").toUpperCase(), r = l.split("-")[1] || "";
  if (r === "GB") return "UK"; if (T.COUNTRIES[r]) return r;
  if (["DE", "FR", "ES", "IT", "NL", "BE", "AT", "PT", "FI"].includes(r)) return "EU";
  return "US";
}
function wRender() {
  const c = T.COUNTRIES[W.country], d = T.defaultsFor(W.country, W.vehicle), y = T.symbol(c.cur), u = c.unit;
  const b = st() && st().country === W.country ? st() : d;
  if (!W.apps) W.apps = (st() && st().country === W.country ? st().apps : c.apps).slice();
  const top = `<div class="stepTop"><button class="ghost" id="wBack" ${W.step || W.again ? "" : "style='visibility:hidden'"}>${W.step ? "Back" : "Cancel"}</button><div class="dots">${[0, 1, 2, 3].map(i => `<i class="${i === W.step ? "on" : ""}"></i>`).join("")}</div><span style="width:72px"></span></div>`;
  let h = "";
  if (W.step === 0) h = `<p class="brand">Offer Check</p><h2 style="margin:0">Where Do You Drive?</h2>
    <div class="pick">${Object.entries(T.COUNTRIES).map(([k, x]) => `<button data-c="${k}" class="${k === W.country ? "on" : ""}">${esc(x.name)}<small>${x.cur} · ${x.unit}</small></button>`).join("")}</div>
    <div class="grow"></div><p class="fine">Not affiliated with DoorDash, Uber, Grubhub, Instacart or any delivery platform. Estimates only, not tax advice.</p>`;
  else if (W.step === 1) h = `<h2 style="margin:0">What Do You Drive?</h2><div class="pick">${Object.entries(T.VEHICLES).map(([k, v]) => `<button data-v="${k}" class="${k === W.vehicle ? "on" : ""}">${esc(v.name)}</button>`).join("")}</div>`;
  else if (W.step === 2) h = `<h2 style="margin:0">Which Apps?</h2><p class="mute" style="text-align:left;margin:0">Pick the ones you drive for, up to ${T.MAX_APPS}.</p>
    <div class="pick">${[...new Set(T.APPS.filter(a => a !== "Other").concat(W.apps))].map(a => `<button data-a="${esc(a)}" class="${W.apps.includes(a) ? "on" : ""}">${esc(a)}</button>`).join("")}</div>
    <button id="wNext" ${W.apps.length ? "" : "disabled style='opacity:.4'"}>Next</button>`;
  else h = `<h2 style="margin:0">Your Goals</h2><div class="grid">
    <label>Daily Goal (${y})<input id="wGoal" inputmode="decimal" value="${esc(W.goal ?? b.goal)}"></label>
    <label>Target (${y}/hr)<input id="wHr" inputmode="decimal" value="${esc(W.hr ?? b.hr)}"></label>
    <label style="grid-column:1/-1">Take It At (${y}/${u})<input id="wGood" inputmode="decimal" value="${esc(W.good ?? b.good)}"><small style="display:block;margin-top:2px">Pay per real ${u}, counting the drive back</small></label></div>
    <div class="pick" style="margin-top:8px"><button data-find="1" class="${W.find ? "on" : ""}">Find My Areas Automatically<small>Hot zones and nearby towns. Uses your location once.</small></button></div>
    <div class="grow"></div><button id="wDone" class="bigbtn">Start Using Offer Check</button><p class="fine">Change any of this later in Money → Settings.</p>`;
  $("setupIn").innerHTML = top + h;
}
$("setupIn").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  if (b.id === "wBack") { if (W.step) { W.step--; wRender(); } else $("setup").hidden = true; return; }
  if (b.dataset.c) { if (W.country !== b.dataset.c) { W.apps = null; W.goal = W.hr = W.good = null; } W.country = b.dataset.c; W.step = 1; wRender(); return; }
  if (b.dataset.v) { W.vehicle = b.dataset.v; W.step = 2; wRender(); return; }
  if (b.dataset.a) { const a = b.dataset.a, i = W.apps.indexOf(a); if (i >= 0) W.apps.splice(i, 1); else if (W.apps.length < T.MAX_APPS) W.apps.push(a); wRender(); return; }
  if (b.id === "wNext") { W.step = 3; wRender(); return; }
  if (b.dataset.find) { W.find = !W.find; wRender(); return; }
  if (b.id === "wDone") {
    // Same country: keep every custom setting, only swap the vehicle preset if it changed.
    // New country (or first run): start from that country's defaults (currency, units, prices, tax).
    const cur = st(), same = cur && cur.country === W.country;
    const base = !same ? T.defaultsFor(W.country, W.vehicle) : cur.vehicle !== W.vehicle ? T.applyVehicle(cur, W.vehicle) : { ...cur };
    const g = n($("wGood").value) || base.good;
    const next = { ...base, goal: n($("wGoal").value) || base.goal, hr: n($("wHr").value) || base.hr, good: g,
      bad: same && g === cur.good ? cur.bad : T.floorFor(g), apps: T.cleanApps(W.apps), speak: cur ? cur.speak : 0 };
    if (st() && st().unit !== next.unit) S = T.convertUnits(S, next.unit); // keep past shifts and areas in the new unit
    S.set = next; save(); $("setup").hidden = true; refreshAll(); history.replaceState(null, "", "#go"); route();
    if (W.find) findNearMe();
  }
});
$("setupIn").addEventListener("input", e => { if (!W) return; const k = { wGoal: "goal", wHr: "hr", wGood: "good" }[e.target.id]; if (k) W[k] = e.target.value; });

/* ---------- Screen size ----------
   A home-screen app on iPhone fills the whole screen, but iOS sometimes reports a shorter viewport, which left a
   strip under the tab bar. In that mode, size the app from the real screen instead. */
function fitScreen() {
  if (!navigator.standalone || !screen.height) return;
  const land = innerWidth > innerHeight, big = Math.max(screen.width, screen.height), small = Math.min(screen.width, screen.height);
  document.documentElement.style.setProperty("--appH", (land ? small : big) + "px");
}
fitScreen(); addEventListener("resize", fitScreen); addEventListener("orientationchange", () => setTimeout(fitScreen, 300));

/* ---------- Tabs ---------- */
let curTab = null;
// Leaving a tab folds everything back up, so it opens fresh next time.
function closeAll() {
  document.querySelectorAll("section details[open]").forEach(d => { d.open = false; });
  if ($("edit")) $("edit").hidden = true;
  $("sheet").hidden = true; $("apSheet").hidden = true;
  if (taxTip) { taxTip = null; money(); }
}
function route() {
  let id = location.hash.slice(1); const toSet = id === "settings", toAreas = id === "areas";
  if (toSet || toAreas) id = "more"; if (!["go", "today", "more"].includes(id)) id = "go";
  if (curTab && curTab !== id) closeAll(); curTab = id;
  document.querySelectorAll("section").forEach(x => x.classList.toggle("on", x.id === id));
  document.querySelectorAll(".tabs a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + id));
  if (id === "today") today(); if (id === "more") money(); renderStat();
  const box = toSet ? $("setBox") : toAreas ? $("areaBox") : null;
  if (box) { box.open = true; setTimeout(() => box.scrollIntoView({ block: "start" }), 50); } else document.querySelector("main").scrollTop = 0;
}
addEventListener("hashchange", route);
// Money sections: one open at a time, each with a Close button, and the opened one scrolls to the top.
document.querySelectorAll("#more details.card").forEach(d => {
  const b = document.createElement("button"); b.className = "closeSec"; b.textContent = "Close"; b.type = "button";
  b.onclick = () => { d.open = false; d.scrollIntoView({ block: "nearest" }); };
  d.append(b);
  d.addEventListener("toggle", () => {
    if (!d.open) return;
    document.querySelectorAll("#more details.card[open]").forEach(o => { if (o !== d) o.open = false; });
    setTimeout(() => d.scrollIntoView({ block: "start", behavior: "smooth" }), 30);
  });
});

function boot() {
  if (!st()) { wizard(false); return; }
  $("slML").textContent = distLabel();
  setup(); show(); today(); money(); areasView(); calc(); route();
}
boot();

/* Keep the screen on while the page is open */
let wl = null;
async function wake() { try { if (navigator.wakeLock && !wl && document.visibilityState === "visible") { wl = await navigator.wakeLock.request("screen"); wl.addEventListener("release", () => { wl = null; }); } } catch (e) {} }
addEventListener("pointerdown", wake, { passive: true }); document.addEventListener("visibilitychange", wake);

/* Offline + home screen */
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  // A new version took over: reload once so the driver sees it now. Never mid-entry — then wait until the app is reopened.
  const hadOld = !!navigator.serviceWorker.controller; let reloaded = false;
  const go = () => { if (!reloaded) { reloaded = true; location.reload(); } };
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadOld) return;
    if (!F.p && !F.mi && $("sheet").hidden) go();
    else document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") go(); });
  });
}

/* Prototype only: sync to a Claude account when running as a claude.ai artifact. Remove once real accounts exist. */
(async () => { try {
  if (!window.claude) return; const db = await claude.use("db"), u = await claude.use("user"); if (!db || !u) return;
  ref = db.collection("data/users/" + (await u.id())).doc("state"); const snap = await ref.get(); const v = snap && typeof snap.data === "function" ? snap.data() : snap;
  if (v && v.set && (v.updated || 0) > (S.updated || 0)) { S = T.migrate(v); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} refreshAll(); }
  else if (S.updated) save();
} catch (e) {} })();
})();
