// NOTE: whole run must stay under ~6s (headless Chrome in this harness stops responding after ~7s - a test-environment limit, not a code bug).
// REAL-BROWSER test of "Where is this used?": loads the REAL extension source in headless Chrome against a FAKE Salesforce /aura
// endpoint (60 segments, paged list API, IR/CI/mappings/activations) and drives the actual panel: scan -> results, then the window
// behaviour (no backdrop, drag, resize, scroll, closes on inspector off). Fake backend = our best-known response shapes, NOT live Salesforce.
const fs = require("fs"), http = require("http"), cp = require("child_process"), path = require("path");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!fs.existsSync(CHROME)) { console.log("SKIP: no Chrome"); process.exit(0); }
const src = fs.readFileSync(path.join(__dirname, "..", "console-decorate.extension.js"), "utf8");
let pass = 0, fail = 0; const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? "  ✓ " : "  ✗ ") + n + (c || !x ? "" : "  -> " + String(x).slice(0, 300))); };
const F = "Fld__c";
const pad = (p, i) => p + String(i).padStart(12, "A").slice(-12);
const SEG = Array.from({ length: 60 }, (_, i) => pad("1sg", i)), IR = Array.from({ length: 8 }, (_, i) => pad("1ir", i)),
  CI = Array.from({ length: 35 }, (_, i) => pad("0kX", i)), DS = Array.from({ length: 38 }, (_, i) => pad("1ds", i)), ACT = [pad("85R", 1), pad("85R", 2), pad("85R", 3)];
