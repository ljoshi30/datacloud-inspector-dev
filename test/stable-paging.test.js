// Behavior: CSV / Excel exports must not contain duplicated or missing rows.
//   node test/stable-paging.test.js
//
// THE BUG: exports page with LIMIT/OFFSET, which runs the query AGAIN for every batch. Data Cloud does not return
// the same row order twice unless the SQL has an ORDER BY, so batch 2 repeated rows from batch 1 and skipped others
// (proven on a real 1,000-row table with NO duplicates: 281 rows repeated and 281 real rows missing). Sorting by a
// column that is not unique has the same problem. The fix orders every paged query by ALL output columns (by position),
// after the user's own ORDER BY.
//
// This test runs the REAL functions from console-decorate.extension.js against a fake Data Cloud that behaves like the
// real one: no ORDER BY → rows come back in a different order on every request; ORDER BY → deterministic; each response is
// capped by payload (so several batches are needed); LIMIT 0 → schema only. It also proves the harness has teeth:
// with the fix switched off the very same run produces duplicated + missing rows.
const fs = require("fs"), assert = require("assert");
const { resolveObjectURL } = require("buffer");
const src = fs.readFileSync(__dirname + "/../console-decorate.extension.js", "utf8");
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log("  ✓ " + name); } else { fail++; console.log("  ✗ " + name + (extra ? "  → " + extra : "")); } }
function slice(a, b, from) { const i = src.indexOf(a, from || 0); if (i < 0) throw new Error("missing start: " + a); const j = src.indexOf(b, i + a.length); if (j < 0) throw new Error("missing end: " + b); return src.slice(i, j); }

// ── real code under test ─────────────────────────────────────────────────────────────────────────
const helpersSrc = slice("  function dcTopLevelOrderBy", "  var DC_UNORDERED_NOTE") + 'var DC_UNORDERED_NOTE = "NOTE";';
const exportSrc = slice("  function exportPaginatedCsv(", "\n  function ");
const runRawSrc = slice("  function runRawSql(", "  // Fire ONE queryDCSql");
const qeSrc = slice("    function qeCleanForRun", "    // ── STREAMING full export");
const streamSrc = slice("    function qeStreamFullExport", "    // DEBUG (dev-only");
const dcSqlSrc = slice("  function runDcSql(", "  // The Data Explorer's objectName PREPENDS");
const quoteSrc = slice("  function sqlQuoteIdent", "\n");

// ── fake Data Cloud ──────────────────────────────────────────────────────────────────────────────
const COLS = ["id", "name", "city", "score"];
function makeTable(n) {
  const rows = [];
  for (let i = 0; i < n; i++) rows.push([String(i), "name" + (i % 7), "city" + (i % 13), String((i * 37) % 101)]);   // name/city/score repeat → ties
  rows[11] = rows[10].slice();                                  // two rows that are genuinely IDENTICAL: must both survive
  return rows;
}
function fakeServer(table, opts) {
  const o = Object.assign({ pageCap: 700 }, opts || {});
  const seen = { sql: [] };
  function query(sql) {
    seen.sql.push(sql);
    if (/^SELECT\s+COUNT\(\*\)\s+FROM/i.test(sql.trim())) return { returnValue: { dataRows: [{ row: [String(table.length)] }], metadata: [{ name: "count", type: "BIGINT" }], status: { completionStatus: "ResultsProduced", progress: 1, rowsProcessed: String(table.length) } } };
    const m = /^SELECT\s+(.+?)\s+FROM\s+"?(\w+)"?\s*(?:ORDER BY\s+(.+?))?\s*(?:LIMIT\s+(\d+))?\s*(?:OFFSET\s+(\d+))?$/i.exec(sql.trim());
    if (!m) return { err: "syntax error: " + sql };
    const sel = m[1].trim() === "*" ? COLS.slice() : m[1].split(",").map(s => s.trim().replace(/^"|"$/g, ""));
    const idx = sel.map(c => COLS.indexOf(c));
    let rows = table.map(r => idx.map(i => r[i]));
    if (m[3]) {
      const keys = m[3].split(",").map(s => { const t = s.trim(); const d = /\sDESC$/i.test(t); const name = t.replace(/\s+(ASC|DESC)$/i, "").replace(/^"|"$/g, ""); return { col: /^\d+$/.test(name) ? (+name - 1) : sel.indexOf(name), desc: d }; });
      if (keys.some(k => k.col < 0 || k.col >= sel.length)) return { err: "bad order by" };
      rows.sort((a, b) => { for (const k of keys) { if (a[k.col] < b[k.col]) return k.desc ? 1 : -1; if (a[k.col] > b[k.col]) return k.desc ? -1 : 1; } return 0; });
    } else {                                                    // NO ORDER BY → a different order on every request (what Data Cloud really does)
      for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = rows[i]; rows[i] = rows[j]; rows[j] = t; }
    }
    const lim = m[4] == null ? rows.length : +m[4], off = m[5] ? +m[5] : 0;
    const out = rows.slice(off, off + Math.min(lim, o.pageCap));    // payload cap: the server returns fewer than asked
    return { returnValue: { dataRows: out.map(r => ({ row: r })), metadata: sel.map(c => ({ name: c, type: "VARCHAR" })), status: { completionStatus: "ResultsProduced", progress: 1, rowsProcessed: String(rows.length) } } };
  }
  async function fetchStub(url, init) {
    const body = decodeURIComponent((/message=([^&]*)/.exec(init.body) || [])[1] || "");
    const act = JSON.parse(body).actions[0];
    const r = query(act.params.sql);
    const action = r.err ? { state: "ERROR", error: [{ message: r.err }] } : { state: "SUCCESS", returnValue: r.returnValue };
    return { text: async () => JSON.stringify({ actions: [action] }) };
  }
  return { fetchStub, seen };
}

