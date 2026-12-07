/* Field Dependencies — VALIDATOR (read-only). Cross-checks what the tool reports against an INDEPENDENT pass:
 *   • its own list reader (pages through Salesforce's list API itself, never uses the tool's lister)
 *   • its own matcher (plain whole-word text search over the raw definition — not the tool's tokenizer)
 * HOW TO RUN (works in a VDI, nothing to install):
 *   1. In Salesforce open Data 360 (any page), click the Data 360 Inspector bookmarklet (DEV build) once so it is loaded.
 *   2. Browser DevTools → Console (F12). If it asks, type: allow pasting
 *   3. Also open Field Dependencies once (it loads the org's data spaces). Edit the 3 lines under CONFIG below, paste this whole file, press Enter. Wait for "VALIDATION DONE" (a few minutes on big orgs).
 *   A JSON report downloads automatically. Nothing in Salesforce is changed (only get/load/list calls).
 */
(async function () {
  /* ───── CONFIG ───── */
  var FIELD = "Email__c";            // the field API name you want to validate
  var OBJECT = "";                   // optional object API name (e.g. UnifiedIndividual__dlm)
  var EXPECT = [];                   // OPTIONAL names you KNOW use the field, e.g. ["My Segment", "CI_Email_Rollup"] — the tool must find every one
  var DATA_SPACE = "";               // "" = all data spaces; or one data space API name
  var SPACES = [];                   // OPTIONAL extra data space API names to try for stream mappings
  /* ───── END CONFIG ───── */
  var W = window.__dcWhereUsed;
  if (!W || !W.call || !W.core) { console.error("Click the Data 360 Inspector bookmarklet (DEV build) first, then paste this script again."); return; }
  var T = W.core.TYPES, ORDER = W.core.ORDER, call = W.call, LOG = function (m) { console.log("%c" + m, "color:#0ea5e9"); };
  var esc = FIELD.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var wordRe = new RegExp("(^|[^A-Za-z0-9_])" + esc + "($|[^A-Za-z0-9_])", "i");
  function raw(rv) { return (JSON.stringify(rv) || "").replace(/\\+"/g, '"').replace(/\\n/g, "\n").replace(/\\\\/g, "\\"); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pool(items, fn, n) { var i = 0, out = []; return Promise.all(Array.from({ length: n || 3 }, function () { return (function next() { if (i >= items.length) return Promise.resolve(); var k = i++; return Promise.resolve(fn(items[k], k)).then(function (v) { out[k] = v; }, function (e) { out[k] = { __err: String(e && e.message || e) }; }).then(next); })(); })).then(function () { return out; }); }

  /* 1. INDEPENDENT LIST: page through the list API ourselves */
  async function listAll(k) {
    var t = T[k], ids = {}, tok = null, page = 0, total = null, err = "";
    do {
      var q = { fields: [t.entity + ".Id", t.entity + ".Name"], pageSize: 50 }; if (tok) q.pageToken = tok;
      var r = await call("aura://ListUiController/ACTION$postListRecordsByName", { objectApiName: t.entity, listViewApiName: t.view, listRecordsQuery: q });
      if (r.state !== "SUCCESS") { err = JSON.stringify(r.error || r).slice(0, 160); break; }
      var rv = r.returnValue; if (page === 0 && typeof rv.count === "number") total = rv.count;
      (rv.records || []).forEach(function (x) { if (x && x.id && x.id.indexOf(t.prefix) === 0) ids[x.id] = (x.fields && x.fields.Name && (x.fields.Name.value || x.fields.Name.displayValue)) || x.id; });
      tok = rv.nextPageToken || null; page++;
    } while (tok && page < 400);
    return { ids: ids, total: total, err: err };
  }

  /* 2. INDEPENDENT DEFINITION READ */
  var DM = "serviceComponent://ui.cdp.components.controllers.";
  async function def(k, id, spaces) {
    if (k === "segment") { var r = await call("aura://RecordUiController/ACTION$getRecordWithFields", { recordId: id, fields: ["MarketSegment.IncludeCriteria", "MarketSegment.ExcludeCriteria"] }); return r.state === "SUCCESS" ? raw(r.returnValue) : null; }
    if (k === "ir") { var a = await call(DM + "identityResolution.IdentityResolutionController/ACTION$getReconciliationRules", { identityResolutionId: id }), b = await call(DM + "identityResolution.IdentityResolutionController/ACTION$getMatchRules", { identityResolutionId: id }); return (a.state === "SUCCESS" || b.state === "SUCCESS") ? raw([a.returnValue, b.returnValue]) : null; }
    if (k === "ci") { var c = await call(DM + "CalculatedInsightController/ACTION$getCalculatedInsightRecordDetails", { recordId: id }); return c.state === "SUCCESS" ? raw(c.returnValue) : null; }
    if (k === "activation") { var d = await call(DM + "MarketSegmentActivationController/ACTION$load", { marketSegmentActivationId: id }); return d.state === "SUCCESS" ? raw(d.returnValue) : null; }
    if (k === "mapping") {
      var own = []; var m = await call(DM + "datastreams.DataStreamDLOCommonController/ACTION$getDataModelingInfoWithDataSpace", { recordId: id });
      if (m.state === "SUCCESS") (function w(o, dp) { if (!o || typeof o !== "object" || dp > 10) return; for (var kk in o) { var v = o[kk]; if (/^data[_ ]?space(name|apiname|developername)?$/i.test(kk) && typeof v === "string" && v && own.indexOf(v) < 0) own.push(v); else if (v && typeof v === "object") w(v, dp + 1); } })(m.returnValue, 0);
      var txt = [], ok = false, cand = own.concat(spaces).filter(function (x, i, A) { return x && A.indexOf(x) === i; });
      for (var i = 0; i < cand.length; i++) { var e = await call(DM + "datastreams.DataModelingController/ACTION$getDSE", { recordId: id, dataSpaceName: cand[i] }); if (e.state === "SUCCESS") { ok = true; txt.push(raw(e.returnValue)); } }
      return ok ? txt.join("\n") : null;
    }
  }

  LOG("Validating " + FIELD + (OBJECT ? " on " + OBJECT : "") + " …step 1/3: running the tool's own scan");
  var tool = await W.core.scan({ field: FIELD, object: OBJECT, dataSpace: DATA_SPACE, allSpaces: SPACES, mapSpace: "", types: ORDER, isCancelled: function () { return false; } });
  var toolHit = {}; tool.results.forEach(function (r) { toolHit[r.type + ":" + r.id] = r; });

  LOG("step 2/3: independent pass (own list reader + own text matcher)");
  var rep = { field: FIELD, object: OBJECT, when: new Date().toISOString(), types: {}, missed: [], extra: [], expectMissing: [], toolVerdict: W.core.verdict(tool) };
  var spacesFromTool = SPACES.slice();
  try { Array.prototype.forEach.call(document.querySelectorAll("#dc-wu-panel select option"), function (o) { if (o.value && !/^__/.test(o.value) && spacesFromTool.indexOf(o.value) < 0) spacesFromTool.push(o.value); }); } catch (e) {}   // data spaces the open Field Dependencies panel already loaded from the org
  rep.dataSpacesTried = spacesFromTool.slice();
  for (var ki = 0; ki < ORDER.length; ki++) {
    var k = ORDER[ki], L = await listAll(k);
    Object.keys(toolHit).filter(function (x) { return x.indexOf(k + ":") === 0; }).forEach(function (x) { var id = x.slice(k.length + 1); if (!(id in L.ids)) L.ids[id] = toolHit[x].name || id; });   // always re-read what the tool reported, even if our own list missed it
    var ids = Object.keys(L.ids);
    var res = await pool(ids, function (id) { return def(k, id, spacesFromTool); }, 3);
    var exact = [], substr = 0, unread = 0;
    ids.forEach(function (id, i) {
      var tx = res[i]; if (!tx || tx.__err) { unread++; return; }
      var hit = wordRe.test(tx); if (hit) exact.push(id); else if (tx.toLowerCase().indexOf(FIELD.toLowerCase()) >= 0) substr++;
    });
    var st = tool.stats[k] || {};
    var toolIds = Object.keys(toolHit).filter(function (x) { return x.indexOf(k + ":") === 0; }).map(function (x) { return x.slice(k.length + 1); });
    var missed = exact.filter(function (id) { return toolIds.indexOf(id) < 0; }), extra = toolIds.filter(function (id) { return exact.indexOf(id) < 0 && !(toolHit[k + ":" + id] || {}).possible; });
    if (L.err) missed = [];   // cannot judge misses when our own list failed
    missed.forEach(function (id) { rep.missed.push({ type: k, id: id, name: L.ids[id] }); }); extra.forEach(function (id) { rep.extra.push({ type: k, id: id, name: L.ids[id] }); });
    rep.types[k] = { listedHere: ids.length, listApiReportedTotal: L.total, listError: L.err || undefined, toolListed: st.listed, toolRead: st.read, toolFailed: st.failed, unreadHere: unread, exactHitsHere: exact.length, toolHits: toolIds.length, listInconclusive: (!!L.err || L.total === 0) ? "our own list view could not be read — misses cannot be judged for this type" : undefined, substringOnly: substr, missedByTool: missed.length, extraInTool: extra.length };
    LOG("  " + T[k].label + ": listed " + ids.length + " (tool " + st.listed + "), exact uses " + exact.length + " (tool " + toolIds.length + "), missed " + missed.length + ", extra " + extra.length);
  }
  LOG("step 3/3: expected names");
  EXPECT.forEach(function (nm) { if (!tool.results.some(function (r) { return String(r.name).toLowerCase() === String(nm).toLowerCase(); })) rep.expectMissing.push(nm); });
  rep.listCountMismatch = ORDER.filter(function (k) { var x = rep.types[k]; return x.toolListed != null && x.listedHere !== x.toolListed && !(DATA_SPACE); });
  rep.pass = !rep.missed.length && !rep.extra.length && !rep.expectMissing.length && !rep.listCountMismatch.length;
  console.table(rep.types);
  if (rep.missed.length) console.warn("MISSED by the tool (a real bug, or the tool warned about it):", rep.missed);
  if (rep.extra.length) console.warn("EXTRA in the tool (not a whole-word match in the raw definition):", rep.extra);
  if (rep.expectMissing.length) console.warn("EXPECTED but not found by the tool:", rep.expectMissing);
  if (rep.listCountMismatch.length) console.warn("List counts differ from the tool for:", rep.listCountMismatch);
  console.log("%c" + (rep.pass ? "VALIDATION DONE — PASS: tool and independent pass agree." : "VALIDATION DONE — DIFFERENCES FOUND (see above). Tool warnings: " + JSON.stringify(tool.warnings).slice(0, 400)), "font-weight:bold;color:" + (rep.pass ? "#16a34a" : "#dc2626"));
  try { var blob = new Blob([JSON.stringify(rep, null, 2)], { type: "application/json" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "field-deps-validation-" + FIELD + ".json"; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {}
  window.__dcValidation = rep;
})();
