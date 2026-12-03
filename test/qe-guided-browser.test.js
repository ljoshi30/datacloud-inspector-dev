// Real-Chrome test (manual): Guided Checks panel — goal cards, table/column dropdowns, run, verdict, rows, distinct, between, classic link.
//   node test/qe-guided-browser.test.js
const fs=require("fs"),http=require("http"),cp=require("child_process"),assert=require("assert");
const src=fs.readFileSync(__dirname+"/../console-decorate.extension.js","utf8");
const pure=src.slice(src.indexOf("var QG = (function"),src.indexOf("// @@GUIDED-END"));
const spc=src.slice(src.indexOf("    function qeWorkspaceSpaceLabel"),src.indexOf("    function qeCleanForRun"));
const oos=src.slice(src.indexOf("  var _oosAt = 0;"),src.indexOf("  function haveCredsOnly"));
const harv=src.slice(src.indexOf("  var _dcObjSeen = {}"),src.indexOf("  function decodeFormField"));
const ui=src.slice(src.indexOf("    var guidedPanelEl = null;"),src.indexOf("    // Build the Count result HTML"));
const html="<!doctype html><meta charset=utf-8><body><x-hdr id=wh><div>Data Space</div><div>Example Space</div></x-hdr><script>customElements.define('x-hdr',class extends HTMLElement{get currentSpaceInfo(){return {label:'Example Space',name:'Example_Space_X'};}});<\/script><runtime_cdp-query-workspace id=ws></runtime_cdp-query-workspace><lst-common-list-internal id=lst></lst-common-list-internal><script>customElements.define('runtime_cdp-query-workspace',class extends HTMLElement{get recordId(){return window.__rid||'20m000000000001AAA';}});customElements.define('lst-common-list-internal',class extends HTMLElement{get records(){return window.__recs||[{apiName:'DataQueryWorkspace',fields:{Id:{value:'20m000000000001AAA'},Name:{value:'Example IDR Queries'},DataSpace:{displayValue:null,value:'Example_Space'}}}];}});<\/script>Tables: Policy__dlm and Other__dll here<div id=rail><a id=r-dmo>Data Model Objects</a><a id=r-dlo class='slds-is-active'>Data Lake Objects</a></div><ul id=tree><li draggable=true>OTHER_SFP_EX-identity_663F1D12</li><li draggable=true data-x='Real_Attr__dll'>Some Label</li><li draggable=true>Foo-Bar</li></ul><script>"+`
var _dsByObject={Confirmed__dlm:"Example Space",Other_space__dlm:"Other"},_dsGuess={};function qeResolveDs(){return "Example Space";}
function eachElement(root,fn){root.querySelectorAll("*").forEach(fn);}function readPageDataSpace(){return ""}
var _badDsNames=/^(Selected|Select|None|All)$/i,_auraSniff={dataSpace:null};window.__sqls=[];window.__classic=0;
function makeDraggable(){}function addResizeHandle(){}function todayStr(){return "2026-11-19"}
function haveCredsOnly(){return !!window.__creds;}
function primeCredsFromAura(){if(window.__fresh){_auraSniff.context=window.__fresh;_auraSniff.token='T2';return true;}return false;}
function qeValidIdent(s){return !!s&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(s).trim());}
function qeDsForSql(){return "TD"}
var qeTemplates={fieldsProbe:function(t){return 'SELECT * FROM "'+t+'" LIMIT 1';}};
function setLastResult(r){window.__last=r;}
function ensureQueryContext(cb){cb(true);}
function toHome(){var b=document.querySelector('#dc-g-back2');if(b)b.click();b=document.querySelector('#dc-g-back');if(b)b.click();}
function qeFetchExport(sql,ds){window.__sqls.push(sql+' @'+ds);
 if(/"Header__dlm"/.test(sql)&&ds!=='Example_Space')return Promise.reject(new Error('table "Header__dlm" does not exist'));
 if(/"Spaced__dlm"/.test(sql)&&ds!=='Other')return Promise.reject(new Error('table "Spaced__dlm" does not exist'));
 var m=(sql.indexOf("Missing__dlm")>=0||/"Foo_Bar__dlm"/.test(sql))&&/LIMIT 1$/.test(sql);
 if(m)return Promise.reject(new Error('table "Missing__dlm" does not exist'));
 if(/LIMIT 1$/.test(sql))return Promise.resolve({columns:["Id__c","Email__c","CreatedDate__c"],columnTypes:{Id__c:"VARCHAR",Email__c:"VARCHAR",CreatedDate__c:"TIMESTAMP"},rowData:[],totalRows:0,blobUrl:"blob:x"});
 if(/AS dup_values/.test(sql))return Promise.resolve({columns:["dup_values","dup_rows"],rowData:[{dup_values:"3",dup_rows:"7"}],totalRows:1,blobUrl:"blob:x"});
 if(/COUNT\\(DISTINCT "Email__c"\\) AS distinct_values/.test(sql))return Promise.resolve({columns:["total"],rowData:[{total:"10",non_null:"9",distinct_values:"4"}],totalRows:1,blobUrl:"blob:x"});
 if(/GROUP BY "Email__c" ORDER BY/.test(sql))return Promise.resolve({columns:["value","value_count"],rowData:[{value:"a@x.com",value_count:"5"},{value:"b@x.com",value_count:"2"}],totalRows:2,blobUrl:"blob:x"});
 if(/AS inside/.test(sql))return Promise.resolve({columns:["total"],rowData:[{total:"100",inside:"25"}],totalRows:1,blobUrl:"blob:x"});
 if(/SELECT \\* FROM "Policy__dlm" WHERE "CreatedDate__c" BETWEEN/.test(sql))return Promise.resolve({columns:["Id__c"],rowData:[{Id__c:"r1"},{Id__c:"r2"}],totalRows:2,blobUrl:"blob:x"});
 return Promise.resolve({columns:["total"],rowData:[{total:"0"}],totalRows:1,blobUrl:"blob:x"});}
`+spc+";"+oos+";"+harv+";"+pure+";"+ui+`
dcHarvestObjects('{"a":[{"name":"Harvested_Obj__dlm"},{"x":"My_Ci__cio"},{"junk":"notanobject__c"}]}');
openGuidedChecks();<\/script>`;
const CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
(async()=>{
 const srv=http.createServer((q,s)=>{s.setHeader("content-type","text/html");s.end(html);});await new Promise(r=>srv.listen(0,r));
 const dbg=9950+Math.floor(Math.random()*40),prof=fs.mkdtempSync("/tmp/chr-gd-");
 const ch=cp.spawn(CHROME,["--headless=new","--disable-gpu","--no-sandbox","--remote-debugging-port="+dbg,"--user-data-dir="+prof,"--window-size=1200,900","about:blank"],{stdio:"ignore"});
 let tgt=null;for(let i=0;i<40&&!tgt;i++){await new Promise(r=>setTimeout(r,200));try{tgt=(await(await fetch("http://127.0.0.1:"+dbg+"/json")).json()).find(t=>t.type==="page");}catch(e){}}
 const ws=new WebSocket(tgt.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id];}};
 const send=(method,params)=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}));});
 await send("Page.navigate",{url:"http://127.0.0.1:"+srv.address().port+"/"});await new Promise(r=>setTimeout(r,600));
 const ev=async e=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true});if(r.result.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result.result.value;};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const P="document.querySelector('#dc-qe-guided-panel')";
 let n=0;const ok=(c,m)=>{assert(c,m);n++;console.log("  ✓ "+m);};
 ok(await ev(P+".querySelectorAll('[data-goal]').length")===6,"home shows 6 goal cards");
 ok(await ev(P+".innerText.includes('Check a table')&&"+P+".innerText.includes('Did identity resolution work?')"),"goal titles in plain English");
 // table suggestions scraped from the page
 await ev(P+".querySelector('[data-goal=loaded]').click()");
 ok(await ev(P+".innerText.includes('Distinct values in a field')&&"+P+".innerText.includes('Table health scan')"),"table goal lists distinct values + health scan");
 await ev(P+".querySelector('[data-chk=distinct]').click()");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='Policy__dlm')&&[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='Other__dll')"),"table list picked up names visible on the page");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-all option')].map(o=>o.value).slice(0,2).join()")==="Confirmed__dlm,Other_space__dlm"||await ev("document.querySelector('#dc-g-tables-all option').value")==="Confirmed__dlm","objects with confirmed CURRENT data space are suggested first");
 ok(await ev("document.querySelector('#dc-g-tables-all option').label.includes('data space: Example Space')"),"suggestion shows its data space");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='Harvested_Obj__dlm')&&[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='My_Ci__cio')"),"names harvested from Salesforce responses are suggested");
 ok(await ev("![...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='notanobject__c')"),"non-DLO/DMO names are not harvested");
 ok(await ev("document.querySelector('.dc-g-refresh')!==null&&document.querySelector('#dc-qe-guided-panel').innerText.includes('objects found')"),"refresh button + object count shown");
 // empty submit -> validation message
 await ev("document.querySelector('#dc-g-run').click()");
 ok(await ev("document.querySelector('#dc-g-msg').textContent.includes('Fill in')"),"empty form gives a clear message, runs nothing");
 ok(await ev("window.__sqls.length")===0,"no query fired for an invalid form");
 // pick a table -> columns dropdown appears with a sensible default
 // workspace header says 'Data Space / Example Space' (label only): derived name is tried and kept only because it works
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Header__dlm';t.onchange()");await wait(300);
 // EXACT workspace data space: record id -> DataQueryWorkspace.DataSpace (verbatim shape from the live probe)
 ok(await ev("qeWorkspaceRecordId()")==="20m000000000001AAA","workspace record id read from runtime_cdp-query-workspace.recordId");
 ok(await ev("qeCachedWorkspaceSpace()")==="Example_Space","exact data space API name read from the cached list-view record (not the label, not guessed)");
 ok(await ev("qeWorkspaceSpaceExact()")==="Example_Space","qeWorkspaceSpaceExact prefers the record's DataSpace over anything else");
 ok(await ev("window.__recs=[{apiName:'DataQueryWorkspace',fields:{Id:{value:'OTHER000000000000A'},DataSpace:{value:'Wrong'}}}];window.__rid='20m000000000001AAA';delete _wsSpaceByRecord['20m000000000001AAA'];qeCachedWorkspaceSpace()")==="","a different workspace's record is never used");
 // Salesforce "clientOutOfSync": re-read the live context once, retry; second time tell the user to refresh
 await ev("_auraSniff.context='OLD';_auraSniff.token='T1';window.__fresh='NEW'");
 ok(await ev("dcOutOfSync('*/{\"event\":{\"descriptor\":\"markup://aura:clientOutOfSync\"}')")==="retry"&&await ev("_auraSniff.context")==="NEW","clientOutOfSync: fresh context re-read from the page and a retry is requested");
 ok(await ev("dcOutOfSync('markup://aura:clientOutOfSync')")==="refresh","still out of sync right after retry: user is told to refresh (no loop)");
 ok(await ev("dcOutOfSync('{\"actions\":[]}')")==="","normal replies are untouched");
 await ev("_auraSniff.context=null;_auraSniff.token=null;window.__fresh=null");
 // no cached DOM data -> ask Salesforce for that one field
 await ev("window.__creds=1;_auraSniff.context='{}';_auraSniff.token='t';window.fetch=function(u,o){window.__fb=decodeURIComponent(String(o.body));return Promise.resolve({text:function(){return Promise.resolve(JSON.stringify({actions:[{state:'SUCCESS',returnValue:{record:{fields:{DataSpace:{value:'Example_Space'}}}}}]}));}});};new Promise(function(r){qePrimeWorkspaceSpace(r)})");
 ok(await ev("_wsSpaceByRecord['20m000000000001AAA']")==="Example_Space","not in the DOM -> Aura record lookup fills the exact name");
 ok(await ev("/getRecordWithFields/.test(window.__fb)&&/DataQueryWorkspace\\.DataSpace/.test(window.__fb)&&/20m000000000001AAA/.test(window.__fb)")," lookup asks only for DataQueryWorkspace.DataSpace of this record");
 await ev("window.__recs=undefined;window.__creds=0;");
 ok(await ev("window.__sqls.some(function(q){return /Header__dlm/.test(q)&&/@Example_Space$/.test(q)})&&!window.__sqls.some(function(q){return /@TDInsurance$|@Example Space$|@Example_Space_X$/.test(q)})"),"exact API name read from the header component is used; the label is never turned into a guessed name");
 ok(await ev("document.querySelector('#dc-g-f-c').tagName")==="SELECT","columns load via the header-derived data space");
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Policy__dlm';t.onchange()");await wait(200);
 ok(await ev("document.querySelector('#dc-g-f-c').tagName")==="SELECT","column is a dropdown after choosing a table");
 ok(await ev("[...document.querySelectorAll('#dc-g-f-c option')].map(o=>o.value).join()")==="Id__c,Email__c,CreatedDate__c","dropdown lists the real columns");
 await ev("var c=document.querySelector('#dc-g-f-c');c.value='Email__c';c.onchange()");
 await ev("document.querySelector('#dc-g-run').click()");await wait(300);
 ok(await ev("document.querySelector('#dc-g-verdict').innerText.includes('4 different values across 10 rows')"),"distinct: verdict says 4 different values / 10 rows");
 ok(await ev("document.querySelector('#dc-g-rows').innerText.includes('a@x.com')&&document.querySelector('#dc-g-rows').innerText.includes('value_count')"),"distinct values list shown inline automatically");
 ok(await ev("window.__last&&window.__last.rowCount===2"),"result registered for View Results / Download");
 // not-found table -> friendly message
 // table that only exists in ANOTHER known data space: tool must find it there, not say "not found"
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Spaced__dlm';t.onchange()");await wait(300);
 ok(await ev("window.__sqls.some(function(q){return /Spaced__dlm/.test(q)&&/@TD$/.test(q)})&&window.__sqls.some(function(q){return /Spaced__dlm/.test(q)&&/@Other$/.test(q)})"),"table missing in guessed space is retried in the other known space");
 ok(await ev("document.querySelector('#dc-g-f-c').tagName")==="SELECT","columns load once found in the other data space");
 ok(await ev("document.querySelector('#dc-g-msg').textContent.indexOf('not found')<0"),"no 'not found' error when another space has it");
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Policy__dlm';t.onchange()");await wait(200);
 // duplicates verdict
 await ev("toHome()");
 await ev(P+".querySelector('[data-goal=loaded]').click()");await ev(P+".querySelector('[data-chk=dupes]').click()");
 ok(await ev("document.querySelector('#dc-g-f-t').value")==="Policy__dlm","table choice carried between checks");
 await ev("document.querySelector('#dc-g-run').click()");await wait(300);
 ok(await ev("document.querySelector('#dc-g-verdict').innerText.includes('3 values repeat')&&document.querySelector('#dc-g-verdict').innerText.includes('7 rows')"),"duplicates: warning with counts");
 ok(await ev("document.querySelector('#dc-g-verdict').style.background")!=="","verdict is colour coded");
 ok(await ev("!!document.querySelector('#dc-g-see')&&!!document.querySelector('#dc-g-copy')"),"See rows + Copy SQL offered");
 // between dates
 await ev("toHome()");await ev(P+".querySelector('[data-goal=dates]').click()");await ev(P+".querySelector('[data-chk=between]').click()");
 ok(await ev("document.querySelector('#dc-g-f-c').value")==="CreatedDate__c","date column preselected (only date columns offered)");
 await ev("document.querySelector('#dc-g-run').click()");
 ok(await ev("document.querySelector('#dc-g-msg').textContent.includes('start date')"),"between: asks for both dates");
 await ev("document.querySelector('#dc-g-d1').value='2026-11-01';document.querySelector('#dc-g-d1').onchange();document.querySelector('#dc-g-d2').value='2026-11-05';document.querySelector('#dc-g-d2').onchange()");
 await ev("document.querySelector('#dc-g-run').click()");await wait(300);
 ok(await ev("document.querySelector('#dc-g-verdict').innerText.includes('25 of 100 rows (25%)')"),"between: 25 of 100 rows");
 ok(await ev("window.__sqls.some(s=>/BETWEEN TIMESTAMP '2026-11-01 00:00:00' AND TIMESTAMP '2026-11-05 23:59:59'/.test(s))"),"timestamp column: end date includes the whole day");
 await ev("document.querySelector('#dc-g-see').click()");await wait(300);
 ok(await ev("document.querySelector('#dc-g-rows').innerText.includes('r1')&&document.querySelector('#dc-g-rows').innerText.includes('Download CSV')"),"See the rows shows rows + CSV link");
 // missing table
 await ev("toHome()");await ev(P+".querySelector('[data-goal=loaded]').click()");await ev(P+".querySelector('[data-chk=blank]').click()");
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Missing__dlm';t.onchange()");await wait(200);
 ok(await ev("document.querySelector('#dc-g-msg').textContent.includes('not found in this data space')"),"missing table: explains data space");
 await ev("toHome();");await ev(P+".querySelector('[data-goal=loaded]').click()");await ev(P+".querySelector('[data-chk=distinct]').click()");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='OTHER_SFP_EX_identity_663F1D12__dll')"),"object-list row (label with hyphens) becomes the DLO API name when the DLO tab is active");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='Real_Attr__dll')&&![...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='Some_Label__dll')"),"a row that carries a real API name uses it as-is");
 // switch rail to Data Model Objects, refresh, pick a derived DMO name whose first guess does not exist
 await ev("document.getElementById('r-dlo').className='';document.getElementById('r-dmo').className='slds-is-active';document.querySelector('.dc-g-refresh').click()");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-all option')].some(o=>o.value==='Foo_Bar__dlm')"),"after switching to the DMO tab + refresh, rows get the __dlm suffix");
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Foo_Bar__dlm';t.onchange()");await wait(300);
 ok(await ev("document.querySelector('#dc-g-f-t').value")==="ssot__Foo_Bar__dlm","wrong first guess falls back to the ssot__ name automatically");
 ok(await ev("document.querySelector('#dc-g-f-c').tagName")==="SELECT","columns load for the corrected name");
 // role-based suggestions + dependent columns
 await ev("toHome();");await ev(P+".querySelector('[data-goal=idr]').click()");await ev(P+".querySelector('[data-chk=idrSourceMissing]').click()");await wait(300);
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-link option')].length>0&&[...document.querySelectorAll('#dc-g-tables-link option')].every(o=>/Link/i.test(o.value))"),"link-table field suggests ONLY identity-link objects");
 ok(await ev("[...document.querySelectorAll('#dc-g-tables-source option')].length>0&&[...document.querySelectorAll('#dc-g-tables-source option')].every(o=>!/Link/i.test(o.value)&&!/^Unified/i.test(o.value))"),"source-table field hides link/unified helper tables");
 ok(await ev("document.querySelector('#dc-g-f-t').getAttribute('list')")==="dc-g-tables-source"&&await ev("document.querySelector('#dc-g-f-t2').getAttribute('list')")==="dc-g-tables-link","each table field points at its own role list");
 ok(await ev("document.querySelector('#dc-g-f-c2')&&document.querySelector('#dc-g-f-c2').tagName")==="SELECT","link column becomes a dropdown automatically from the prefilled link table (no extra click)");
 ok(await ev("document.querySelector('#dc-g-f-c').tagName")==="SELECT","source ID column loads from the chosen source table");
 // optional tables blank unless seen; run does not demand them
 await ev("toHome();");await ev(P+".querySelector('[data-goal=idrready]').click()");await ev(P+".querySelector('[data-chk=dqBySource]').click()");await wait(300);
 ok(await ev("document.querySelector('#dc-g-f-te')&&document.querySelector('#dc-g-f-te').value")==="","optional contact-point table stays blank when that object was never seen");
 ok(await ev("document.querySelector('#dc-g-f-te').getAttribute('list')")==="dc-g-tables-cp-email","optional table suggests only contact-point-email objects");
 // date presets
 await ev("toHome();");await ev(P+".querySelector('[data-goal=dates]').click()");await ev(P+".querySelector('[data-chk=between]').click()");await wait(300);
 await ev("document.querySelector('[data-dc-preset=\"7\"]').click()");
 ok(await ev("!!document.querySelector('#dc-g-d1').value&&!!document.querySelector('#dc-g-d2').value&&document.querySelector('#dc-g-d1').value<document.querySelector('#dc-g-d2').value"),"'Last 7 days' preset fills both dates");
 // classic panel is gone; its unique check (cardinality) lives in the guided panel
 await ev("toHome();");await ev(P+".querySelector('[data-goal=mapping]').click()");
 ok(await ev("!!document.querySelector('[data-chk=cardinality]')&&!document.querySelector('#dc-g-classic')&&typeof openTemplatesPanel==='undefined'"),"classic link removed; cardinality check offered under mapping");
 await ev("document.querySelector('[data-chk=cardinality]').click()");await wait(300);
 await ev("var t=document.querySelector('#dc-g-f-t');t.value='Policy__dlm';t.onchange()");await wait(300);
 await ev("var c=document.querySelector('#dc-g-f-c');c.value='Email__c';c.onchange();document.querySelector('#dc-g-f-n').value='2';document.querySelector('#dc-g-f-n').onchange&&document.querySelector('#dc-g-f-n').onchange()");
 await ev("document.querySelector('#dc-g-run').click()");await wait(300);
 ok(await ev("window.__sqls.some(function(q){return /HAVING COUNT\\(\\*\\) <> 2|record_count <> 2/.test(q)})"),"cardinality builds the expected-N SQL from the form value");
 console.log("\n"+n+" checks passed");ws.close();ch.kill();srv.close();process.exit(0);
})().catch(e=>{console.error("FAIL",e.message);process.exit(1);});
