// Where-used core — BEHAVIOR test: extracts the real dcWhereUsedCore from the source and runs it against a fake Salesforce.
//   node test/where-used.test.js
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "console-decorate.extension.js"), "utf8");
const m = /\/\* WU-CORE-BEGIN \*\/([\s\S]*?)\/\* WU-CORE-END \*\//.exec(src);
if (!m) { console.log("✗ core markers missing"); process.exit(1); }
const core = new Function(m[1] + "; return dcWhereUsedCore;")();
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log("  ✓ " + n)) : (fail++, console.log("  ✗ " + n + (x ? " → " + x : ""))); };
const F = "Account_Notes__c", O = "UnifiedIndividual__dlm";
const SEG = ["1sgAAAAAAAAAAAA1", "1sgAAAAAAAAAAAA2"], IR = ["1irAAAAAAAAAAAA1"], CI = ["0kXAAAAAAAAAAAA1", "0kXAAAAAAAAAAAA2"], ACT = ["85RAAAAAAAAAAAA1"], DS = ["1dsAAAAAAAAAAAA1", "1dsAAAAAAAAAAAA2"];
function mk(over) {
  const calls = [];
  const env = { store: {}, now: () => Date.now(), calls,
    call(d, p) { calls.push(d.split("/ACTION$")[1]); const o = over && over(d, p); if (o) return Promise.resolve(o);
      const a = d.split("/ACTION$")[1], S = (rv) => ({ state: "SUCCESS", returnValue: rv });
      if (a === "getListInfosByObjectName") return Promise.resolve(S({ lists: [{ apiName: "__Recent", label: "Recently Viewed" }, { apiName: "AllItems", label: "All Items" }] }));
      if (a === "getItems" && !/^(__Recent|AllItems)$/.test(p.filterName)) return Promise.resolve({ state: "ERROR", error: [{ message: "no such list view" }] });
      if (a === "getItems") { const e = p.entityName, ids = { MarketSegment: SEG, IdentityResolution: IR, MktCalculatedInsight: CI, DataStream: DS }[e] || [];
        return Promise.resolve(S({ result: p.offset ? [] : ids.map((id, i) => ({ record: { Id: id, Name: e + " #" + i } })) })); }
      if (a === "getRecord") return Promise.resolve(S({ record: "{\\\"IncludeCriteria\\\":\\\"{\\\\\\\"objectApiName\\\\\\\":\\\\\\\"" + O + "\\\\\\\",\\\\\\\"fieldApiName\\\\\\\":\\\\\\\"" + (p.recordDescriptor.indexOf(SEG[0]) === 0 ? F : "Other__c") + "\\\\\\\"}\\\"}" }));
      if (a === "getReconciliationRules") return Promise.resolve(S({ rules: [{ sourceFieldDevName: F }] }));
      if (a === "getMatchRules") return Promise.resolve(S({ rules: [] }));
      if (a === "getCalculatedInsightRecordDetails") return Promise.resolve(S({ sql: p.recordId === CI[0] ? "SELECT\\nIndividual." + F + " AS x FROM " + O : "SELECT Other__c FROM T" }));
      if (a === "loadMarketSegmentActivationsHistory") return Promise.resolve(S({ items: p.MarketSegmentActivationsHistoryUiRequest.marketSegmentId === SEG[0] ? [{ id: ACT[0], name: "Act One" }] : [] }));
      if (a === "load") return Promise.resolve(S({ attrs: [{ attributeName: F, queryPath: O + "." + F }] }));
      if (a === "getDSE") return Promise.resolve(S({ m: p.recordId === DS[0] ? [{ source: { entityName: "DLO_x__dll", fieldName: "acct_ml" }, target: { entityName: O, fieldName: F } }, { source: { entityName: "DLO_x__dll", fieldName: "a" }, target: { entityName: O, fieldName: "Other__c" } }] : [] }));
      return Promise.resolve({ state: "ERROR", error: [{ message: "unexpected " + a }] }); },
    callMany() { return Promise.reject(new Error("batch not expected")); } };
  return env;
}
(async () => {
  console.log("\n1. full scan finds each component type, by name, and ignores non-users");
  let env = mk(), res = await core(env).scan({ field: F, object: O, dataSpace: "default" });
  const by = {}; res.results.forEach(r => (by[r.type] = by[r.type] || []).push(r));
  ok("segment: only the using one", by.segment && by.segment.length === 1 && by.segment[0].id === SEG[0], JSON.stringify(by.segment));
  ok("segment name harvested from list", by.segment && /MarketSegment #0/.test(by.segment[0].name));
  ok("IR found via reconciliation rule", by.ir && by.ir.length === 1 && /reconciliation/.test(by.ir[0].details.join()));
  ok("CI: SQL with escaped \\n before the field still matches; the other CI does not", by.ci && by.ci.length === 1 && by.ci[0].id === CI[0], JSON.stringify(by.ci));
  ok("activation discovered via its segment history, then matched", by.activation && by.activation.length === 1 && by.activation[0].id === ACT[0]);
  ok("mapping shows source → target; unrelated mapping excluded", by.mapping && by.mapping.length === 1 && /DLO_x__dll\.acct_ml\s+→\s+Target UnifiedIndividual__dlm\.Account_Notes__c/.test(by.mapping[0].details[0]) && by.mapping[0].details.length === 1);
  ok("coverage stats say how many were read", res.stats.segment.read === 2 && res.stats.ci.read === 2 && res.stats.mapping.read === 2);
  ok("'All' list view preferred over recent", env.calls.indexOf("getListInfosByObjectName") >= 0 && res.warnings.every(w => !/RECENTLY/.test(w)));

  console.log("\n2. field boundary: a longer field name must NOT match");
  res = await core(mk()).scan({ field: "Notes__c", dataSpace: "default" });
  ok("Notes__c does not match Account_Notes__c anywhere", res.results.length === 0, JSON.stringify(res.results.map(r => r.type)));

  console.log("\n3. cache: second scan of a different field makes no read calls");
  env = mk(); const c = core(env); await c.scan({ field: F, dataSpace: "default" }); const n1 = env.calls.filter(x => x !== "getItems" && x !== "getListInfosByObjectName" && x !== "loadMarketSegmentActivationsHistory").length; env.calls.length = 0;
  res = await c.scan({ field: "Other__c", dataSpace: "default" });
  const reads = env.calls.filter(x => ["getRecord", "getReconciliationRules", "getMatchRules", "getCalculatedInsightRecordDetails", "load", "getDSE"].indexOf(x) >= 0).length;
  ok("zero component reads on rescan (n1=" + n1 + ")", reads === 0 && n1 > 0, "reads=" + reads);
  ok("and still finds Other__c (segment 2, CI 2, mapping)", res.results.filter(r => r.type === "segment").length === 1 && res.results.some(r => r.type === "ci") && res.results.some(r => r.type === "mapping"));

  console.log("\n4. failures are never reported as clean");
  res = await core(mk((d) => /getCalculatedInsightRecordDetails/.test(d) ? { state: "ERROR", error: [{ message: "bad params" }] } : null)).scan({ field: F, dataSpace: "default", types: ["ci"] });
  ok("CI read failure → warning says UNKNOWN, no result claimed", res.results.length === 0 && res.warnings.some(w => /UNKNOWN/.test(w) && /bad params/.test(w)), JSON.stringify(res.warnings));
  res = await core(mk((d, p) => /getItems/.test(d) ? { state: "ERROR", error: [{ message: "no list" }] } : null)).scan({ field: F, types: ["ir"] });
  ok("listing failure → UNKNOWN warning", res.warnings.some(w => /could not list/.test(w) && /UNKNOWN/.test(w)));
  res = await core(mk((d) => /getRecord/.test(d) ? { state: "SUCCESS", returnValue: { nothing: 1 } } : null)).scan({ field: F, types: ["segment"] });
  ok("segment response lacking criteria is a failure, not 'clean'", res.stats.segment.failed > 0 && res.warnings.some(w => /UNKNOWN/.test(w)));

  console.log("\n4b. verdict is never 'clean' unless something was read and nothing skipped");
  const vd = core(mk()).verdict;
  ok("nothing read → unknown", vd({ field: "X", results: [], warnings: ["w"], stats: { ci: { read: 0 } } }).level === "unknown");
  ok("read some + warning → unknown", vd({ field: "X", results: [], warnings: ["w"], stats: { ci: { read: 3 } } }).level === "unknown");
  ok("read all, no warning → clean", vd({ field: "X", results: [], warnings: [], stats: { ci: { read: 3 } } }).level === "clean");
  ok("hits → found", vd({ field: "X", results: [{}], warnings: [], stats: { ci: { read: 3 } } }).level === "found");

  console.log("\n4c. same field name on a DIFFERENT object is only POSSIBLE, never confirmed");
  { const rO = await core(mk()).scan({ field: F, object: O, dataSpace: "default", types: ["segment", "ir", "ci", "activation"] });
    const rX = await core(mk()).scan({ field: F, object: "Some_Other__dlm", dataSpace: "default", types: ["segment", "ir", "ci", "activation"] });
    const rN = await core(mk()).scan({ field: F, object: "", dataSpace: "default", types: ["segment", "ir", "ci", "activation"] });
    ok("no object given: nothing is marked possible", rN.results.length > 0 && rN.results.every(r => !r.possible));
    ok("other object: every definition-based hit is marked possible", rX.results.length > 0 && rX.results.every(r => r.possible === true), JSON.stringify(rX.results.map(r => [r.type, r.possible])));
    ok("other object: verdict is NOT a confirmed find", core(mk()).verdict(rX).level === "unknown" && /possible/.test(core(mk()).verdict(rX).text), core(mk()).verdict(rX).text);
    ok("right object: results keep their confirmed/possible split consistently", rO.results.every(r => r.possible === r.details.every(d => /object not shown/.test(d))));
    const rM = await core(mk()).scan({ field: F, object: "Some_Other__dlm", dataSpace: "default", types: ["mapping"] });
    ok("mapping with another object: strict, no hits at all", rM.results.length === 0); }

  console.log("\n5. cancel + recent-only warning");
  let k = 0; res = await core(mk()).scan({ field: F, dataSpace: "default", isCancelled: () => ++k > 6 });
  ok("cancel returns a partial result flagged cancelled", res.cancelled === true);
  res = await core(mk((d) => /getListInfos/.test(d) ? { state: "ERROR", error: [{ message: "x" }] } : null)).scan({ field: F, types: ["ir"] });
  ok("no 'All' list → says only RECENT items were listed", res.warnings.some(w => /only recently viewed/i.test(w)));
  console.log("\n6. names resolved for hits when list rows have none");
  res = await core(mk((d, p) => /getItems/.test(d) && !/AllItems|__Recent/.test(p.filterName || "") ? null : /getItems/.test(d) ? { state: "SUCCESS", returnValue: { rows: (p.offset ? [] : IR).map(id => ({ Id: id })) } } : /getRecordWithFields/.test(d) ? { state: "SUCCESS", returnValue: { fields: { Name: { value: "My IR Ruleset" } } } } : null)).scan({ field: F, types: ["ir"] });
  ok("hit shows the real name, not the id", res.results.length > 0 && res.results.every(r => r.name === "My IR Ruleset"));
  console.log("\n7. server returns fewer rows per page than asked → still lists everything");
  const MANY = Array.from({ length: 45 }, (_, i) => "1ir" + String(i).padStart(12, "A"));
  res = await core(mk((d, p) => /getItems/.test(d) && /AllItems/.test(p.filterName) ? { state: "SUCCESS", returnValue: { rows: MANY.slice(p.offset, p.offset + 20).map(id => ({ Id: id, Name: "n" + id })) } } : null)).scan({ field: F, types: ["ir"] });
  ok("all 45 listed despite 20-per-page", res.stats.ir.listed >= 45);
  ok("per-view counts are reported", (res.notes || []).some(n => /AllItems.*45/.test(n)));
  console.log("\n8. standard list API pages by nextPageToken to the end (filter honoured)");
  const BIG = Array.from({ length: 120 }, (_, i) => "1sg" + String(i).padStart(12, "B"));
  res = await core(mk((d, p) => { if (!/postListRecordsByName/.test(d)) return /getItems/.test(d) ? { state: "SUCCESS", returnValue: { rows: BIG.slice(0, 17).map(id => ({ Id: id })) } } : null;
    const off = +(p.listRecordsQuery.pageToken || 0), pg = 50, rows = BIG.slice(off, off + pg);
    return { state: "SUCCESS", returnValue: { count: 120, records: rows.map(id => ({ id, fields: { Name: { value: "seg " + id } } })), nextPageToken: off + pg < 120 ? String(off + pg) : null } }; })).scan({ field: F, types: ["segment"] });
  ok("all 120 segments listed, not just 17", res.stats.segment.listed === 120);

  console.log("\n6. All_* views first + data space filter");
  { const seen = []; const SP = { [SEG[0]]: "TDI", [SEG[1]]: "Other" };
    const ov = (d, p) => { if (!/postListRecordsByName/.test(d)) return null; seen.push(p.listViewApiName);
      if (p.objectApiName !== "MarketSegment") return { state: "SUCCESS", returnValue: { count: 0, records: [], nextPageToken: null } };
      if (p.listViewApiName !== "All_MarketSegments") return { state: "ERROR", error: [{ message: "bad view" }] };
      return { state: "SUCCESS", returnValue: { count: 2, nextPageToken: null, records: SEG.map(id => ({ id, fields: { Name: { value: "s" + id }, DataSpace: { value: { fields: { Name: { value: SP[id] } } } } } })) } }; };
    let e2 = mk(ov), r2 = await core(e2).scan({ field: F, object: O, dataSpace: "TDI", types: ["segment"] });
    ok("reads All_MarketSegments, never Recent", seen.indexOf("All_MarketSegments") >= 0 && seen.every(v => v === "All_MarketSegments") && e2.calls.indexOf("getListInfosByObjectName") < 0, seen.join());
    ok("data space filter: only TDI segment read", r2.stats.segment.listed === 1 && r2.stats.segment.read === 1, JSON.stringify(r2.stats.segment));
    ok("note says 1 of 2 belong to TDI", r2.notes.some(n => /data space "TDI": 1 of 2/.test(n)), r2.notes.join(" | "));
    r2 = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "", types: ["segment"] });
    ok("'' (all data spaces) scans both", r2.stats.segment.listed === 2);
    const ov2 = (d, p) => { if (!/postListRecordsByName/.test(d)) return null; return p.listViewApiName === "All_MarketSegments" ? { state: "SUCCESS", returnValue: { count: 2, nextPageToken: null, records: SEG.map(id => ({ id, fields: { Name: { value: "s" } } })) } } : null; };
    r2 = await core(mk(ov2)).scan({ field: F, object: O, dataSpace: "TDI", types: ["segment"] });
    ok("no space info in list → scans ALL and says so", r2.stats.segment.listed === 2 && r2.notes.some(n => /does not say which data space/.test(n)));
    ok("…and the result carries scopeWide so the UI can warn", Array.isArray(r2.scopeWide) && r2.scopeWide.indexOf("Segments") >= 0, JSON.stringify(r2.scopeWide));
    { // shape of the Identity Resolution page's own getItems reply: ids in returnValue, row data in the $Record cache
      const IR = ["1irKh000000oLqTIAU", "1irKh000000wkBSIAY"], NM = { [IR[0]]: "TDI", [IR[1]]: "default" };
      const rec = id => ({ IdentityResolution: { isPrimary: true, record: { apiName: "IdentityResolution", id, fields: { DataSpace: { displayValue: NM[id], value: { apiName: "DataSpace", fields: { Name: { displayValue: null, value: NM[id] } } } }, Name: { displayValue: null, value: "n" } } } } });
      const ovI = (d, p) => { if (/postListRecordsByName/.test(d)) return { state: "ERROR", error: [{ message: "no" }] };
        if (/getItems/.test(d)) return { state: "SUCCESS", returnValue: { recordIdActionsList: IR.map(recordId => ({ recordId })), hasMoreData: false }, cache: { [IR[0]]: rec(IR[0]), [IR[1]]: rec(IR[1]) } }; return null; };
      const ri = await core(mk(ovI)).scan({ field: F, object: O, dataSpace: "TDI", types: ["ir"] });
      ok("IR: data space read from the list call's record cache -> only TDI one scanned", ri.stats.ir.listed === 1, JSON.stringify(ri.stats.ir) + " " + ri.notes.join(" | "));
      ok("IR: no 'not applied' warning", ri.scopeWide.length === 0, JSON.stringify(ri.scopeWide)); }
    const ov3 = (d, p) => { if (!/postListRecordsByName/.test(d)) return null; return p.listViewApiName === "All_MarketSegments" ? { state: "ERROR", error: [{ message: "x" }] } : null; };
    r2 = await core(mk(ov3)).scan({ field: F, object: O, dataSpace: "", types: ["segment"] });
    ok("All view unreadable → warns and falls back", r2.warnings.some(w => /could not be read here/.test(w)) && r2.stats.segment.listed >= 1, r2.warnings.join(" | ")); }

  console.log("\n8. mappings are read in EVERY candidate data space and merged");
  { const spacesAsked = [];
    const ov = (d, p) => { if (!/getDSE/.test(d)) return null; spacesAsked.push(p.dataSpaceName);
      if (p.recordId !== DS[0]) return { state: "SUCCESS", returnValue: { m: [] } };
      if (p.dataSpaceName === "TDI") return { state: "SUCCESS", returnValue: { m: [{ source: { entityName: "DLO_x__dll", fieldName: "acct_ml" }, target: { entityName: O, fieldName: F } }] } };
      if (p.dataSpaceName === "Bad Label") return { state: "ERROR", error: [{ message: "no such space" }] };
      return { state: "SUCCESS", returnValue: { m: [] } }; };
    const r8 = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "Bad Label", mapSpace: "default", allSpaces: ["TDI", "default"], types: ["mapping"] });
    ok("mapping found even though the chosen space name was wrong/empty", r8.results.length === 1 && r8.results[0].id === DS[0], JSON.stringify(r8.results.map(r => r.id)));
    ok("all candidate spaces were asked", ["Bad Label", "default", "TDI"].every(x => spacesAsked.indexOf(x) >= 0), spacesAsked.join());
    ok("a space that errors does not fail the stream", r8.stats.mapping.failed === 0 && r8.stats.mapping.read === 2);
    ok("note shows per-space result", r8.notes.some(n => /TDI \(1 of 2 streams have mappings/.test(n)), r8.notes.join(" | ")); }
  console.log("\n9. page's own getItems (LIST) is unioned with the ui-api list");
  { const ACTS = Array.from({ length: 22 }, (_, i) => "85RAAAAAAAAAA" + String(100 + i)); const seenLayouts = [];
    const ov = (d, p) => {
      if (/getItems/.test(d)) { seenLayouts.push(p.layoutType + ":" + p.filterName); if (p.entityName !== "MarketSegmentActivation" || p.filterName !== "All_MarketSegmentActivations" || p.layoutType !== "LIST") return { state: "SUCCESS", returnValue: { result: [] } };
        const rows = ACTS.slice(p.offset, p.offset + 10); return { state: "SUCCESS", returnValue: { result: rows.map(id => ({ record: { Id: id, Name: "act " + id } })) } }; }
      if (/postListRecordsByName/.test(d)) return { state: "SUCCESS", returnValue: { count: 2, nextPageToken: null, records: ACTS.slice(0, 2).map(id => ({ id, fields: { Name: { value: "act" } } })) } };
      if (/loadMarketSegmentActivationsHistory/.test(d)) return { state: "SUCCESS", returnValue: { items: [] } };
      return null; };
    const r11 = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "", types: ["activation"] });
    ok("all 22 activations listed (page's call), not just the 2 the ui-api list gives", r11.stats.activation.listed === 22, JSON.stringify(r11.stats.activation));
    ok("getItems is sent with the LIST layout + the All view (what the page sends)", seenLayouts.indexOf("LIST:All_MarketSegmentActivations") >= 0 && seenLayouts.every(x => !/^SEARCH:All_/.test(x)), seenLayouts.join()); }
  { // chosen space IS the real one: mappings stored in OTHER spaces must not count
    const DSX = DS[0], mk2 = (spaceWithMap) => (d, p) => { if (/getDataModelingInfoWithDataSpace/.test(d)) return { state: "SUCCESS", returnValue: { info: { dataSpaceName: "TDI", other: 1 } } };
      if (!/getDSE/.test(d)) return null;
      return { state: "SUCCESS", returnValue: { m: p.dataSpaceName === spaceWithMap && p.recordId === DSX ? [{ source: { entityName: "DLO_x__dll", fieldName: "a" }, target: { entityName: O, fieldName: F } }] : [] } }; };
    const only = await core(mk(mk2("default"))).scan({ field: F, object: O, dataSpace: "TDI", allSpaces: ["TDI", "default"], types: ["mapping"] });
    ok("mapping stored only in ANOTHER data space is NOT reported when TDI is chosen", only.results.every(r => r.id !== DSX), JSON.stringify(only.results.map(r => r.id)));
    ok("…and the mapping scan is then reported as filtered (no 'not applied' for it)", only.scopeWide.indexOf("Data Stream mappings") < 0, JSON.stringify(only.scopeWide));
    const inn = await core(mk(mk2("TDI"))).scan({ field: F, object: O, dataSpace: "TDI", allSpaces: ["TDI", "default"], types: ["mapping"] });
    ok("mapping stored IN the chosen data space is reported", inn.results.some(r => r.id === DSX), JSON.stringify(inn.results.map(r => r.id))); }
  { const ov = (d, p) => { if (/getDataModelingInfoWithDataSpace/.test(d)) return { state: "SUCCESS", returnValue: { info: { dataSpaceName: "TDI", other: 1 } } };
      if (!/getDSE/.test(d)) return null;
      return { state: "SUCCESS", returnValue: { m: p.dataSpaceName === "TDI" && p.recordId === DS[0] ? [{ source: { entityName: "DLO_x__dll", fieldName: "a" }, target: { entityName: O, fieldName: F } }] : [] } }; };
    const r10 = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "TD Insurance", mapSpace: "default", allSpaces: ["TD Insurance", "default", "TDCT"], types: ["mapping"] });
    ok("data space API name comes from the stream itself (TDI never in the dropdown)", r10.results.length === 1 && r10.results[0].id === DS[0], JSON.stringify(r10.results.map(r => r.id)));
    ok("note shows what the streams reported", r10.notes.some(n => /report for themselves: TDI \(2\)/.test(n)), r10.notes.join(" | ")); }
  console.log("\n10. data space is NEVER guessed: only what the org / the stream reports is ever asked for");
  { const asked = []; const ov = (d, p) => { if (/getDataModelingInfoWithDataSpace/.test(d)) return { state: "SUCCESS", returnValue: { info: {} } };
      if (!/getDSE/.test(d)) return null; asked.push(p.dataSpaceName); return { state: "SUCCESS", returnValue: { m: [] } }; };
    const rg = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "", types: ["mapping"] });
    ok("nothing known about a data space: 'default' is NOT invented", asked.indexOf("default") < 0 && asked.every(x => x === undefined || x === ""), JSON.stringify(asked.slice(0, 5)));
    ok("and it says so instead of reporting a clean result", rg.warnings.length > 0 || rg.stats.mapping.read === 0 || rg.stats.mapping.failed > 0, JSON.stringify([rg.warnings, rg.stats.mapping]));
    asked.length = 0;
    await core(mk(ov)).scan({ field: F, object: O, dataSpace: "", allSpaces: ["Org_Space_A"], types: ["mapping"] });
    ok("a name the org reports (dropdown) is asked as given", asked.length > 0 && asked.every(x => x === "Org_Space_A"), JSON.stringify(asked.slice(0, 5))); }
  console.log("\n11. every feature honours the chosen data space (A / B / all)");
  { const SPC = { [SEG[0]]: "A", [SEG[1]]: "B", [CI[0]]: "A", [CI[1]]: "B", [DS[0]]: "A", [DS[1]]: "B", [IR[0]]: "B", [ACT[0]]: "B" };
    const LISTS = { MarketSegment: SEG, IdentityResolution: IR, MktCalculatedInsight: CI, DataStream: DS };
    const ov = (d, p) => { if (/getDataModelingInfoWithDataSpace/.test(d)) return { state: "SUCCESS", returnValue: { info: {} } };
      if (!/postListRecordsByName/.test(d)) return null;
      if (!/^All_/.test(p.listViewApiName)) return { state: "ERROR", error: [{ message: "bad view" }] };
      const ids = LISTS[p.objectApiName] || (/Activation/i.test(p.objectApiName) ? ACT : []);
      return { state: "SUCCESS", returnValue: { count: ids.length, nextPageToken: null, records: ids.map(id => ({ id, fields: { Name: { value: "n" + id }, DataSpace: { value: { fields: { Name: { value: SPC[id] } } } } } })) } }; };
    const kinds = r => [...new Set(r.results.map(x => x.type))].sort().join();
    const rA = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "A", allSpaces: ["A", "B"] });
    const rB = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "B", allSpaces: ["A", "B"] });
    const rAll = await core(mk(ov)).scan({ field: F, object: O, dataSpace: "", allSpaces: ["A", "B"] });
    ok("space A: only A items (segment, ci, mapping)", kinds(rA) === "ci,mapping,segment", kinds(rA));
    ok("space B: only B items (activation, ir)", kinds(rB) === "activation,ir", kinds(rB));
    ok("all data spaces: everything", kinds(rAll) === "activation,ci,ir,mapping,segment", kinds(rAll));
    ok("listed counts shrink with the chosen space", rA.stats.ci.listed === 1 && rA.stats.mapping.listed === 1 && rA.stats.ir.listed === 0 && rAll.stats.ci.listed === 2, JSON.stringify([rA.stats.ci, rA.stats.ir, rA.stats.mapping])); }
  console.log("\n12. reliability: never a false 'clean' (review findings)");
  { const V = core(mk()).verdict;
    ok("verdict: partly read (5 of 500) is NOT clean", V({ field: F, object: "", results: [], warnings: [], stats: { segment: { read: 5, listed: 500, failed: 0 } }, want: ["segment"], cancelled: false }).level === "unknown");
    ok("verdict: cancelled is NOT clean", V({ field: F, object: "", results: [], warnings: [], stats: { segment: { read: 2, listed: 2, failed: 0 } }, want: ["segment"], cancelled: true }).level === "unknown");
    ok("verdict: a requested type that never ran is NOT clean", V({ field: F, object: "", results: [], warnings: [], stats: { segment: { read: 2, listed: 2, failed: 0 } }, want: ["segment", "ci"], cancelled: false }).level === "unknown");
    ok("verdict: everything read, nothing wrong = clean", V({ field: F, object: "", results: [], warnings: [], stats: { segment: { read: 2, listed: 2, failed: 0 } }, want: ["segment"], cancelled: false }).level === "clean");
    let e0 = mk(), r0 = await core(e0).scan({ field: F, object: O, isCancelled: () => e0.calls.length >= 2 });
    ok("cancel during listing stops the work quickly and is not clean", r0.cancelled && e0.calls.length < 12 && core(mk()).verdict(r0).level !== "clean", e0.calls.length + " calls " + core(mk()).verdict(r0).level); }
  { const ID3 = "1sgAAAAAAAAAAAA3";   // list page 1 repeats the rows getItems already gave, page 2 has the rest, count says 5 but only 3 exist
    const ov = (d, p) => { if (!/postListRecordsByName/.test(d)) return null;
      if (p.objectApiName !== "MarketSegment" || p.listViewApiName !== "All_MarketSegments") return { state: "ERROR", error: [{ message: "x" }] };
      const tok = p.listRecordsQuery && p.listRecordsQuery.pageToken;
      const recs = ids => ids.map(id => ({ id, fields: { Name: { value: "s" + id } } }));
      return { state: "SUCCESS", returnValue: tok ? { count: 5, nextPageToken: null, records: recs([ID3]) } : { count: 5, nextPageToken: "t1", records: recs(SEG) } }; };
    const r = await core(mk(ov)).scan({ field: F, object: O, types: ["segment"] });
    ok("a first list page that adds nothing new does NOT end paging", r.stats.segment.listed === 3, JSON.stringify(r.stats.segment));
    ok("list says 5 but only 3 found → warning, not clean", r.warnings.some(w => /reports 5 items but only 3/.test(w)) && core(mk()).verdict(r).level !== "clean", r.warnings.join("|")); }
  { const ov = (d, p) => /getMatchRules/.test(d) ? { state: "ERROR", error: [{ message: "denied" }] } : null;
    const e = mk(ov), r = await core(e).scan({ field: "Nothing_Here__c", object: O, types: ["ir"] });
    ok("IR with unreadable match rules: warns PARTLY read, not clean", r.warnings.some(w => /PARTLY read/.test(w)) && core(mk()).verdict(r).level === "unknown", r.warnings.join("|"));
    ok("a partly read IR is not cached", !Object.keys(e.store).some(k => /^ir:/.test(k))); }
  { const ov = (d, p) => /loadMarketSegmentActivationsHistory/.test(d) ? { state: "ERROR", error: [{ message: "busy" }] } : null;
    const r = await core(mk(ov)).scan({ field: "Nothing_Here__c", object: O, types: ["activation"] });
    ok("activation history failing (and no direct list) is NOT clean", r.warnings.some(w => /NOT covered|UNKNOWN/.test(w)) && core(mk()).verdict(r).level !== "clean", r.warnings.join("|")); }
  { const ov = (d, p) => /getRecordWithFields|getRecord|getRecordDetails|getRecordWithFieldsForSegment/i.test(d) ? { state: "SUCCESS", returnValue: { record: "{\"IncludeCriteria\":null,\"ExcludeCriteria\":null}" } } : null;
    const r = await core(mk(ov)).scan({ field: "Nothing_Here__c", object: O, types: ["segment"] });
    ok("segment whose criteria came back null is NOT counted as read / clean", r.stats.segment.failed > 0 && core(mk()).verdict(r).level !== "clean", JSON.stringify(r.stats.segment)); }
  { let bad = ""; await core(mk()).scan({ field: "Email__c,", object: O }).catch(e => { bad = e.message; });
    ok("a malformed field name is rejected, not 'clean'", /not a valid field API name/.test(bad), bad);
    const e1 = mk(), r1 = await core(e1).scan({ field: O + "." + F, types: ["ci"] });
    ok("Object.Field pasted is split into object + field", r1.field === F && r1.object === O && r1.results.some(x => x.type === "ci"), r1.field + " / " + r1.object); }
  { const ov = (d, p) => /getDSE/.test(d) ? { state: "SUCCESS", returnValue: { m: [{ source: { entityName: "DLO_x__dll", fieldName: "acct" }, target: { entityName: "ssot__" + O, fieldName: F } }] } } : null;
    const r = await core(mk(ov)).scan({ field: F, object: O, types: ["mapping"] });
    ok("ssot__Obj__dlm and Obj__dlm are the same object (mapping still found)", r.results.length >= 1 && !r.results[0].possible, JSON.stringify(r.results.map(x => x.details))); }
  { const r9 = await core(mk()).scan({ field: "Account_Notes", dataSpace: "default", types: ["mapping", "activation"] });
    ok("diagnostic notes: mapping rows + similar names; activation sources", r9.notes.some(n => /field mappings read in total/.test(n)) && r9.notes.some(n => /similar \(NOT exact\) field names seen: Account_Notes__c/.test(n)) && r9.notes.some(n => /Activations — .* from the All list, .* through the history/.test(n)), r9.notes.join(" | ")); }
  console.log("\n" + pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})();