function loadReal(fetchStub, withFix) {
  const stubs = `
    var _auraSniff = { context: "ctx", token: "tok", pageURI: "", dataSpace: "default" }, _auraQid = 0;
    var DC_MAX_FETCH_ROWS = 49999, DC_MAX_TOTAL_EXPORT = 500000, DC_PAGE_SIZE = 49999;
    function extBridgePresent() { return false; }
    function dataSpaceCandidates() { return []; }
    function dcLearnSpace() {}
    function dcOutOfSync() { return null; }
    var DC_OOS_MSG = "out of sync";
    function readPageDataSpace() { return "default"; }
    var location = { href: "https://x/DataQueryWorkspace" };
  `;
  const helpers = withFix ? helpersSrc : helpersSrc + "\ndcStablePageSql = function (s) { return { sql: String(s), ordered: false }; };";   // fix OFF = the old behaviour
  const code = stubs + helpers + "\n" + runRawSrc + "\n" + exportSrc + "\n" + qeSrc + "\n" + streamSrc + "\n" + quoteSrc + "\n" + dcSqlSrc + "\nreturn { runDcSql: runDcSql, qeStreamFullExport: qeStreamFullExport, exportPaginatedCsv: exportPaginatedCsv, qeFetchExport: qeFetchExport, dcStablePageSql: dcStablePageSql, dcTopLevelOrderBy: dcTopLevelOrderBy };";
  return new Function("fetch", "document", "window", code)(fetchStub, {}, {});
}
async function readCsv(res) {
  const txt = await resolveObjectURL(res.blobUrl).text();
  const lines = txt.split("\n").filter(Boolean);
  return { header: lines[0], rows: lines.slice(1) };
}
function tally(lines) { const m = new Map(); for (const l of lines) m.set(l, (m.get(l) || 0) + 1); return m; }
function compare(table, gotLines) {
  const want = tally(table.map(r => r.join(","))), got = tally(gotLines);
  let dup = 0, missing = 0;
  for (const [k, n] of got) { const w = want.get(k) || 0; if (n > w) dup += n - w; }
  for (const [k, n] of want) { const g = got.get(k) || 0; if (g < n) missing += n - g; }
  return { dup, missing, total: gotLines.length };
}

