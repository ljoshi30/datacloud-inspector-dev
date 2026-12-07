// Field Dependencies is DMO-pages only. Runs the REAL helpers from source.
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "console-decorate.extension.js"), "utf8");
const a = src.indexOf("/* WU-PAGE-BEGIN */"), b = src.indexOf("/* WU-PAGE-END */");
if (a < 0 || b < 0) { console.log("✗ markers missing"); process.exit(1); }
const obj = new Function(src.slice(a, b) + "; return wuDmoFromUrl;")();
// the launcher row is built only for the DMO detail page type
const ls = src.indexOf("let fdRow = null;"), le = src.indexOf("menu.appendChild(dl);");
const rowSrc = src.slice(ls, le);
let p = 0, x = 0; const ok = (n, c, m) => { c ? (p++, console.log("  ✓ " + n)) : (x++, console.log("  ✗ " + n + " → " + m)); };
const H = "https://t.lightning.force.com";
ok("launcher row is DMO-detail-only and hidden until the dev feature exists", /detailPageType === "DMO"/.test(rowSrc) && /style\.display = "none"/.test(rowSrc) && /id\s*=|dc-field-deps-row/.test(rowSrc) && !/DataStream|Segment|"DLO"/.test(rowSrc.split("\n")[1]||""));
ok("row is named Field Dependencies", /"Field Dependencies"/.test(rowSrc));
ok("object name read from URL", obj(H + "/lightning/n/standard-DataModel?c__objectApiName=UnifiedIndividual__dlm&x=1") === "UnifiedIndividual__dlm");
ok("encoded object name decoded", obj("?c__objectApiName=A%5Fb__dlm") === "A_b__dlm");
ok("no object on list page", obj(H + "/lightning/n/standard-DataModel") === "");
console.log("\n" + p + " passed, " + x + " failed"); process.exit(x ? 1 : 0);
