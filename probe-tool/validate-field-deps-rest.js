#!/usr/bin/env node
/* Field Dependencies — INDEPENDENT validator using ONLY Salesforce's DOCUMENTED Data 360 Connect REST API (/ssot/...).
 * Never touches the bookmarklet or Aura. Lists every Segment / Identity Resolution / Calculated Insight / Activation /
 * Data Stream / Data Transform (ALL pages, ALL data spaces you can access), reads each full definition, and whole-word
 * searches it for your field. Read-only (GET only). Fast: gets a token from `sf` ONCE, then calls the REST API directly, in parallel.
 *
 * RUN:   sf org login web --alias <alias>       (once; see `sf org list`)
 *        node validate-field-deps-rest.js --org <alias> --field BirthDt__c [--tool-file tool-names.txt] [--space <dataSpace>] [--par 6] [--api v67.0]
 * tool-names.txt = the Name column of the tool's Excel export, one per line.
 */
const { execFileSync, exec } = require("child_process"), fs = require("fs");
const A = process.argv.slice(2), arg = (n, d) => { const i = A.indexOf("--" + n); return i >= 0 ? A[i + 1] : d; };
const ORG = arg("org"), FIELD = arg("field"), ONLY_SPACE = arg("space", ""), VER = arg("api", "v67.0"), TF = arg("tool-file", ""), PAR = Math.max(1, +arg("par", 6)), DMO = arg("dmo", "");
if (!ORG || !FIELD) { console.error("Usage: node validate-field-deps-rest.js --org <alias> --field <FieldApiName> [--tool-file names.txt] [--space <dataSpace>] [--dmo <DmoApiName e.g. TDI_Individual__dlm>] [--par 6]"); process.exit(1); }
const esc = FIELD.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), wordRe = new RegExp("(^|[^A-Za-z0-9_])" + esc + "($|[^A-Za-z0-9_])", "i");
const win = process.platform === "win32";
function sf(args) { return win ? execFileSync("sf.cmd", args.map(a => /[\s"&|<>^]/.test(a) ? JSON.stringify(a) : a), { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, shell: true }) : execFileSync("sf", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }); }
function parseJson(out) { const i = out.indexOf("{"), j = out.indexOf("["); const k = i < 0 ? j : j < 0 ? i : Math.min(i, j); return JSON.parse(out.slice(k)); }
const q = a => (/[\s"&|<>^]/.test(a) ? JSON.stringify(a) : a);
function sfAsync(args) { return new Promise((res, rej) => exec((win ? "sf.cmd " : "sf ") + args.map(q).join(" "), { maxBuffer: 256 * 1024 * 1024 }, (e, so, se) => e ? rej(new Error(String(se || e.message).replace(/Warning:[^\n]*beta[^\n]*\n?/g, "").trim().slice(0, 300))) : res(so))); }
let TOKEN = "", INST = "", MODE = "fetch";
function login() {
  try { const r = parseJson(sf(["org", "display", "--target-org", ORG, "--json"])).result; TOKEN = r.accessToken; INST = r.instanceUrl; if (!TOKEN || !INST) throw new Error("no accessToken/instanceUrl returned"); }
  catch (e) { console.error("Cannot get a session for org '" + ORG + "' from the Salesforce CLI. Check `sf org list` (status must be Connected) and the --org alias.\n" + String(e.message || e).split("\n")[0]); process.exit(2); }
}
async function get(path) {
  if (MODE === "fetch") {
    const r = await fetch(INST + path, { headers: { Authorization: "Bearer " + TOKEN, Accept: "application/json" } });
    const t = await r.text(); if (!r.ok) throw new Error("HTTP " + r.status + " " + t.slice(0, 160).replace(/\s+/g, " ")); return JSON.parse(t);
  }
  return parseJson(await sfAsync(["api", "request", "rest", path, "--target-org", ORG]));
}
async function pool(items, fn, n) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }
const base = "/services/data/" + VER + "/ssot/";
const TYPES = [["Segment", "segments", "batchSize", true], ["Identity Resolution", "identity-resolutions", "", false], ["Calculated Insight", "calculated-insights", "batchSize", true], ["Activation", "activations", "batchSize", false], ["Data Stream", "data-streams", "limit", false], ["Data Transform", "data-transforms", "limit", false]];
function items(r) { if (Array.isArray(r)) return r; let best = []; (function w(o, d) { if (!o || typeof o !== "object" || d > 3) return; for (const k in o) { const v = o[k]; if (Array.isArray(v) && v.length && typeof v[0] === "object" && v.length > best.length) best = v; else if (v && typeof v === "object") w(v, d + 1); } })(r, 0); return best; }
const nm = o => o.label || o.displayName || o.name || o.apiName || o.developerName || o.id;
const key = o => o.id || o.recordId || o.apiName || o.developerName || o.name;
const dkey = o => o.apiName || o.developerName || o.name || o.id;
async function listAll(seg, sizeParam, space) {
  const out = [], size = 200; let off = 0, pages = 0;
  while (pages < 500) {
    const q = []; if (sizeParam) { q.push(sizeParam + "=" + size); q.push("offset=" + off); } if (space) q.push("dataspace=" + encodeURIComponent(space));
    const r = await get(base + seg + (q.length ? "?" + q.join("&") : "")); const it = items(r); out.push.apply(out, it); pages++;
    if (!sizeParam || it.length < size) break; off += it.length;
  }
  return out;
}
(async () => {
  login();
  try { await get(base + "data-spaces?limit=1"); } catch (e) { if (/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|certificate|HTTP 40[13]|INVALID_AUTH/i.test(String(e.message || e) + String(e.cause || ""))) { MODE = "sf"; console.log("(direct call not accepted here [" + String(e.message || e).slice(0, 60) + "] — using `sf api request` instead, run in parallel)"); } }
  console.log("Org " + ORG + " · API " + VER + " · mode " + MODE + " · parallel " + PAR);
  let spaces = [];
  try { spaces = items(await get(base + "data-spaces?limit=200")).map(s => s.name || s.apiName || s.developerName || s.id).filter(Boolean); } catch (e) { console.log("!! could not list data spaces (" + String(e.message || e).slice(0, 100) + ") — only the default space will be checked for segments/CIs"); }
  if (ONLY_SPACE) spaces = [ONLY_SPACE]; if (!spaces.length) spaces = ["default"];
  console.log("Data spaces to check: " + spaces.join(", "));
  const found = [], notes = [];
  for (const [label, seg, sizeParam, spaceAware] of TYPES) {
    const byId = {}; let err = "";
    for (const sp of (spaceAware ? spaces : [""])) {
      try { (await listAll(seg, sizeParam, sp)).forEach(x => { const id = key(x); if (id && !byId[id]) byId[id] = Object.assign({ __space: sp }, x); }); }
      catch (e) { err += (err ? "; " : "") + (sp ? "[" + sp + "] " : "") + String(e.message || e).split("\n")[0].slice(0, 160); }
    }
    const list = Object.keys(byId).map(k => byId[k]);
    if (err) { notes.push(label + ": LIST PROBLEM — " + err); console.log("!! " + label + ": list problem (" + err + ")"); if (!list.length) continue; }
    let read = 0, failed = 0, hit = 0, done = 0; const errs = [];
    await pool(list, async it => {
      const id = key(it); let txt;
      try { txt = JSON.stringify(await get(base + seg + "/" + encodeURIComponent(dkey(it) || id))); read++; } catch (e) { try { txt = JSON.stringify(await get(base + seg + "/" + encodeURIComponent(id))); read++; } catch (e2) { failed++; if (errs.length < 3) errs.push(nm(it) + ": " + String(e2.message || e2).slice(0, 100)); txt = JSON.stringify(it); } }
      if (wordRe.test(txt.replace(/\\+"/g, '"'))) { hit++; found.push({ type: label, name: nm(it), id, space: it.__space || "" }); }
      if (++done % 10 === 0 || done === list.length) process.stdout.write("\r  " + label + " " + done + "/" + list.length + "   ");
    }, PAR);
    console.log("\r" + label.padEnd(20) + " listed " + String(list.length).padStart(4) + "  read " + String(read).padStart(4) + "  failed " + failed + "  uses " + FIELD + ": " + hit + "          ");
    if (failed) notes.push(label + ": " + failed + " definitions could not be read (" + errs.join(" | ") + ")");
  }
  if (DMO) {   // documented, DATA-SPACE-SPECIFIC: DLO->DMO field mappings of this DMO in each data space
    let tot = 0, bad = 0;
    for (const sp of spaces) {
      try { const txt = JSON.stringify(await get(base + "data-model-object-mappings?dmoDeveloperName=" + encodeURIComponent(DMO) + "&dataspace=" + encodeURIComponent(sp)));
        const maps = items(JSON.parse(txt)); tot += maps.length;
        maps.forEach(m => { const t = JSON.stringify(m).replace(/\\+"/g, '"'); if (wordRe.test(t)) found.push({ type: "DMO field mapping", name: (m.sourceEntityDeveloperName || m.dloDeveloperName || m.developerName || m.name || m.id || "mapping") + " -> " + DMO, id: m.id || m.developerName || "", space: sp }); });
        if (!maps.length && wordRe.test(txt)) found.push({ type: "DMO field mapping", name: "(mapping response) -> " + DMO, id: "", space: sp });
      } catch (e) { bad++; notes.push("DMO mappings [" + sp + "]: " + String(e.message || e).slice(0, 120)); }
    }
    console.log("DMO field mappings".padEnd(20) + " data spaces checked " + (spaces.length - bad) + " of " + spaces.length + "  mappings read " + tot);
  }
  console.log("\nDocumented-API result — places that mention " + FIELD + ": " + found.length);
  found.forEach(f => console.log("  [" + f.type + "] " + f.name + (f.space ? "  (space: " + f.space + ")" : "")));
  const rep = { field: FIELD, org: ORG, api: VER, spaces, found, notes };
  if (TF) {
    const toolN = fs.readFileSync(TF, "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean), lc = s => String(s).toLowerCase();
    const nz = x => lc(x).replace(/\s*->.*$/, "").replace(/__(dll|dlm|c|dll_)$/i, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");   // stream "A-b" == DLO "A_b__dll"
    const ref = found.map(f => nz(f.name)), tl = toolN.map(nz);
    rep.missedByTool = found.filter(f => tl.indexOf(nz(f.name)) < 0 && tl.indexOf(nz(f.id)) < 0).map(f => f.type + ": " + f.name);
    rep.extraInTool = toolN.filter(n => ref.indexOf(nz(n)) < 0 && !found.some(f => nz(f.id) === nz(n)));
    console.log("\nCOMPARISON with the tool (" + toolN.length + " names):\n  MATCH: " + (found.length - rep.missedByTool.length) + "\n  MISSED BY TOOL: " + rep.missedByTool.length + rep.missedByTool.map(x => "\n    - " + x).join("") + "\n  EXTRA IN TOOL (tool says used, REST text-search did not): " + rep.extraInTool.length + rep.extraInTool.map(x => "\n    - " + x).join(""));
    console.log("\nMISSED BY TOOL is a real gap — send it to me. EXTRA can be legitimate (e.g. stream mappings are not always in the stream definition body) — inspect each.");
  }
  if (notes.length) console.log("\nCAVEATS:\n  " + notes.join("\n  "));
  fs.writeFileSync("field-deps-rest-report.json", JSON.stringify(rep, null, 2)); console.log("\nReport: field-deps-rest-report.json");
})().catch(e => { console.error("Unexpected error: " + (e && e.stack || e)); process.exit(3); });