(async () => {
  const table = makeTable(2500);

  console.log("\n1. SQL helper (pure)");
  {
    const H = loadReal(async () => ({ text: async () => "{}" }), true);
    const a = H.dcStablePageSql('SELECT * FROM "T"', 4);
    ok("no ORDER BY → ORDER BY 1,2,3,4 appended", a.sql === 'SELECT * FROM "T" ORDER BY 1, 2, 3, 4' && a.ordered, a.sql);
    const b = H.dcStablePageSql('SELECT * FROM "T" ORDER BY "name" DESC', 3);
    ok("user ORDER BY kept first, positions added as tie-breakers", b.sql === 'SELECT * FROM "T" ORDER BY "name" DESC, 1, 2, 3', b.sql);
    const c = H.dcStablePageSql('SELECT * FROM (SELECT * FROM "T" ORDER BY "id") q', 2);
    ok("ORDER BY inside a SUBQUERY is not mistaken for the outer one", c.sql === 'SELECT * FROM (SELECT * FROM "T" ORDER BY "id") q ORDER BY 1, 2', c.sql);
    const d = H.dcStablePageSql("SELECT * FROM \"T\" WHERE x = 'ORDER BY y'", 2);
    ok("ORDER BY inside a string literal is ignored", d.sql.endsWith(" ORDER BY 1, 2") && d.sql.indexOf("ORDER BY y'") > 0, d.sql);
    const e = H.dcStablePageSql('SELECT * FROM "T";  ', 2);
    ok("trailing ; and spaces are dropped before appending", e.sql === 'SELECT * FROM "T" ORDER BY 1, 2', e.sql);
    ok("unknown column count → unchanged and NOT claimed ordered", (() => { const x = H.dcStablePageSql('SELECT * FROM "T"', 0); return !x.ordered && x.sql === 'SELECT * FROM "T"'; })());
    ok("FETCH FIRST tail we cannot extend → unchanged, not claimed ordered", !H.dcStablePageSql('SELECT * FROM "T" FETCH FIRST 5 ROWS ONLY', 2).ordered);
  }

  console.log("\n2. Explorer export (exportPaginatedCsv) — real code vs fake Data Cloud");
  {
    const srv = fakeServer(table), R = loadReal(srv.fetchStub, true);
    const res = await R.exportPaginatedCsv('SELECT "id", "name", "city", "score" FROM "T"', "default", () => {}, () => false);
    const csv = await readCsv(res), cmp = compare(table, csv.rows);
    ok("needed several batches (payload cap), so paging is really exercised", srv.seen.sql.filter(s => /LIMIT 700|LIMIT 49999/.test(s)).length >= 3, srv.seen.sql.length + " requests");
    ok("zero duplicated rows", cmp.dup === 0, JSON.stringify(cmp));
    ok("zero missing rows", cmp.missing === 0, JSON.stringify(cmp));
    ok("exact row count (" + table.length + ")", cmp.total === table.length, String(cmp.total));
    ok("the two genuinely identical rows are BOTH kept (we never de-duplicate)", csv.rows.filter(r => r === table[10].join(",")).length === 2);
    ok("not flagged as unordered", res.unordered === false);
    ok("every data request carried the stable ORDER BY", srv.seen.sql.filter(s => /LIMIT [1-9]/.test(s)).every(s => /ORDER BY 1, 2, 3, 4 LIMIT/.test(s)));
    ok("column list came from a free LIMIT 0 probe (no rows scanned)", srv.seen.sql[0].endsWith("LIMIT 0"), srv.seen.sql[0]);
  }
  {
    const R = loadReal(fakeServer(table).fetchStub, false);
    const res = await R.exportPaginatedCsv('SELECT "id", "name", "city", "score" FROM "T"', "default", () => {}, () => false);
    const cmp = compare(table, (await readCsv(res)).rows);
    ok("HARNESS HAS TEETH: with the fix OFF the same run duplicates AND loses rows", cmp.dup > 0 && cmp.missing > 0, JSON.stringify(cmp));
    ok("…and says so (unordered flag)", res.unordered === true);
  }

  console.log("\n3. Query Editor export (qeFetchExport) — real code vs fake Data Cloud");
  for (const sqlText of ['SELECT * FROM "T"', 'SELECT * FROM "T" ORDER BY "name"', 'SELECT "name", "city" FROM "T"']) {
    const srv = fakeServer(table), R = loadReal(srv.fetchStub, true);
    const res = await R.qeFetchExport(sqlText, "default", () => {}, () => false);
    const csv = await readCsv(res);
    const proj = sqlText.indexOf('"name", "city"') > 0 ? table.map(r => [r[1], r[2]]) : table;
    const cmp = compare(proj, csv.rows);
    ok(sqlText + "  → no duplicates, nothing missing, exact count", cmp.dup === 0 && cmp.missing === 0 && cmp.total === proj.length, JSON.stringify(cmp));
    ok("   first request is the free LIMIT 0 probe, not flagged unordered", /LIMIT 0$/.test(srv.seen.sql[0]) && res.unordered === false);
  }
  {
    const R = loadReal(fakeServer(table).fetchStub, false);
    const cmp = compare(table, (await readCsv(await R.qeFetchExport('SELECT * FROM "T"', "default", () => {}, () => false))).rows);
    ok("HARNESS HAS TEETH: Query Editor with the fix OFF duplicates AND loses rows", cmp.dup > 0 && cmp.missing > 0, JSON.stringify(cmp));
  }
  {
    // A user LIMIT is still honoured exactly, and is a stable "first N" (no row twice).
    const srv = fakeServer(table), R = loadReal(srv.fetchStub, true);
    const res = await R.qeFetchExport('SELECT * FROM "T" LIMIT 1500', "default", () => {}, () => false);
    const rows = (await readCsv(res)).rows;
    ok("explicit LIMIT 1500 → exactly 1500 rows, no repeats", rows.length === 1500 && new Set(rows).size >= 1499, rows.length + " rows, " + new Set(rows).size + " distinct (1 identical pair allowed)");
  }
  {
    // If the server rejects the ordered form, the export still completes, and SAYS the order is not guaranteed.
    const table2 = makeTable(900), base = fakeServer(table2);
    const picky = async (url, init) => { const body = decodeURIComponent((/message=([^&]*)/.exec(init.body) || [])[1]); const s = JSON.parse(body).actions[0].params.sql; if (/ORDER BY/.test(s) && !/LIMIT 0/.test(s)) return { text: async () => JSON.stringify({ actions: [{ state: "ERROR", error: [{ message: "cannot sort this column type" }] }] }) }; return base.fetchStub(url, init); };
    const R = loadReal(picky, true);
    const res = await R.qeFetchExport('SELECT * FROM "T"', "default", () => {}, () => false);
    ok("ordered form rejected → export still completes with rows", res.totalRows > 0);
    ok("…and is flagged unordered so the UI warns (never a silent 'clean')", res.unordered === true);
  }

  console.log("\n4. Query Editor 'Export ALL' streaming to a file (qeStreamFullExport) — real code vs fake Data Cloud");
  function fakeHandle() { const chunks = []; return { chunks, createWritable: async () => ({ write: async (d) => { chunks.push(typeof d === "string" ? d : (d && d.data != null ? d.data : String(d))); }, close: async () => {} }) }; }
  for (const withFix of [true, false]) {
    const srv = fakeServer(table), R = loadReal(srv.fetchStub, withFix), fh = fakeHandle();
    let res, err = null;
    try { res = await R.qeStreamFullExport('SELECT * FROM "T"', "default", fh, () => {}, () => false, null, 0, null); } catch (e) { err = e; }
    if (err) { ok("stream export ran (" + (withFix ? "fix ON" : "fix OFF") + ")", false, String(err && err.stack || err).slice(0, 400)); continue; }
    const lines = fh.chunks.join("").split("\n").filter(Boolean).slice(1), cmp = compare(table, lines);
    if (withFix) {
      ok("fix ON: file has no duplicates, nothing missing, exact count", cmp.dup === 0 && cmp.missing === 0 && cmp.total === table.length, JSON.stringify(cmp));
      ok("fix ON: not flagged unordered", res.unordered === false);
    } else {
      ok("HARNESS HAS TEETH: fix OFF → the streamed file duplicates AND loses rows", cmp.dup > 0 && cmp.missing > 0, JSON.stringify(cmp));
      ok("fix OFF: flagged unordered", res.unordered === true);
    }
  }

  console.log("\n5. Explorer on-screen table loader (runDcSql) — real code vs fake Data Cloud");
  for (const withFix of [true, false]) {
    const srv = fakeServer(table), R = loadReal(srv.fetchStub, withFix);
    const rows = await R.runDcSql('"T"', COLS, "default", 2400);
    const got = tally(rows.map(r => COLS.map(c => r[c]).join(",")));
    const want = tally(table.map(r => r.join(",")));
    let overs = 0; for (const [k, n] of got) { if (n > (want.get(k) || 0)) overs += n - (want.get(k) || 0); }
    if (withFix) {
      ok("fix ON: 2,400 rows asked → 2,400 rows, none repeated beyond what the table really holds", rows.length === 2400 && overs === 0, rows.length + " rows, " + overs + " over-represented");
      ok("fix ON: not flagged unordered", !rows.__unordered);
    } else {
      ok("HARNESS HAS TEETH: fix OFF → the grid repeats rows", overs > 0, rows.length + " rows, " + overs + " over-represented");
      ok("fix OFF: flagged unordered so the grid says so", rows.__unordered === true);
    }
  }
  {
    // A load that fits in ONE page must keep working exactly as before (no ordering, no restart, no extra cost).
    const srv = fakeServer(table, { pageCap: 5000 }), R = loadReal(srv.fetchStub, true);
    const rows = await R.runDcSql('"T"', COLS, "default", 400);
    ok("single-page load: 400 rows returned", rows.length === 400, String(rows.length));
    ok("single-page load keeps the plain query (no ORDER BY, no restart)", srv.seen.sql.filter(q => /ORDER BY/.test(q)).length === 0, srv.seen.sql.join(" | "));
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