const SEG_USE = [SEG[3], SEG[55]], IR_USE = [IR[1]], CI_USE = [CI[7]], DS_USE = [DS[5], DS[30]], DS_BAD = [DS[10], DS[11]], ACT_USE = [ACT[1]];
const NAME = (id) => "Name of " + id.slice(0, 3) + id.slice(-2);
const LISTS = { MarketSegment: SEG, IdentityResolution: IR, MktCalculatedInsight: CI, DataStream: DS, MarketSegmentActivation: ACT };
function act(a) {
  const d = a.descriptor.split("ACTION$")[1], p = a.params || {}, S = (rv) => ({ state: "SUCCESS", returnValue: rv });
  if (d === "getListInfosByObjectName" && p.objectApiName === "DataSpace") return S({ lists: [{ apiName: "AllDataSpaces", label: "All Data Spaces" }] });
  if (d === "postListRecordsByName" && p.objectApiName === "DataSpace") return p.listViewApiName === "AllDataSpaces" ? S({ records: [{ id: "0vhA", apiName: "DataSpace", fields: { Name: { value: "default" }, MasterLabel: { value: "Default" }, CreatedBy: { value: { apiName: "User", fields: { Name: { value: "Some Person" } } } } } }, { id: "0vhB", apiName: "DataSpace", fields: { Name: { value: "Sales_Space" }, MasterLabel: { value: "Sales Space" } } }, { id: "005X", apiName: "User", fields: { Name: { value: "Automated Process" } } }], nextPageToken: null }) : { state: "ERROR", error: [{ message: "no view" }] };
  if (d === "getListInfosByObjectName") return S({ lists: p.objectApiName === "MarketSegment" ? [{ apiName: "All_MarketSegments", label: "All Segments" }, { apiName: "__Recent", label: "Recently Viewed" }] : [{ apiName: "__Recent", label: "Recently Viewed" }] });
  if (d === "postListRecordsByName") {
    const ids = LISTS[p.objectApiName] || []; const v = p.listViewApiName;
    if (v === "__Recent") return S({ count: 5, records: ids.slice(0, 5).map(id => ({ id, fields: { Name: { value: NAME(id) } } })), nextPageToken: null });   // recent = only 5: scan must NOT stop there
    if (!/^(All_MarketSegments|All)$/.test(v)) return { state: "ERROR", error: [{ message: "no such list view" }] };
    const off = +(p.listRecordsQuery.pageToken || 0), n = 25;   // server pages 25 at a time even though we ask for 50
    return S({ count: ids.length, records: ids.slice(off, off + n).map(id => ({ id, fields: { Name: { value: NAME(id) } } })), nextPageToken: off + n < ids.length ? String(off + n) : null });
  }
  if (d === "getItems") return { state: "ERROR", error: [{ message: "not used" }] };
  if (d === "getRecordWithFields") {
    if (p.fields.some(f => /\.Name$/.test(f))) return S({ fields: { Name: { value: NAME(p.recordId) } } });
    const uses = SEG_USE.includes(p.recordId);
    return S({ fields: { IncludeCriteria: { value: JSON.stringify({ filter: { objectApiName: "Obj__dlm", fieldApiName: uses ? F : "Other__c", operator: "equals" } }) }, ExcludeCriteria: { value: null } } });
  }
  if (d === "getReconciliationRules") return S({ rules: [{ sourceFieldDevName: IR_USE.includes(p.identityResolutionId) ? F : "Other__c" }] });
  if (d === "getMatchRules") return S({ rules: [] });
  if (d === "getCalculatedInsightRecordDetails") return S({ sql: CI_USE.includes(p.recordId) ? "SELECT Individual." + F + " FROM Obj__dlm" : "SELECT Other__c FROM Obj__dlm" });
  if (d === "loadMarketSegmentActivationsHistory") return S({ items: p.MarketSegmentActivationsHistoryUiRequest.marketSegmentId === SEG[3] ? [{ id: ACT[1], name: "Activation One" }] : [] });
  if (d === "load") return S({ attrs: [{ attributeName: ACT_USE.includes(p.marketSegmentActivationId) ? F : "Other__c" }] });
  if (d === "getDSE") { if (DS_BAD.includes(p.recordId)) return { state: "ERROR", error: [{ message: "Something went wrong loading tagging experience" }] };
    return S({ mappings: [{ source: { entityName: "Src__dll", fieldName: "src" }, target: { entityName: "Obj__dlm", fieldName: DS_USE.includes(p.recordId) ? F : "Other__c" } }] }); }
  return { state: "ERROR", error: [{ message: "unknown " + d }] };
}
(async () => {
  const page = `<!doctype html><body style="margin:0"><button id=bg style="position:fixed;left:5px;bottom:5px">page button</button><script src="/ext.js"></script>`;
  const srv = http.createServer((q, s) => {
    if (q.url.startsWith("/ext.js")) { s.setHeader("content-type", "text/javascript; charset=utf-8"); return s.end(src); }
    if (q.method === "POST") { let b = ""; q.on("data", c => b += c); q.on("end", () => { try {
      const m = new URLSearchParams(b).get("message"), actions = JSON.parse(m).actions || [];
      s.setHeader("content-type", "application/json"); s.end(JSON.stringify({ actions: actions.map(a => Object.assign({ id: a.id }, act(a))) })); } catch (e) { s.end("{}"); } }); return; }
    s.setHeader("content-type", "text/html; charset=utf-8"); s.end(page);
  });
  await new Promise(r => srv.listen(0, r));
  const dbg = 9900 + Math.floor(Math.random() * 40), prof = fs.mkdtempSync("/tmp/chr-wu-");
  const ch = cp.spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-sandbox", "--window-size=" + (process.env.WU_W || 1200) + ",900", "--remote-debugging-port=" + dbg, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore" });
  let tgt = null; for (let i = 0; i < 40 && !tgt; i++) { await new Promise(r => setTimeout(r, 250)); try { tgt = (await (await fetch("http://127.0.0.1:" + dbg + "/json/list")).json()).find(t => t.type === "page"); } catch (e) {} }
  const ws = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { const x = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (x.exceptionDetails) return "EXC:" + JSON.stringify(x.exceptionDetails.exception && x.exceptionDetails.exception.description || x.exceptionDetails.text); return x.result.value; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await send("Page.enable"); await send("Page.navigate", { url: "http://127.0.0.1:" + srv.address().port + "/#standard-DataModel&c__objectApiName=Obj__dlm" }); for (let i = 0; i < 30; i++) { await sleep(150); if (await ev("typeof window.__dcWhereUsed") === "object") break; }
  try {
    const tw = await ev("typeof window.__dcWhereUsed"); ok("dev build exposes the where-used feature", tw === "object", tw + " / " + await ev("location.href+' '+document.readyState+' '+typeof window.__DC_DECOR__"));
    await sleep(600); ok("no separate Field Dependencies button on the page", await ev("!document.getElementById('dc-wu-fab')"));
    ok("row sits in the inspector launcher menu on a DMO detail page", await ev("!!document.getElementById('dc-field-deps-row')"));
    await ev("document.getElementById('dc-fab').click()"); await sleep(250);
    ok("row is visible once the menu is open, labelled Field Dependencies", await ev("(()=>{const r=document.getElementById('dc-field-deps-row');return !!r&&getComputedStyle(r).display!=='none'&&/Field Dependencies/.test(r.innerText)})()"));
    await ev("document.getElementById('dc-field-deps-row').click()"); await sleep(250);
    ok("clicking the row opens the panel with this DMO prefilled", await ev("!!document.getElementById('dc-wu-panel') && [...document.querySelectorAll('#dc-wu-panel input')].some(i=>i.value==='Obj__dlm')"));
    ok("opened from a DMO detail page: object box is prefilled with that DMO", await ev("[...document.querySelectorAll('#dc-wu-panel input')].some(i=>i.value==='Obj__dlm')"));
    if (process.env.WU_SHOT) fs.writeFileSync(process.env.WU_SHOT + "-empty.png", Buffer.from((await send("Page.captureScreenshot", {})).result.data, "base64"));
    ok("panel is titled Field Dependencies", /Field Dependencies/.test(await ev("document.getElementById('dc-wu-panel').innerText")));
    // the page makes one ordinary aura call (as Salesforce does) -> hook copies the session
    await ev("fetch('/aura?r=1',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'message='+encodeURIComponent(JSON.stringify({actions:[]}))+'&aura.context='+encodeURIComponent('{\"mode\":\"PROD\"}')+'&aura.pageURI=%2Flightning&aura.token=tok123'})");
    await sleep(150);
    await ev("window.__dcWhereUsed.open('" + F + "','Obj__dlm')"); await sleep(150);
    ok("panel opens", await ev("!!document.getElementById('dc-wu-panel')"));
    await sleep(300);
    const opts = await ev("JSON.stringify([...document.querySelectorAll('#dc-wu-panel select option')].map(o=>o.value))");
    ok("data space dropdown lists the org's data space API names", /"default"/.test(opts) && /"Sales_Space"/.test(opts) && /__other__/.test(opts) && !/Some Person|Automated Process/.test(opts), opts);
    await ev("(()=>{const s=document.querySelector('#dc-wu-panel select');s.value='Sales_Space';s.dispatchEvent(new Event('change'))})()");
    ok("choosing a space feeds the scan input", await ev("[...document.querySelectorAll('#dc-wu-panel input')].find(i=>i.type==='text'&&i.value==='Sales_Space')?'y':'n'")==="y");
    await ev("[...document.querySelectorAll('#dc-wu-panel button')].find(b=>b.textContent==='Scan').click()");
    let txt = ""; for (let i = 0; i < 40; i++) { await sleep(150); txt = await ev("document.getElementById('dc-wu-panel').innerText"); if (/Done\./.test(txt)) break; }
    ok("scan finishes", /Done\./.test(txt), txt.slice(0, 400));
    if (process.env.WU_SHOT) fs.writeFileSync(process.env.WU_SHOT + "-results.png", Buffer.from((await send("Page.captureScreenshot", {})).result.data, "base64"));
    const collapsedTxt = txt;
    ok("scan details are collapsed by default (not dumped in the result)", !/list view "All_MarketSegments"/.test(collapsedTxt) && /What was scanned/.test(collapsedTxt));
    ok("IR/activation hits (object not shown) are under a collapsed Possible group, not confirmed", /Possible — same field name, object not shown \(\d+\)/.test(collapsedTxt) && !collapsedTxt.includes(NAME(IR[1])));
    ok("each feature is its own accordion section", await ev("document.querySelectorAll(\"#dc-wu-panel details.dc-wu-grp\").length")>=3);
    await ev("[...document.querySelectorAll(\"#dc-wu-panel a\")].find(a=>a.textContent===\"Collapse all\").click()"); await sleep(80);
    ok("Collapse all closes every feature section", await ev("[...document.querySelectorAll(\"#dc-wu-panel details.dc-wu-grp\")].every(d=>!d.open)"));
    await ev("[...document.querySelectorAll(\"#dc-wu-panel a\")].find(a=>a.textContent===\"Expand all\").click()"); await sleep(80);
    ok("Expand all opens every feature section", await ev("[...document.querySelectorAll(\"#dc-wu-panel details.dc-wu-grp\")].every(d=>d.open)"));
    await ev("document.querySelectorAll(\"#dc-wu-panel details\").forEach(d=>d.open=true)"); await sleep(100); txt = await ev("document.getElementById(\"dc-wu-panel\").innerText");
    ok("ALL 60 segments listed (not capped at the 25-per-page / 5 recent)", /Segments: read 60 of 60/.test(txt), txt.match(/Coverage[^\n]*/));
    ok("IR 8 / CI 35 / mappings 38 / activations 3 all read", /Identity Resolution: read 8 of 8/.test(txt) && /Calculated Insights: read 35 of 35/.test(txt) && /Activations: read 3 of 3/.test(txt) && /Data Stream mappings: read 36 of 38/.test(txt), txt.match(/Coverage[^\n]*/));
    ok("segment hits found incl. one beyond page 1 (index 55)", txt.includes(NAME(SEG[3])) && txt.includes(NAME(SEG[55])) && !txt.includes(NAME(SEG[4])));
    ok("IR hit by name", txt.includes(NAME(IR[1])) && !txt.includes(NAME(IR[2])));
    ok("CI hit by name", txt.includes(NAME(CI[7])) && !txt.includes(NAME(CI[8])));
    ok("mapping hits show source -> target", /Source Src__dll\.src → Target Obj__dlm\.Fld__c/.test(txt) && txt.includes(NAME(DS[5])) && txt.includes(NAME(DS[30])), txt.slice(txt.indexOf("Data Stream mappings (")));
    ok("activation hit found through the list", /Activations \(1\)/.test(txt));
    ok("2 unreadable mappings are flagged NOT covered, with the reason", /2 of 38 could not be read/.test(txt) && /tagging experience/.test(txt));
    ok("headline is the amber 'NOT all checked' style (hits found + warning), never clean", /\d+ places use Fld__c.*NOT checked/.test(txt), txt.slice(txt.indexOf("Done."), txt.indexOf("Done.") + 160));
    ok("no 'only recently viewed' warning when a full list was read", !/only recently viewed/i.test(txt));
    // ---- window behaviour
    const r0 = JSON.parse(await ev("JSON.stringify(document.getElementById('dc-wu-panel').getBoundingClientRect())"));
    ok("page behind is clickable (no backdrop)", await ev("(()=>{const b=document.getElementById('bg').getBoundingClientRect();const e=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return e&&e.id})()")==="bg", await ev("JSON.stringify(document.getElementById('bg').getBoundingClientRect())+' '+innerHeight"));
    ok("results area scrolls inside the panel", await ev("(()=>{const p=document.getElementById('dc-wu-panel');const o=[...p.querySelectorAll('div')].find(d=>getComputedStyle(d).overflowY==='auto');return o&&o.scrollHeight>o.clientHeight})()"));
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r0.left + 100, y: r0.top + 20, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r0.left + 160, y: r0.top + 80, button: "left" });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r0.left + 160, y: r0.top + 80, button: "left", clickCount: 1 });
    const r1 = JSON.parse(await ev("JSON.stringify(document.getElementById('dc-wu-panel').getBoundingClientRect())"));
    ok("dragging the title bar moves the panel", Math.abs((r1.left - r0.left) - 60) < 3 && Math.abs((r1.top - r0.top) - 60) < 3, JSON.stringify([r0.left, r0.top, r1.left, r1.top]));
    ok("panel is resizable", await ev("getComputedStyle(document.getElementById('dc-wu-panel')).resize")==="both");
    // ---- UX: keyboard, states, layout of the verdict
    ok("panel is a labelled dialog", await ev("document.getElementById(\"dc-wu-panel\").getAttribute(\"role\")===\"dialog\" && !!document.getElementById(\"dc-wu-panel\").getAttribute(\"aria-label\")"));
    ok("fields have visible captions", /Field API name/.test(await ev("document.getElementById(\"dc-wu-panel\").innerText")) && /Data space/.test(await ev("document.getElementById(\"dc-wu-panel\").innerText")));
    ok("Cancel is disabled when idle; Copy/CSV enabled with results", await ev("(()=>{const b=t=>[...document.querySelectorAll(\"#dc-wu-panel button\")].find(x=>x.textContent===t);return b(\"Cancel\").disabled && !b(\"Copy results\").disabled && !!b(\"Download Excel\") && !b(\"Download Excel\").disabled})()"));
    ok("verdict is a card with a plain-language next step", await ev("(()=>{const c=document.querySelector(\"#dc-wu-panel [role=status]\");return !!c && /USED|NOT CERTAIN|NOT FOUND/.test(c.innerText) && /Review|Do not treat|Every component/.test(c.innerText)})()"));
    ok("warnings sit in their own amber box AFTER the results (not above them)", await ev("(()=>{const p=document.getElementById(\"dc-wu-panel\");const d=[...p.querySelectorAll(\"details\")].find(x=>/Not fully checked/.test(x.innerText));const g=p.querySelector(\"details.dc-wu-grp\");return !!d && !!g && !!(g.compareDocumentPosition(d) & 4)})()"));
    ok("each hit has Copy ID", await ev("[...document.querySelectorAll(\"#dc-wu-panel a\")].some(a=>a.textContent===\"Copy ID\")"));
    await ev("[...document.querySelectorAll(\"#dc-wu-panel button\")].find(b=>b.textContent===\"Clear cache\").click()");
    await ev("(()=>{const i=document.querySelector(\"#dc-wu-panel input\");i.dispatchEvent(new KeyboardEvent(\"keydown\",{key:\"Enter\",bubbles:true}))})()");
    ok("Enter in the field box starts a scan and dims the previous results", await ev("(()=>{const d=document.getElementById(\"dc-wu-panel\");return /PREVIOUS scan/.test(d.innerText) && [...d.querySelectorAll(\"div\")].some(x=>getComputedStyle(x).opacity===\"0.4\")})()"));
    for (let i = 0; i < 40 && await ev("[...document.querySelectorAll(\"#dc-wu-panel button\")].find(b=>b.textContent===\"Scan\").disabled"); i++) await sleep(150);
    ok("after the scan the results are no longer dimmed", await ev("![...document.getElementById(\"dc-wu-panel\").querySelectorAll(\"div\")].some(x=>getComputedStyle(x).opacity===\"0.4\")"));
    await ev("document.getElementById(\"dc-wu-panel\").dispatchEvent(new KeyboardEvent(\"keydown\",{key:\"Escape\",bubbles:true}))"); await sleep(80);
    ok("Esc minimizes (results kept)", await ev("document.getElementById(\"dc-wu-panel\").style.display===\"none\" && !!document.getElementById(\"dc-wu-pill\")"));
    await ev("document.getElementById(\"dc-wu-pill\").click()"); await sleep(80);
    // ---- the user-run validator (probe-tool/validate-field-deps.js) runs end to end against the same page
    { const vs = fs.readFileSync(require("path").join(__dirname, "..", "probe-tool", "validate-field-deps.js"), "utf8").replace("var FIELD = \"Email__c\"", "var FIELD = \"" + F + "\"").replace("var OBJECT = \"\"", "var OBJECT = \"Obj__dlm\"");
      await ev("window.__dcValidation = null"); const rv = await ev(vs); await sleep(300);
      const rp = JSON.parse(await ev("JSON.stringify(window.__dcValidation||null)"));
      ok("validator runs and produces a report", !!rp && !!rp.types && Object.keys(rp.types).length === 5, rv && String(rv).slice(0, 200));
      ok("validator: independent pass finds nothing the tool missed", rp && rp.missed.length === 0, JSON.stringify(rp && rp.missed));
      ok("validator: tool has nothing extra vs the independent whole-word match", rp && rp.extra.length === 0, JSON.stringify(rp && rp.extra));
      console.log("   validator summary:", JSON.stringify(rp && rp.types).slice(0, 500)); }
    // ---- accidental close: × only minimizes; results survive; re-open and page change keep them
    const grpBefore = await ev("document.querySelectorAll(\"#dc-wu-panel details.dc-wu-grp\").length");
    await ev("[...document.querySelectorAll(\"#dc-wu-panel button\")].find(b=>b.textContent===\"×\").click()"); await sleep(150);
    ok("× minimizes (panel hidden, not removed)", await ev("(()=>{const p=document.getElementById(\"dc-wu-panel\");return !!p && p.style.display===\"none\";})()"));
    ok("a restore chip appears", await ev("!!document.getElementById(\"dc-wu-pill\")"));
    await ev("document.getElementById(\"dc-wu-pill\").click()"); await sleep(150);
    ok("chip restores the same results", await ev("document.querySelectorAll(\"#dc-wu-panel details.dc-wu-grp\").length") === grpBefore && grpBefore > 0 && await ev("!document.getElementById(\"dc-wu-pill\")"));
    ok("× tooltip explains minimize", /Minimi[sz]e/.test(await ev("[...document.querySelectorAll(\"#dc-wu-panel button\")].find(b=>b.textContent===\"×\").title")));
    await ev("(()=>{window.__xb=null;const o=URL.createObjectURL;URL.createObjectURL=b=>{window.__xb=b;return o.call(URL,b)};})()");
    await ev("[...document.querySelectorAll('#dc-wu-panel button')].find(x=>x.textContent==='Download Excel').click()");
    await new Promise(r=>setTimeout(r,500));
    ok("Excel export produces a real .xlsx (zip 'PK', xlsx mime)", await ev("(async()=>{const b=window.__xb;if(!b)return false;const u=new Uint8Array(await b.arrayBuffer());return u[0]===0x50&&u[1]===0x4b&&b.type.indexOf('spreadsheetml.sheet')>0&&b.size>1000})()"));
    ok("Excel status message shown", /Excel/.test(String(await ev("document.querySelector('#dc-wu-panel').textContent"))));
    ok("controls have hover help", await ev("[...document.querySelectorAll(\"#dc-wu-panel button, #dc-wu-panel input, #dc-wu-panel select\")].every(e=>e.title)"));
    // ---- leaving the DMO pages: the button must not be there (the inspector also resets on every URL change)
    await ev("history.pushState(null,'','/lightning/n/standard-Segment')"); await sleep(1500);
    ok("leaving the DMO page removes the Field Dependencies row and panel", await ev("!document.getElementById('dc-field-deps-row') && !document.getElementById('dc-wu-panel')"));
    // ---- inspector turned off
    await ev("window.__DC_DECOR__.teardown()");
    ok("turning the inspector off removes the panel", await ev("!document.getElementById('dc-wu-panel')"));
  } catch (e) { ok("no exception", false, e && e.stack); }
  console.log("\n" + pass + " passed, " + fail + " failed");
  try { ws.close(); ch.kill(); srv.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
