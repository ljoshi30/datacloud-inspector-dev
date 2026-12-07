#!/usr/bin/env node
/* Field Dependencies — INDEPENDENT validator using ONLY Salesforce's DOCUMENTED Data 360 Connect REST API (/ssot/...).
 * It never touches the bookmarklet or Aura. It lists every Segment / Identity Resolution / Calculated Insight / Activation /
 * Data Stream / Data Transform, reads each full definition, and whole-word-searches it for your field. Read-only (GET only).
 *
 * RUN (any laptop/VDI terminal that has Node + Salesforce CLI `sf`):
 *   sf org login web --alias client          (once; or use an existing alias: `sf org list`)
 *   node validate-field-deps-rest.js --org client --field Email__c [--tool-file tool-names.txt] [--space default]
 *
 * COMPARE with the tool: copy the "Name" column of the tool's Excel export into tool-names.txt (one name per line)
 * and pass --tool-file. The script prints  MATCH / MISSED BY TOOL / EXTRA IN TOOL  and writes field-deps-rest-report.json.
 */
const { execFileSync } = require("child_process"), fs = require("fs");
const A = process.argv.slice(2), arg = (n, d) => { const i = A.indexOf("--" + n); return i >= 0 ? A[i + 1] : d; };
const ORG = arg("org"), FIELD = arg("field"), SPACE = arg("space", ""), VER = arg("api", "v67.0"), TF = arg("tool-file", "");
if (!ORG || !FIELD) { console.error("Usage: node validate-field-deps-rest.js --org <alias> --field <FieldApiName> [--tool-file names.txt] [--space <dataSpaceApiName>] [--api v67.0]"); process.exit(1); }
const esc = FIELD.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), wordRe = new RegExp("(^|[^A-Za-z0-9_])" + esc + "($|[^A-Za-z0-9_])", "i");
function get(path) {
  const win = process.platform === "win32";   // on Windows the CLI is sf.cmd and needs a shell
  const out = win ? execFileSync("sf.cmd", ["api", "request", "rest", JSON.stringify(path), "--target-org", ORG], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, shell: true })
                  : execFileSync("sf", ["api", "request", "rest", path, "--target-org", ORG], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const i = out.indexOf("{"), j = out.indexOf("["); const k = i < 0 ? j : j < 0 ? i : Math.min(i, j);
  return JSON.parse(out.slice(k));
}
const base = "/services/data/" + VER + "/ssot/";
const TYPES = [["Segment", "segments"], ["Identity Resolution", "identity-resolutions"], ["Calculated Insight", "calculated-insights"], ["Activation", "activations"], ["Data Stream", "data-streams"], ["Data Transform", "data-transforms"]];
function items(r) { if (Array.isArray(r)) return r; let best = []; (function w(o, d) { if (!o || typeof o !== "object" || d > 3) return; for (const k in o) { const v = o[k]; if (Array.isArray(v) && v.length && typeof v[0] === "object" && v.length > best.length) best = v; else if (v && typeof v === "object") w(v, d + 1); } })(r, 0); return best; }
const nm = o => o.label || o.displayName || o.name || o.apiName || o.developerName || o.id;
const key = o => o.apiName || o.developerName || o.name || o.id || o.recordId;
(async () => {
  try { get(base + "segments?batchSize=1"); } catch (e) { const m = String(e.message || e); if (/ENOENT|not recognized|not found/i.test(m)) { console.error("Cannot run the Salesforce CLI (sf). Check: sf --version  — and that this terminal can run it. Details: " + m.split("\n")[0]); process.exit(2); } }
  const found = [], notes = [];
  for (const [label, seg] of TYPES) {
    let list = [], url = base + seg + (SPACE ? "?dataspace=" + encodeURIComponent(SPACE) : ""), pages = 0, err = "";
    try { while (url && pages < 200) { const r = get(url); list = list.concat(items(r)); const nx = r.nextPageUrl || (r.collection && r.collection.nextPageUrl); url = nx ? (nx.indexOf("/services") === 0 ? nx : base + seg + nx) : null; pages++; } }
    catch (e) { err = String(e.message || e).split("\n")[0].slice(0, 200); }
    if (err) { notes.push(label + ": LIST FAILED — " + err); console.log("!! " + label + ": list failed (" + err + ")"); continue; }
    let read = 0, failed = 0, hit = 0;
    for (const it of list) {
      const id = key(it); let txt;
      try { txt = JSON.stringify(get(base + seg + "/" + encodeURIComponent(id))); read++; } catch (e) { failed++; txt = JSON.stringify(it); }
      if (wordRe.test(txt.replace(/\\+"/g, '"'))) { hit++; found.push({ type: label, name: nm(it), id }); }
    }
    console.log(label.padEnd(20) + " listed " + String(list.length).padStart(4) + "  read " + String(read).padStart(4) + "  failed " + failed + "  uses " + FIELD + ": " + hit);
    if (failed) notes.push(label + ": " + failed + " definitions could not be read");
  }
  console.log("\nDocumented-API result — places that mention " + FIELD + ": " + found.length);
  found.forEach(f => console.log("  [" + f.type + "] " + f.name));
  const rep = { field: FIELD, org: ORG, api: VER, found, notes };
  if (TF) {
    const toolN = fs.readFileSync(TF, "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean), lc = s => String(s).toLowerCase();
    const ref = found.map(f => lc(f.name)), tl = toolN.map(lc);
    rep.missedByTool = found.filter(f => tl.indexOf(lc(f.name)) < 0 && tl.indexOf(lc(f.id)) < 0).map(f => f.type + ": " + f.name);
    rep.extraInTool = toolN.filter(n => ref.indexOf(lc(n)) < 0 && !found.some(f => lc(f.id) === lc(n)));
    console.log("\nCOMPARISON with the tool (" + toolN.length + " names):\n  MATCH: " + (found.length - rep.missedByTool.length) + "\n  MISSED BY TOOL: " + rep.missedByTool.length + rep.missedByTool.map(x => "\n    - " + x).join("") + "\n  EXTRA IN TOOL (tool says used, REST text-search did not): " + rep.extraInTool.length + rep.extraInTool.map(x => "\n    - " + x).join(""));
    console.log("\nNote: EXTRA can be legitimate (e.g. a mapping or rule the REST body names differently) — inspect each. MISSED BY TOOL is a real bug: send it to me.");
  }
  if (notes.length) console.log("\nCAVEATS:\n  " + notes.join("\n  "));
  fs.writeFileSync("field-deps-rest-report.json", JSON.stringify(rep, null, 2)); console.log("\nReport: field-deps-rest-report.json");
})();
