/* Proofreader settings page. MIT licence. */
(function () {
  var AP = window.Proofreader;
  var $ = function (id) { return document.getElementById(id); };
  var S = AP.prepare({});
  var LANG = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

  AP.PROVIDERS.forEach(function (p) {
    var o = document.createElement("option");
    o.value = p.id;
    o.textContent = p.label;
    $("provider").appendChild(o);
  });

  function show(text, ok) {
    $("status").textContent = text;
    $("status").className = ok ? "ok" : "bad";
  }

  /* Keeps what was typed for one provider before showing another. */
  function capture() {
    var id = $("provider").dataset.current;
    if (!id) return;
    S.keys[id] = $("apiKey").value.trim();
    S.models[id] = $("model").value.trim();
    S.baseUrls[id] = $("baseUrl").value.trim();
  }

  function showProvider(id) {
    var p = AP.provider(id);
    $("provider").value = p.id;
    $("provider").dataset.current = p.id;
    $("providerHelp").textContent = p.help || "";
    var cloud = p.kind !== "none" && p.kind !== "chrome";
    $("keyBox").hidden = !(p.needsKey || p.id === "custom");
    $("apiKey").value = S.keys[p.id] || "";
    $("apiKey").placeholder = p.keyHint || (p.id === "custom" ? "Only if the service needs one" : "");
    $("keyHint").innerHTML = p.keyUrl ? 'Get a key at <a href="' + p.keyUrl + '" target="_blank" rel="noopener">' + p.keyUrl.replace(/^https:\/\//, "") + "</a>. The key stays on this computer." : "The key stays on this computer.";
    $("baseBox").hidden = !(p.id === "custom" || p.id === "ollama");
    $("baseUrl").value = S.baseUrls[p.id] || p.base || "";
    $("modelBox").hidden = !cloud;
    $("model").value = S.models[p.id] || (p.models && p.models[0]) || "";
    $("modelList").innerHTML = "";
    (p.models || []).forEach(function (m) {
      var o = document.createElement("option");
      o.value = m;
      $("modelList").appendChild(o);
    });
    $("chromeBox").hidden = p.id !== "chrome";
    if (p.id === "chrome") checkChrome();
  }

  $("provider").addEventListener("change", function () {
    capture();
    showProvider($("provider").value);
  });

  /* ---------- Chrome on-device AI ---------- */
  async function checkChrome() {
    var st = $("chromeStatus");
    var dl = $("chromeDownload");
    dl.hidden = true;
    if (typeof LanguageModel === "undefined") {
      st.textContent = "This Chrome has no on-device AI. Update Chrome to the newest version, or choose another AI.";
      return;
    }
    try {
      var a = await LanguageModel.availability(LANG);
      if (a === "available") st.textContent = "Ready. The AI runs on this computer. Nothing leaves it.";
      else if (a === "unavailable") st.textContent = "Not possible on this computer. It needs more memory or a stronger graphics card. Choose another AI.";
      else { st.textContent = "Not downloaded yet. It is a large download (a few GB), one time only."; dl.hidden = false; }
    } catch (e) {
      st.textContent = "Could not check: " + (e.message || e);
    }
  }

  $("chromeDownload").addEventListener("click", async function () {
    var st = $("chromeStatus");
    var dl = $("chromeDownload");
    dl.disabled = true;
    st.textContent = "Downloading\u2026 You can keep using Chrome.";
    try {
      var session = await LanguageModel.create(Object.assign({
        monitor: function (m) {
          m.addEventListener("downloadprogress", function (e) {
            st.textContent = "Downloading\u2026 " + Math.round((e.loaded || 0) * 100) + "%";
          });
        }
      }, LANG));
      session.destroy();
      checkChrome();
    } catch (e) {
      st.textContent = "The download did not work: " + (e.message || e);
    } finally {
      dl.disabled = false;
    }
  });

  /* ---------- Load and save ---------- */
  var FIELDS = ["profile", "keep", "typos", "signatureStarts", "hideWords", "quickReplies", "mode"];

  chrome.storage.local.get({ settings: {} }, function (d) {
    S = AP.prepare(d.settings || {});
    FIELDS.forEach(function (f) { $(f).value = S[f] || ""; });
    $("hidePrivate").checked = S.hidePrivate !== false;
    showProvider(S.provider);
  });

  function collect() {
    capture();
    S.provider = $("provider").value;
    FIELDS.forEach(function (f) { S[f] = $(f).value; });
    S.hidePrivate = $("hidePrivate").checked;
    return S;
  }

  function save() {
    var data = collect();
    return chrome.storage.local.set({ settings: data }).then(function () { return data; });
  }

  $("save").addEventListener("click", function () { save().then(function () { show("Saved.", true); }); });

  /* A custom AI address needs access to that one address. Chrome asks the person. */
  function askForAddress() {
    if ($("provider").value !== "custom") return Promise.resolve(true);
    var origin;
    try { origin = new URL($("baseUrl").value.trim()).origin + "/*"; } catch (e) { return Promise.resolve(true); }
    return chrome.permissions.request({ origins: [origin] }).catch(function () { return false; });
  }

  $("test").addEventListener("click", function () {
    show("Testing\u2026", true);
    askForAddress().then(function (allowed) {
      if (!allowed) throw new Error("Chrome needs your permission to use that address. Click Save and test again, then click Allow.");
      return save();
    }).then(function (d) {
      var cfg = AP.activeConfig(d);
      if (cfg.kind === "none") { show("Saved. The free rules need no test.", true); return; }
      var p = AP.provider(cfg.provider);
      if (p.needsKey && !cfg.apiKey) { show("Paste your API key first.", false); return; }
      return new Promise(function (resolve) {
        chrome.runtime.sendMessage({ action: "test" }, function (r) {
          if (r && r.ok) show("Saved. It works.", true);
          else show((r && r.error) || "The test did not work.", false);
          resolve();
        });
      });
    }).catch(function (e) { show(e.message || String(e), false); });
  });

  /* ---------- Export and import (no keys) ---------- */
  $("export").addEventListener("click", function () {
    var d = collect();
    var out = {};
    Object.keys(d).forEach(function (k) { if (k !== "keys") out[k] = d[k]; });
    var blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "proofreader-settings.json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });

  $("importBtn").addEventListener("click", function () { $("importFile").click(); });
  $("importFile").addEventListener("change", function () {
    var f = $("importFile").files[0];
    if (!f) return;
    f.text().then(function (t) {
      var d = JSON.parse(t);
      var keys = S.keys;
      S = AP.prepare(Object.assign({}, S, d, { keys: keys }));
      FIELDS.forEach(function (k) { $(k).value = S[k] || ""; });
      $("hidePrivate").checked = S.hidePrivate !== false;
      showProvider(S.provider);
      return save();
    }).then(function () { show("Imported and saved. Add your API key if this computer needs one.", true); })
      .catch(function () { show("That file could not be read.", false); });
  });
})();
