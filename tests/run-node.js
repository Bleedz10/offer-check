// Run the unit tests without a browser: `node tests/run-node.js` (needs Node.js 18+).
const results = require("./core.test.js");
let failed = 0;
for (const r of results) { console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.ok ? "" : " — " + r.err}`); if (!r.ok) failed++; }
console.log(failed ? `\n${failed} of ${results.length} failed` : `\nAll ${results.length} tests passed`);
process.exitCode = failed ? 1 : 0;
