/* LIST-VIEW probe — READ-ONLY, sends nothing anywhere. Records how Salesforce's OWN list page loads "All Data Streams"
 * (descriptor, request params, how many rows came back, paging token) so the scan can copy it exactly.
 * Use: paste in the console on the Data Streams list -> do NOT reload; click a column header to sort, scroll to the bottom 3-4 times -> Download. Keeps only descriptor/params/counts/sample ids. No tokens, no row contents. */
(function () {
  if (window.__dcListProbe) { window.__dcListProbe.show(); return; }
  var LOG = [], T0 = Date.now();
  function msgOf(body) { try { return JSON.parse(new URLSearchParams(String(body)).get("message")); } catch (e) { return null; } }
  function shape(rv) {
    var o = { arrays: [], tokens: {} };
    (function walk(x, p, d) { if (!x || typeof x !== "object" || d > 7) return;
      if (Array.isArray(x)) { if (x.length >= 3) o.arrays.push(p + "[" + x.length + "]"); if (x[0] && typeof x[0] === "object") walk(x[0], p + "[0]", d + 1); return; }
      for (var k in x) { var v = x[k];
        if (/^(count|totalSize|total|nextPageToken|nextPageUrl|currentPageToken|hasMore|offset|pageSize|totalCount|rowCount|moreRecords|isCountExact)$/i.test(k) && v != null && typeof v !== "object") o.tokens[p + "." + k] = String(v).slice(0, 80);
        walk(v, p + "." + k, d + 1); } })(rv, "rv", 0);
    o.arrays = o.arrays.slice(0, 12); return o;
  }
  var STATIC = /\.(js|css|png|jpe?g|gif|svg|woff2?|ttf|ico|map)(\?|$)/i;
  function record(url, reqBody, txt) {
    if (!txt || STATIC.test(url) || /eventlogging|instrumentation|beacon/i.test(url)) return;
    var m = /\/aura/.test(url) ? msgOf(reqBody) : null, j; try { j = JSON.parse(txt); } catch (e) { j = null; }
    var short = url.replace(/([?&](aura\.token|sid)=)[^&]*/gi, "$1<r>").slice(0, 140);
    if (m && m.actions && j) {
      var by = {}; (j.actions || []).forEach(function (a) { by[a.id] = a; });
      m.actions.forEach(function (a) { var r = by[a.id] || {};
        LOG.push({ t: Date.now() - T0, kind: "aura", descriptor: String(a.descriptor || "").replace(/^(serviceComponent|aura):\/\//, "").split(".").slice(-2).join("."), params: JSON.stringify(a.params || {}).slice(0, 700), state: r.state, bytes: JSON.stringify(r.returnValue || "").length, response: r.state === "SUCCESS" ? shape(r.returnValue) : JSON.stringify(r.error || "").slice(0, 200) }); });
    } else {
      LOG.push({ t: Date.now() - T0, kind: "other", url: short, reqBody: String(reqBody || "").slice(0, 500), bytes: txt.length, response: j ? shape(j) : "(not json)" });
    }
    upd();
  }
  var _f = window.fetch;
  if (_f) window.fetch = function (input, init) { var url = typeof input === "string" ? input : (input && input.url) || "", body = init && init.body, p = _f.apply(this, arguments);
    if (!STATIC.test(url)) p.then(function (r) { return r.clone().text(); }).then(function (t) { record(url, typeof body === "string" ? body : "", t); }).catch(function () {}); return p; };
  var _o = XMLHttpRequest.prototype.open, _s = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__u = String(u); return _o.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) { var x = this; if (x.__u && !STATIC.test(x.__u)) x.addEventListener("loadend", function () { try { record(x.__u, typeof b === "string" ? b : "", x.responseText); } catch (e) {} }); return _s.apply(this, arguments); };
  var box = document.createElement("div"); box.style.cssText = "position:fixed;left:14px;bottom:14px;z-index:2147483647;width:300px;background:#0f172a;color:#e2e8f0;border-radius:10px;padding:10px 12px;font:12px/1.45 sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.45)";
  box.innerHTML = "<b>List-view probe</b> <span style='color:#94a3b8'>(read-only)</span><div class='n' style='margin:6px 0;color:#fbbf24'>0 list calls captured</div><div style='color:#cbd5e1'>Do NOT reload. Click a column header to sort, then scroll the list to the bottom 3-4 times, then Download.</div>";
  var b = document.createElement("button"); b.textContent = "⬇ Download"; b.style.cssText = "margin-top:6px;border:none;border-radius:6px;padding:5px 10px;cursor:pointer;font:600 11px sans-serif;background:#22c55e;color:#052e16"; box.appendChild(b);
  function upd() { box.querySelector(".n").textContent = LOG.length + " list calls captured"; }
  function dl() { var txt = JSON.stringify({ probe: "listview", at: new Date().toISOString(), url: location.pathname + location.search, calls: LOG }, null, 1);
    try { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" })); a.download = "listview-probe.json"; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {}
    try { navigator.clipboard.writeText(txt); } catch (e) {} }
  b.onclick = dl; document.body.appendChild(box);
  window.__dcListProbe = { show: function () { box.style.display = ""; }, log: LOG, download: dl };
})();
