/* Proofreader: Outlook task pane. MIT licence. */
(function () {
  var AP = window.Proofreader;
  var $ = function (id) { return document.getElementById(id); };
  var S = AP.prepare({});
  var last = null;          /* the result shown in Check: { text, result, plain } */
  var busy = false;
  var writing = false;      /* a Rewrite or Reply result is open, so the free check waits */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- Settings: one JSON value in the mailbox settings (they follow you to every computer) ---------- */
  function loadSettings() {
    var rs = Office.context.roamingSettings;
    var raw = rs.get("settings");
    var data = {};
    if (raw) { try { data = JSON.parse(raw); } catch (e) { data = {}; } }
    else if (rs.get("apiKey") || rs.get("geminiKey")) {
      /* Version 1 settings: keep the keys. */
      var keys = {};
      if (rs.get("apiKey")) keys.anthropic = rs.get("apiKey");
      if (rs.get("geminiKey")) keys.gemini = rs.get("geminiKey");
      var models = {};
      if (rs.get("modelAnthropic")) models.anthropic = rs.get("modelAnthropic");
      if (rs.get("modelGemini")) models.gemini = rs.get("modelGemini");
      data = {
        provider: rs.get("provider") === "gemini" ? "gemini" : (keys.anthropic ? "anthropic" : "gemini"),
        keys: keys, models: models, mode: rs.get("mode") || "light", keep: rs.get("extraWords") || "",
        checkOnSend: rs.get("checkOnSend") !== false, autoCheck: rs.get("autoCheck") !== false
      };
    }
    S = AP.prepare(data);
    $("providerName").textContent = AP.provider(S.provider).label;
  }

  function saveSettings() {
    Office.context.roamingSettings.set("settings", JSON.stringify(S));
    return new Promise(function (resolve, reject) {
      Office.context.roamingSettings.saveAsync(function (r) {
        if (r.status === Office.AsyncResultStatus.Succeeded) resolve();
        else reject(new Error("Could not save the settings."));
      });
    });
  }

  /* ---------- Outlook helpers ---------- */
  function item() { return Office.context.mailbox.item; }

  function call(fn) {
    return new Promise(function (resolve, reject) {
      fn(function (r) {
        if (r.status === Office.AsyncResultStatus.Succeeded) resolve(r.value);
        else reject(new Error((r.error && r.error.message) || "Outlook did not answer."));
      });
    });
  }

  function getHtml() { return call(function (cb) { item().body.getAsync(Office.CoercionType.Html, cb); }).then(function (v) { return v || ""; }); }
  function getRawText() { return call(function (cb) { item().body.getAsync(Office.CoercionType.Text, cb); }).then(function (v) { return v || ""; }); }
  function getPlain() { return getRawText().then(AP.plainForCheck); }
  function setHtml(html) { return call(function (cb) { item().body.setAsync(html, { coercionType: Office.CoercionType.Html }, cb); }); }

  function textOf(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    return AP.buildTextMap(doc.body).text;
  }

  function session(method, key, value) {
    return new Promise(function (resolve) {
      try {
        var sd = item().sessionData;
        if (!sd) return resolve(null);
        var cb = function (r) { resolve(r.status === Office.AsyncResultStatus.Succeeded ? (r.value === undefined ? true : r.value) : null); };
        if (method === "get") sd.getAsync(key, cb);
        else if (method === "set") sd.setAsync(key, value, cb);
        else sd.removeAsync(key, cb);
      } catch (e) { resolve(null); }
    });
  }

  /* Tells the check on Send that the AI already checked this exact text. */
  function markChecked(plain) {
    var p = plain !== undefined ? Promise.resolve(plain) : getPlain();
    return p.then(function (t) { auto.lastChecked = t; auto.lastSeen = t; return session("set", "prOk", t); }).catch(function () {});
  }

  /* ---------- Tabs ---------- */
  var current = "check";
  function showTab(name) {
    current = name;
    document.querySelectorAll(".tab").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-tab") === name); });
    document.querySelectorAll(".pane").forEach(function (p) { p.hidden = p.getAttribute("data-pane") !== name; });
    if (name === "reply") prepareReply();
    if (name === "quick") showQuick();
    if (name === "translate") prepareTranslate();
    if (dictation && name !== "dictate") { dictation.close(); dictation = null; }
    if (name === "dictate" && !dictation) showDictation();
    if (name === "check") writing = false;
  }

  function chips(container, onPick, keepSelection) {
    var el = document.querySelector('.chips[data-for="' + container + '"]');
    el.innerHTML = AP.STYLES.map(function (s) {
      return '<button class="chip' + (keepSelection && s.id === "clearer" ? " on" : "") + '" data-style="' + s.id + '" type="button">' + s.label + "</button>";
    }).join("");
    el.querySelectorAll(".chip").forEach(function (b) {
      b.addEventListener("click", function () {
        el.querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("on", c === b); });
        onPick(b.getAttribute("data-style"));
      });
    });
  }

  function needsAi(what) {
    return '<div class="info">' + what + " needs an AI. Open Settings and choose one. A free choice: OpenRouter's free tier, or Ollama on your computer.</div>";
  }

  function privacyLine(hidden) {
    if (AP.isLocal(S.provider)) return '<div class="info">Your text stayed on this computer.</div>';
    if (hidden) return '<div class="info">' + hidden + " private details (names, amounts, dates, addresses) were hidden from the AI and put back here.</div>";
    return "";
  }

  /* ---------- Check ---------- */
  function setStatus(h) { $("autoStatus").innerHTML = h; }

  function render(text, res, plain) {
    last = { text: text, result: res, plain: plain };
    var located = AP.locateEdits(text, res.edits);
    var h = "";
    if (res.aiError) h += '<div class="info err">The AI check did not run: ' + esc(res.aiError) + "</div>";
    if (located.length) {
      h += '<div class="msg">' + located.length + (located.length === 1 ? " change" : " changes") + ". Untick any you do not want.</div>";
      located.forEach(function (e) {
        h += '<label class="row"><input type="checkbox" checked data-id="' + e.id + '"><span>' +
          '<span class="was">' + esc(e.was) + '</span> \u2192 <span class="now">' + esc(e.now) + "</span>" +
          (e.source === "rules" ? '<span class="tag free">free check</span>' : '<span class="tag ai">AI</span>') +
          (e.guess ? '<span class="tag guess">guess: check</span>' : "") +
          '<span class="meta">' + esc(e.type) + "</span></span></label>";
      });
      h += '<div class="rowbtns"><button id="applyBtn" class="primary" type="button">Apply changes</button></div>';
    } else if (res.ai) {
      h += '<div class="msg ok">Clean. The AI found nothing to fix.</div>';
    }
    if (res.flags && res.flags.length) {
      h += '<div class="flags"><b>To check</b>' + res.flags.map(function (f) { return "<div>\u26a0 " + esc(f) + "</div>"; }).join("") + "</div>";
    }
    $("checkResult").innerHTML = h;
    var apply = $("applyBtn");
    if (apply) apply.addEventListener("click", applyChanges);
    if (res.ai && !located.length && !res.aiError) markChecked(plain);
    return located.length;
  }

  async function runCheck(useAi) {
    if (busy) return;
    busy = true;
    var btn = $("checkBtn");
    btn.disabled = true;
    if (useAi) $("checkResult").innerHTML = '<div class="msg"><span class="spin"></span>Checking your email\u2026</div>';
    try {
      var plain = await getPlain();
      var text = textOf(await getHtml());
      if (!text.trim()) { $("checkResult").innerHTML = useAi ? '<div class="msg">There is no text to check yet.</div>' : ""; setStatus(""); return; }
      var res = useAi
        ? await AP.proofread(S, text, $("reread").checked ? "reread" : S.mode)
        : { edits: AP.localCheck(text), flags: [], ai: false };
      var n = render(text, res, plain);
      setStatus(n ? "<b>" + n + (n === 1 ? " possible mistake" : " possible mistakes") + "</b> found." + (useAi ? "" : " Free check, no AI.")
        : '<span class="ok">\u2713 No mistakes found' + (useAi ? "." : " by the free check.") + "</span>");
    } catch (e) {
      $("checkResult").innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>";
    } finally {
      busy = false;
      btn.disabled = false;
    }
  }

  async function applyChanges() {
    if (!last) return;
    var set = new Set();
    document.querySelectorAll("input[data-id]").forEach(function (c) { if (c.checked) set.add(Number(c.getAttribute("data-id"))); });
    var wasAi = last.result.ai && !last.result.aiError;
    try {
      var html = await getHtml();
      if (textOf(html) !== last.text) {
        $("checkResult").innerHTML = '<div class="msg">You changed the email after the check. Check again.</div>';
        return;
      }
      var n = 0;
      if (set.size) {
        var out = AP.applyToHtml(html, last.result.edits, set);
        await setHtml(out.html);
        n = out.applied;
      }
      /* You reviewed the list, so the check on Send does not ask again for this text.
         With an AI chosen, only an AI check counts, so that Send still gets the AI check. */
      if (wasAi || S.provider === "rules") await markChecked();
      else { var p = await getPlain(); auto.lastSeen = p; auto.lastChecked = p; }
      setStatus("");
      $("checkResult").innerHTML = '<div class="msg ok">Done. ' + n + (n === 1 ? " change" : " changes") + " applied.</div>";
      last = null;
    } catch (e) {
      $("checkResult").innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>";
    }
  }

  /* Shows the result of the check on Send, if there is one. */
  async function showSendResult() {
    var raw = await session("get", "prResult");
    if (!raw || raw === true) return false;
    await session("remove", "prResult");
    try {
      var stored = JSON.parse(raw);
      var html = await getHtml();
      var plain = await getPlain();
      showTab("check");
      var n = render(textOf(html), { edits: stored.edits || [], flags: stored.flags || [], ai: !!stored.ai }, plain);
      setStatus("<b>The check on Send found " + n + (n === 1 ? " mistake" : " mistakes") + ".</b> Fix them, then click Send again.");
      auto.lastSeen = plain; auto.lastChecked = plain;
      return true;
    } catch (e) { return false; }
  }

  /* ---------- Free check while writing ---------- */
  var auto = { lastSeen: null, stableSince: 0, lastChecked: null, timer: null };

  async function autoTick() {
    if (!S.autoCheck || busy || writing || current !== "check" || !$("settings").hidden) return;
    var p;
    try { p = await getPlain(); } catch (e) { return; }
    var now = Date.now();
    if (p !== auto.lastSeen) { auto.lastSeen = p; auto.stableSince = now; return; }
    if (now - auto.stableSince < 2500 || p === auto.lastChecked) return;
    auto.lastChecked = p;
    if (!p.replace(/\s/g, "")) { setStatus(""); $("checkResult").innerHTML = ""; return; }
    var useAi = S.aiWhileWriting && S.provider !== "rules";
    if (useAi) setStatus('<span class="spin"></span>Checking as you write\u2026');
    await runCheck(useAi);
  }

  /* ---------- Rewrite ---------- */
  async function rewrite(style) {
    var out = $("rewriteResult");
    if (S.provider === "rules") { out.innerHTML = needsAi("Rewrite"); return; }
    writing = true;
    out.innerHTML = '<div class="msg"><span class="spin"></span>Rewording your email\u2026</div>';
    try {
      var html = await getHtml();
      var text = textOf(html);
      if (!text.trim()) { out.innerHTML = '<div class="msg">There is no text to reword yet.</div>'; writing = false; return; }
      var r = await AP.rewriteText(S, text, style);
      showWritten(out, r, text, "Replace my text");
    } catch (e) {
      writing = false;
      out.innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>";
    }
  }

  function showWritten(out, r, original, label, both) {
    out.innerHTML = '<div class="lbl">You can edit it here before you use it.</div><textarea class="out" dir="auto"></textarea>' +
      (r.notes.length ? '<div class="notes">' + r.notes.map(function (n) { return "<div>\u2022 " + esc(n) + "</div>"; }).join("") + "</div>" : "") +
      privacyLine(r.hidden) +
      '<div class="rowbtns"><button class="primary" data-use type="button">' + label + "</button>" + (both ? '<button class="secondary" data-both type="button">Use both languages</button>' : "") + '<button class="secondary" data-cancel type="button">Cancel</button></div>';
    var ta = out.querySelector("textarea");
    ta.value = r.text;
    out.querySelector("[data-cancel]").addEventListener("click", function () { writing = false; out.innerHTML = ""; });
    async function put(text) {
      try {
        var now = await getHtml();
        if (textOf(now) !== original) { out.innerHTML = '<div class="msg">You changed the email in the meantime. Try again.</div>'; writing = false; return; }
        var res = AP.replaceAllHtml(now, text.replace(/\r\n?/g, "\n").trim());
        if (!res.ok) throw new Error("Could not put the text in.");
        await setHtml(res.html);
        var p = await getPlain();
        auto.lastSeen = p; auto.lastChecked = p;
        writing = false;
        out.innerHTML = '<div class="msg ok">Done. Your email is updated.</div>';
      } catch (e) {
        writing = false;
        out.innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>";
      }
    }
    out.querySelector("[data-use]").addEventListener("click", function () { put(ta.value); });
    var bb = out.querySelector("[data-both]");
    if (bb) bb.addEventListener("click", function () { put(AP.bothLanguages(original, ta.value)); });
  }

  /* ---------- Translate ---------- */
  function langName(l) { return AP.LANGS[l]; }
  function otherLang(t) { return AP.isHebrew(t) ? "en" : "he"; }

  async function prepareTranslate() {
    if (S.provider === "rules") $("transMineResult").innerHTML = needsAi("Translation");
    if ($("transEmail").value.trim()) return;
    try { var t = AP.threadOf(await getRawText()); if (t) $("transEmail").value = t.slice(0, 15000); } catch (e) {}
  }

  async function names() {
    var list = [];
    (await recipients()).forEach(function (r) { if (r.displayName) list.push(r.displayName); if (r.emailAddress) list.push(r.emailAddress); });
    return list;
  }

  async function translateMine() {
    var out = $("transMineResult");
    if (S.provider === "rules") { out.innerHTML = needsAi("Translation"); return; }
    writing = true;
    try {
      var text = textOf(await getHtml());
      if (!text.trim()) { writing = false; out.innerHTML = '<div class="msg">There is no text to translate yet.</div>'; return; }
      var to = otherLang(text);
      out.innerHTML = '<div class="msg"><span class="spin"></span>Translating to ' + langName(to) + "\u2026</div>";
      showWritten(out, await AP.translateText(S, text, to, { names: await names() }), text, "Replace my text", true);
    } catch (e) {
      writing = false;
      out.innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>";
    }
  }

  async function translateTheirs() {
    var out = $("transTheirsResult");
    if (S.provider === "rules") { out.innerHTML = needsAi("Translation"); return; }
    var text = $("transEmail").value;
    if (!text.trim()) { out.innerHTML = '<div class="msg">Paste the email first.</div>'; return; }
    var to = otherLang(text);
    out.innerHTML = '<div class="msg"><span class="spin"></span>Translating to ' + langName(to) + "\u2026</div>";
    try {
      var r = await AP.translateText(S, text, to, { names: await names() });
      out.innerHTML = '<div class="read" dir="auto">' + esc(r.text) + "</div>" +
        (r.notes.length ? '<div class="notes">' + r.notes.map(function (n) { return "<div>\u2022 " + esc(n) + "</div>"; }).join("") + "</div>" : "") + privacyLine(r.hidden);
    } catch (e) { out.innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>"; }
  }

  /* ---------- Dictate ---------- */
  var dictation = null;

  function insertText(text) {
    return call(function (cb) {
      if (AP.hasRtl(text)) item().body.setSelectedDataAsync(AP.textToHtml(text), { coercionType: Office.CoercionType.Html }, cb);
      else item().body.setSelectedDataAsync(text, { coercionType: Office.CoercionType.Text }, cb);
    }).catch(function () { throw new Error("Click in the email first, then try again. You can also click Copy."); });
  }

  function saveSome(changes) {
    Object.keys(changes).forEach(function (k) { S[k] = changes[k]; });
    return saveSettings();
  }

  function showDictation() {
    dictation = AP.mountDictation($("dictateBox"), {
      settings: S,
      save: saveSome,
      clean: function (spoken) { return AP.cleanDictation(S, spoken); },
      use: insertText,
      onMicBlocked: function (box) {
        box.innerHTML = '<div class="info">Outlook does not let this pane use the microphone. Try a separate window.</div>' +
          '<button class="primary wide" type="button" data-win>Open the dictation window</button>';
        box.querySelector("[data-win]").addEventListener("click", openDictationWindow);
      }
    });
  }

  /* Some Outlook versions block the microphone in the pane but not in a separate window.
     The window gets the settings by message. They never go in its web address. */
  function openDictationWindow() {
    var box = $("dictateBox");
    if (!Office.context.requirements.isSetSupported("DialogApi", "1.2")) {
      box.innerHTML = '<div class="info">This Outlook cannot open the dictation window. Use the dictation in the Chrome extension, then click Copy.</div>';
      return;
    }
    Office.context.ui.displayDialogAsync(new URL("dictate.html", location.href).href, { height: 65, width: 30 }, function (r) {
      if (r.status !== Office.AsyncResultStatus.Succeeded) {
        box.innerHTML = '<div class="msg err">Outlook did not open the window. ' + esc((r.error && r.error.message) || "") + "</div>";
        return;
      }
      var win = r.value;
      win.addEventHandler(Office.EventType.DialogMessageReceived, function (arg) {
        var m;
        try { m = JSON.parse(arg.message); } catch (e) { return; }
        if (m.type === "ready") win.messageChild(JSON.stringify({ type: "settings", settings: S }));
        if (m.type === "save") {
          if (m.changes && typeof m.changes === "object") {
            var ok = {};
            ["speechConsent", "speechLang"].forEach(function (k) { if (typeof m.changes[k] === "string") ok[k] = m.changes[k]; });
            saveSome(ok).catch(function () {});
          }
        }
        if (m.type === "text") {
          insertText(String(m.text || "")).then(function () { win.close(); }, function (e) {
            win.messageChild(JSON.stringify({ type: "error", message: e.message }));
          });
        }
      });
    });
  }

  /* ---------- Reply ---------- */
  var replyStyle = "clearer";

  async function prepareReply() {
    if (S.provider === "rules") { $("replyResult").innerHTML = needsAi("Reply"); }
    if ($("replyEmail").value.trim()) return;
    try {
      var thread = AP.threadOf(await getRawText());
      if (thread) $("replyEmail").value = thread.slice(0, 12000);
    } catch (e) {}
  }

  function recipients() {
    return new Promise(function (resolve) {
      try { item().to.getAsync(function (r) { resolve(r.status === Office.AsyncResultStatus.Succeeded ? r.value || [] : []); }); }
      catch (e) { resolve([]); }
    });
  }

  function subject() {
    return new Promise(function (resolve) {
      try { item().subject.getAsync(function (r) { resolve(r.status === Office.AsyncResultStatus.Succeeded ? r.value || "" : ""); }); }
      catch (e) { resolve(""); }
    });
  }

  async function draftReply() {
    var out = $("replyResult");
    if (S.provider === "rules") { out.innerHTML = needsAi("Reply"); return; }
    writing = true;
    out.innerHTML = '<div class="msg"><span class="spin"></span>Drafting your reply\u2026</div>';
    try {
      var html = await getHtml();
      var draft = textOf(html);
      var to = await recipients();
      var names = [];
      to.forEach(function (r) {
        if (r.displayName) names.push(r.displayName);
        if (r.emailAddress) names.push(r.emailAddress);
      });
      var r = await AP.draftReply(S, {
        email: $("replyEmail").value,
        notes: $("replyNotes").value,
        draft: draft,
        from: to[0] ? (to[0].displayName || "") : "",
        subject: await subject(),
        lang: $("replyLang").value,
        style: replyStyle,
        names: names
      });
      showWritten(out, r, draft, "Put in my email");
    } catch (e) {
      writing = false;
      out.innerHTML = '<div class="msg err">' + esc(e.message || e) + "</div>";
    }
  }

  /* ---------- Quick replies ---------- */
  function showQuick() {
    var list = AP.quickReplyList(S);
    var box = $("quickList");
    box.innerHTML = list.length ? "" : '<div class="info">You have no quick replies yet. Add them in Settings.</div>';
    list.forEach(function (q) {
      var b = document.createElement("button");
      b.className = "qr";
      b.type = "button";
      b.textContent = q;
      b.addEventListener("click", function () {
        item().body.setSelectedDataAsync(q, { coercionType: Office.CoercionType.Text }, function (r) {
          if (r.status !== Office.AsyncResultStatus.Succeeded) box.insertAdjacentHTML("afterbegin", '<div class="msg err">Click in the email first, then try again.</div>');
        });
      });
      box.appendChild(b);
    });
  }

  /* ---------- Settings screen ---------- */
  var FIELDS = ["profile", "keep", "typos", "signatureStarts", "hideWords", "quickReplies"];
  var CHECKS = ["hidePrivate", "autoCheck", "aiWhileWriting", "checkOnSend"];

  function capture() {
    var id = $("provider").dataset.current;
    if (!id) return;
    S.keys[id] = $("apiKey").value.trim();
    S.models[id] = $("model").value.trim();
    S.baseUrls[id] = $("baseUrl").value.trim();
  }

  function showProvider(id) {
    var p = AP.provider(id === "chrome" ? "rules" : id);
    $("provider").value = p.id;
    $("provider").dataset.current = p.id;
    $("providerHelp").textContent = p.help || "";
    $("keyBox").hidden = !(p.needsKey || p.id === "custom");
    $("apiKey").value = S.keys[p.id] || "";
    $("apiKey").placeholder = p.keyHint || "";
    $("keyHint").textContent = p.keyUrl ? "Get a key at " + p.keyUrl.replace(/^https:\/\//, "") + ". Saved in your mailbox settings, private to you." : "";
    $("baseBox").hidden = !(p.id === "custom" || p.id === "ollama");
    $("baseUrl").value = S.baseUrls[p.id] || p.base || "";
    $("modelBox").hidden = p.kind === "none";
    $("model").value = S.models[p.id] || (p.models && p.models[0]) || "";
    $("modelList").innerHTML = (p.models || []).map(function (m) { return '<option value="' + esc(m) + '">'; }).join("");
  }

  function captureSpeech() {
    var id = $("speechProvider").dataset.current;
    if (!id) return;
    var p = AP.speechProvider(id);
    if (p.key) S.keys[p.key] = $("speechKey").value.trim();
    if (p.models) S.speechModels[id] = $("speechModel").value.trim();
    if (p.own) S.speechBase = $("speechBase").value.trim();
  }

  function showSpeech(id) {
    var p = AP.speechProvider(id === "chrome" ? "off" : id);
    $("speechProvider").value = p.id;
    $("speechProvider").dataset.current = p.id;
    $("speechHelp").textContent = p.help;
    $("speechKeyBox").hidden = !p.key;
    $("speechKey").value = p.key ? S.keys[p.key] || "" : "";
    $("speechBaseBox").hidden = !p.own;
    $("speechBase").value = S.speechBase || p.base || "";
    $("speechModelBox").hidden = !p.models;
    $("speechModel").value = S.speechModels[p.id] || (p.models && p.models[0]) || "";
    $("speechWarn").hidden = p.kind === "off" || AP.speechConfig(Object.assign({}, S, { speechProvider: p.id })).local;
  }

  function fillSettings() {
    FIELDS.forEach(function (f) { $(f).value = S[f] || ""; });
    CHECKS.forEach(function (f) { $(f).checked = S[f] !== false && !!S[f]; });
    $("hidePrivate").checked = S.hidePrivate !== false;
    $("autoCheck").checked = S.autoCheck !== false;
    $("checkOnSend").checked = S.checkOnSend !== false;
    showProvider(S.provider);
    showSpeech(S.speechProvider);
  }

  function showSettings(show) {
    if (dictation) { dictation.close(); dictation = null; }
    if (!show && current === "dictate") showTab("check");
    if (show) fillSettings();
    $("settings").hidden = !show;
    $("main").hidden = show;
  }

  async function saveFromScreen() {
    var st = $("settingsStatus");
    capture();
    captureSpeech();
    S.provider = $("provider").value;
    S.speechProvider = $("speechProvider").value;
    /* This version of Outlook has no private translation. */
    S.translateWith = "ai";
    FIELDS.forEach(function (f) { S[f] = $(f).value; });
    CHECKS.forEach(function (f) { S[f] = $(f).checked; });
    S = AP.prepare(S);
    var cfg = AP.activeConfig(S);
    var p = AP.provider(cfg.provider);
    if (p.needsKey && !cfg.apiKey) { st.innerHTML = '<span class="err">Paste your API key first.</span>'; return; }
    st.innerHTML = '<span class="spin"></span>Testing\u2026';
    try {
      await AP.testConfig(cfg);
      await saveSettings();
      $("providerName").textContent = p.label;
      st.innerHTML = '<span class="ok">Saved. It works.</span>';
      setTimeout(function () { showSettings(false); st.innerHTML = ""; }, 800);
    } catch (e) {
      st.innerHTML = '<span class="err">' + esc(e.message || e) + "</span>";
    }
  }

  Office.onReady(function () {
    AP.PROVIDERS.forEach(function (p) {
      if (p.chromeOnly) return;
      var o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.label;
      $("provider").appendChild(o);
    });
    AP.SPEECH.forEach(function (p) {
      if (p.chromeOnly) return;
      var o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.label;
      $("speechProvider").appendChild(o);
    });
    loadSettings();

    document.querySelectorAll(".tab").forEach(function (b) {
      b.addEventListener("click", function () { showTab(b.getAttribute("data-tab")); });
    });
    chips("rewrite", rewrite, false);
    chips("reply", function (st) { replyStyle = st; }, true);
    $("checkBtn").addEventListener("click", function () {
      if (S.provider === "rules") { $("checkResult").innerHTML = needsAi("The AI check"); runCheck(false); return; }
      runCheck(true);
    });
    $("replyBtn").addEventListener("click", draftReply);
    $("transMine").addEventListener("click", translateMine);
    $("transTheirs").addEventListener("click", translateTheirs);
    $("speechProvider").addEventListener("change", function () { capture(); captureSpeech(); showSpeech($("speechProvider").value); });
    $("speechKey").addEventListener("input", function () {
      var p = AP.speechProvider($("speechProvider").value);
      if (!p.key) return;
      S.keys[p.key] = this.value.trim();
      if ($("provider").value === p.key) $("apiKey").value = this.value;
    });
    $("apiKey").addEventListener("input", function () {
      var p = AP.speechProvider($("speechProvider").value);
      if (p.key && p.key === $("provider").value) $("speechKey").value = this.value;
    });
    $("settingsBtn").addEventListener("click", function () { showSettings($("settings").hidden); });
    $("cancelBtn").addEventListener("click", function () { showSettings(false); });
    $("saveBtn").addEventListener("click", saveFromScreen);
    $("micHere").addEventListener("click", async function () {
      var st = $("micStatus");
      var d = (Office.context.mailbox && Office.context.mailbox.diagnostics) || {};
      st.innerHTML = '<div class="msg"><span class="spin"></span>Listening\u2026 say a few words now.</div>';
      var r = await AP.testMicrophone(3);
      st.innerHTML = '<div class="msg ' + (r.ok ? "ok" : "err") + '">' + esc(r.text) + '</div><p class="hint">' + esc((d.hostName || "") + " " + (d.hostVersion || "")) + "</p>";
    });
    $("micWindow").addEventListener("click", function () {
      var url = new URL("mictest.html", location.href).href;
      Office.context.ui.displayDialogAsync(url, { height: 45, width: 30 }, function (r) {
        if (r.status !== Office.AsyncResultStatus.Succeeded) {
          $("micStatus").innerHTML = '<div class="msg err">Outlook did not open the window: ' + esc((r.error && r.error.message) || "") + "</div>";
        }
      });
    });
    $("provider").addEventListener("change", function () { capture(); showProvider($("provider").value); });
    $("importFile").addEventListener("change", function () {
      var f = $("importFile").files[0];
      if (!f) return;
      f.text().then(function (t) {
        var d = JSON.parse(t);
        delete d.keys;
        capture();
        S = AP.prepare(Object.assign({}, S, d, { keys: S.keys }));
        $("speechProvider").dataset.current = "";
        fillSettings();
        $("settingsStatus").innerHTML = '<span class="ok">Imported. Check the AI choice, then click Save and test.</span>';
      }).catch(function () { $("settingsStatus").innerHTML = '<span class="err">That file could not be read.</span>'; });
    });

    showSendResult().then(function (shown) {
      if (!shown) {
        getPlain().then(function (p) { auto.lastSeen = p; auto.stableSince = 0; }).catch(function () {});
      }
      auto.timer = setInterval(autoTick, 1500);
    });

    try {
      Office.context.mailbox.addHandlerAsync(Office.EventType.ItemChanged, function () {
        auto.lastSeen = null; auto.lastChecked = null; last = null; writing = false;
        $("checkResult").innerHTML = ""; $("replyEmail").value = ""; $("replyResult").innerHTML = ""; $("rewriteResult").innerHTML = "";
        $("transEmail").value = ""; $("transMineResult").innerHTML = ""; $("transTheirsResult").innerHTML = "";
        setStatus("");
      });
    } catch (e) {}
  });
})();
