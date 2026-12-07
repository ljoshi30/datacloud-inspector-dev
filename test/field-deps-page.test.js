// Field Dependencies is DMO-pages only. Runs the REAL helpers from source.
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "console-decorate.extension.js"), "utf8");
const a = src.indexOf("/* WU-PAGE-BEGIN */"), b = src.indexOf("/* WU-PAGE-END */");
if (a < 0 || b < 0) { console.log("✗ markers missing"); process.exit(1); }
const { on, obj } = new Function(src.slice(a, b) + "; return { on: wuOnDmoPage, obj: wuDmoFromUrl };")();
let p = 0, x = 0; const ok = (n, c, m) => { c ? (p++, console.log("  ✓ " + n)) : (x++, console.log("  ✗ " + n + " → " + m)); };
const H = "https://t.lightning.force.com";
ok("DMO list page", on(H + "/lightning/n/standard-DataModel"));
ok("single DMO detail page", on(H + "/lightning/n/standard-DataModel?c__objectApiName=UnifiedIndividual__dlm"));
ok("DMO graph page", on(H + "/lightning/n/standard-DataModel?c__displayType=graph"));
ok("DMO record page", on(H + "/lightning/r/DataModelObject/0abc123/view"));
ok("NOT a Segment page", !on(H + "/lightning/o/MarketSegment/list"));
ok("NOT a Data Stream page", !on(H + "/lightning/r/DataStream/1abc/view"));
ok("NOT Data Explorer", !on(H + "/lightning/n/standard-DataExplorer"));
ok("NOT Home / empty", !on(H + "/lightning/page/home") && !on("") && !on(undefined));
ok("object name read from URL", obj(H + "/lightning/n/standard-DataModel?c__objectApiName=UnifiedIndividual__dlm&x=1") === "UnifiedIndividual__dlm");
ok("encoded object name decoded", obj("?c__objectApiName=A%5Fb__dlm") === "A_b__dlm");
ok("no object on list page", obj(H + "/lightning/n/standard-DataModel") === "");
console.log("\n" + p + " passed, " + x + " failed"); process.exit(x ? 1 : 0);
