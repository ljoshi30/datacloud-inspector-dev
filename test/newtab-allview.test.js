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
console.log(p + " passed, " + x + " failed"); process.exit(x ? 1 : 0);
