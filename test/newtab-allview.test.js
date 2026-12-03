// ⧉ new-tab nav: the five objects with a known All-view must open that view, not Recently Viewed. Runs the REAL code.
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "console-decorate.extension.js"), "utf8");
const a = src.indexOf("var DC_ALL_VIEWS"), b = src.indexOf("var DC_NAV_ROUTES");
if (a < 0 || b < 0) { console.log("✗ markers missing"); process.exit(1); }
const f = new Function(src.slice(a, b) + "; return dcAllViewRoute;")();
let p = 0, x = 0; const ok = (n, c, m) => { c ? (p++, console.log("  ✓ " + n)) : (x++, console.log("  ✗ " + n + " → " + m)); };
const T = { "/lightning/o/MarketSegment/home": "/lightning/o/MarketSegment/list?filterName=All_MarketSegments",
  "/lightning/o/MarketSegment/list": "/lightning/o/MarketSegment/list?filterName=All_MarketSegments",
  "/lightning/o/MarketSegment/list?filterName=__Recent": "/lightning/o/MarketSegment/list?filterName=All_MarketSegments",
  "/lightning/o/IdentityResolution/home": "/lightning/o/IdentityResolution/list?filterName=All_IdentityResolutions",
  "/lightning/o/MktCalculatedInsight/home": "/lightning/o/MktCalculatedInsight/list?filterName=All_MktCalculatedInsights",
  "/lightning/o/MarketSegmentActivation/home": "/lightning/o/MarketSegmentActivation/list?filterName=All_MarketSegmentActivations",
  "/lightning/o/DataStream/home": "/lightning/o/DataStream/list?filterName=All_DataStreams",
  "https://x.my.salesforce.com/lightning/o/DataStream/home": "https://x.my.salesforce.com/lightning/o/DataStream/list?filterName=All_DataStreams",
  "/lightning/o/DataGraph/home": "/lightning/o/DataGraph/home",
  "/lightning/n/Foo": "/lightning/n/Foo", "": "" };
Object.keys(T).forEach(k => ok(k || "(empty)", f(k) === T[k], f(k)));

// ---- any other object: discovered from Salesforce, verified by reading, cached ----
(async () => {
  const a2 = src.indexOf("var DC_ALL_VIEWS"), b2 = src.indexOf("var DC_NAV_ROUTES"), r1 = src.indexOf("var _avBusy = {};"), r2 = src.indexOf("var _wuSpaces = null;");
  const store = {}; const ls = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
  const calls = [];
  const wuPost = (l) => { const d = l[0].descriptor.split("ACTION$")[1], pp = l[0].params; calls.push(d + ":" + (pp.listViewApiName || ""));
    if (d === "getListInfosByObjectName") return Promise.resolve([{ state: "SUCCESS", returnValue: { lists: pp.objectApiName === "DataGraph" ? [{ apiName: "__Recent", label: "Recent" }, { apiName: "All_DataGraphs_X", label: "All" }] : [] } }]);
    const good = { DataGraph: "All_DataGraphs_X", DataSemanticSearch: "All_DataSemanticSearchs" }[pp.objectApiName];
    return Promise.resolve([{ state: pp.listViewApiName === good ? "SUCCESS" : "ERROR" }]); };
  const win = {};
  const fn = new Function("localStorage", "wuPost", "window", src.slice(a2, b2) + "\n" + src.slice(r1, r2) + "; return { f: window.__dcAllViewFor, route: dcAllViewRoute };")(ls, wuPost, win);
  let v = await fn.f("DataGraph");
  ok("view offered by Salesforce is verified and used", v === "All_DataGraphs_X", v);
  ok("route now rewritten for that object", fn.route("/lightning/o/DataGraph/home") === "/lightning/o/DataGraph/list?filterName=All_DataGraphs_X", fn.route("/lightning/o/DataGraph/home"));
  calls.length = 0; await fn.f("DataGraph"); ok("second ask is served from cache (no calls)", calls.length === 0);
  v = await fn.f("DataSemanticSearch"); ok("not offered → All_<Obj>s pattern is used ONLY because reading it succeeded", v === "All_DataSemanticSearchs", v);
  v = await fn.f("Nothing"); ok("nothing readable → null, route left as is", v === null && fn.route("/lightning/o/Nothing/home") === "/lightning/o/Nothing/home");
  console.log(p + " passed, " + x + " failed"); process.exit(x ? 1 : 0);
})();
return;
console.log(p + " passed, " + x + " failed"); process.exit(x ? 1 : 0);
