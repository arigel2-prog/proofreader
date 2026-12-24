/* Proofreader: the button and the panel on web pages. MIT licence. */
(function () {
  if (window.__proofreaderLoaded) return;
  window.__proofreaderLoaded = true;

  var AP = window.Proofreader;
  var currentEl = null;
  var hideTimer = null;
  var countTimer = null;
  var host, shadow, btn, panel;
  var tab = "check";
  var settings = null;
  var savedCaret = null;
  var lastSelection = null;
  var run = 0;

  var CSS = [
    ":host{all:initial}",
    "*{box-sizing:border-box;font-family:Segoe UI,system-ui,-apple-system,Arial,sans-serif}",
    ".btn{position:fixed;z-index:2147483647;display:none;align-items:center;gap:6px;padding:6px 11px;border:0;border-radius:999px;background:#1f4e5f;color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)}",
    ".btn:hover{background:#163a47}",
    ".btn svg{width:14px;height:14px}",
    ".btn .count{display:none;min-width:18px;padding:0 5px;border-radius:999px;background:#f0a020;color:#1a1a1a;font-size:11.5px;text-align:center}",
    ".panel{position:fixed;z-index:2147483647;top:64px;right:20px;width:390px;max-height:80vh;display:none;flex-direction:column;background:#fff;color:#1a1a1a;border:1px solid #d6dde0;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.22);font-size:13.5px;overflow:hidden}",
    ".head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#1f4e5f;color:#fff}",
    ".head b{font-size:14px}.head small{opacity:.8;font-size:11.5px;margin-left:6px}",
    ".x{background:none;border:0;color:#fff;font-size:20px;line-height:1;cursor:pointer;padding:0 2px}",
    ".gear{background:none;border:1px solid rgba(255,255,255,.6);border-radius:6px;color:#fff;font-size:12px;cursor:pointer;padding:2px 8px;margin-right:10px;vertical-align:2px}",
    ".tabs{display:flex;border-bottom:1px solid #e3e8ea}",
    ".tab{flex:1 1 auto;padding:9px 3px;border:0;border-bottom:2px solid transparent;background:#fff;cursor:pointer;font-size:12.5px;color:#4b5a5f}",
    ".tab.on{border-bottom-color:#1f4e5f;color:#1f4e5f;font-weight:700}",
    ".body{padding:10px 14px;overflow:auto;flex:1}",
    ".msg{padding:8px 2px;color:#333;line-height:1.45}",
    ".err{color:#a12a1f}.ok{color:#17663a}",
    ".info{padding:7px 9px;margin:6px 0;border-radius:8px;background:#eef4f6;color:#30474f;font-size:12.5px;line-height:1.4}",
    ".row{display:flex;gap:9px;align-items:flex-start;padding:7px 2px;border-bottom:1px solid #eef1f2}",
    ".row input{margin-top:3px;width:15px;height:15px;accent-color:#1f4e5f}",
    ".was{color:#a12a1f;text-decoration:line-through;white-space:pre-wrap}",
    ".now{color:#17663a;font-weight:600;white-space:pre-wrap}",
    ".meta{display:block;margin-top:2px;font-size:11.5px;color:#68767b}",
    ".tag{display:inline-block;margin-left:6px;padding:0 6px;border-radius:6px;font-size:11px;font-weight:600}",
    ".tag.free{background:#e3f2e8;color:#17663a}.tag.ai{background:#e7eef6;color:#244a73}.tag.guess{background:#fff1cc;color:#7a5600}",
    ".flags{margin-top:10px;padding:9px 10px;border-radius:8px;background:#fff7e0;color:#5c4400;line-height:1.4}",
    ".flags div{margin:3px 0}",
    ".foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid #e3e8ea;background:#f8fafa}",
    ".primary,.secondary{flex:1;padding:8px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer}",
    ".primary{background:#1f4e5f;color:#fff;border:0}.primary:disabled{opacity:.5;cursor:default}",
    ".secondary{background:#fff;color:#1f4e5f;border:1px solid #1f4e5f}",
    ".link{background:none;border:0;color:#1f4e5f;text-decoration:underline;cursor:pointer;padding:0;font-size:12.5px}",
    ".chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px}",
    ".chip{padding:5px 10px;border:1px solid #c9d3d6;border-radius:999px;background:#fff;cursor:pointer;font-size:12.5px;color:#1a1a1a}",
    ".chip.on{background:#1f4e5f;border-color:#1f4e5f;color:#fff;font-weight:600}",
    "textarea{width:100%;padding:8px 10px;border:1px solid #c9d3d6;border-radius:8px;font-size:13.5px;line-height:1.45;resize:vertical;color:#1a1a1a;font-family:inherit}",
    "select{width:100%;padding:7px 9px;border:1px solid #c9d3d6;border-radius:8px;font-size:13px;background:#fff;color:#1a1a1a}",
    ".read{max-height:220px;overflow:auto;padding:9px 11px;border:1px solid #c9d3d6;border-radius:8px;white-space:pre-wrap;line-height:1.5}",
    ".wide{width:100%;margin-top:8px}",
    "textarea.big{min-height:170px}textarea.small{min-height:56px}",
    "label.cb{display:flex;gap:7px;align-items:center;font-size:12.5px;color:#4b5a5f;margin:4px 0 6px}",
    ".preview{max-height:90px;overflow:auto;padding:7px 9px;border:1px dashed #c9d3d6;border-radius:8px;font-size:12px;color:#4b5a5f;white-space:pre-wrap}",
    ".qr{display:block;width:100%;text-align:left;padding:8px 10px;margin:0 0 6px;border:1px solid #d6dde0;border-radius:8px;background:#fff;cursor:pointer;font-size:13px;white-space:pre-wrap;color:#1a1a1a}",
    ".qr:hover{border-color:#1f4e5f;background:#f4f8f9}",
    ".notes{margin-top:8px;font-size:12.5px;color:#4b5a5f}.notes div{margin:2px 0}",
    ".lbl{font-weight:600;font-size:12.5px;margin:8px 0 4px;color:#30474f}",
    ".spin{display:inline-block;width:14px;height:14px;margin-right:8px;border:2px solid #c9d3d6;border-top-color:#1f4e5f;border-radius:50%;animation:s .8s linear infinite;vertical-align:-2px}",
    "@keyframes s{to{transform:rotate(360deg)}}"
  ].join("\n");

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>';
  var STYLES = [["clearer", "Clearer"], ["firmer", "Firmer"], ["softer", "Softer"], ["formal", "Formal"], ["shorter", "Shorter"]];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function send(msg) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage(msg, function (resp) {
          if (chrome.runtime.lastError) resolve({ ok: false, error: "Proofreader was updated. Reload this page and try again." });
          else resolve(resp || { ok: false, error: "No answer from Proofreader." });
        });
      } catch (e) {
        resolve({ ok: false, error: "Proofreader was updated. Reload this page and try again." });
      }
    });
  }

  async function loadSettings() {
    var r = await send({ action: "settings" });
    settings = r.ok ? r.result : { provider: "rules", mode: "light", quickReplies: [], providerLabel: "Free rules only (no AI)", local: true };
    AP.setRuleOptions({ typos: settings.typos, keep: settings.keep });
    AP.setSignatureStarts(String(settings.signatureStarts || "").split("\n"));
    return settings;
  }
  try { chrome.storage.onChanged.addListener(function () { loadSettings().then(updateCount); }); } catch (e) {}

  function ensureUi() {
    if (host && host.isConnected) return;
    host = document.createElement("proofreader-ui");
    shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = "<style>" + CSS + "</style>" +
      '<button class="btn" type="button" title="Proofreader (Alt+Shift+P)">' + ICON + 'Proofread<span class="count"></span></button>' +
      '<div class="panel" role="dialog" aria-label="Proofreader"></div>';
    btn = shadow.querySelector(".btn");
    panel = shadow.querySelector(".panel");
    btn.addEventListener("mousedown", function (e) { e.preventDefault(); });
    btn.addEventListener("click", function (e) { e.preventDefault(); if (currentEl) openPanel("check"); });
    panel.addEventListener("mousedown", function (e) {
      var t = e.target;
      if (t && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) e.preventDefault();
    });
    document.documentElement.appendChild(host);
  }

  /* ---------- Which text box ---------- */
  function editableRoot(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.tagName === "TEXTAREA" && !el.readOnly && !el.disabled) return el;
    if (!el.isContentEditable) return null;
    var r = el;
    while (r.parentElement && r.parentElement.isContentEditable) r = r.parentElement;
    return r;
  }

  function deepActive() {
    var a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  function placeButton() {
    if (!currentEl || !currentEl.isConnected || !btn) { hideButton(); return; }
    var r = currentEl.getBoundingClientRect();
    if (r.width < 120 || r.height < 28 || r.bottom < 0 || r.top > innerHeight) { btn.style.display = "none"; return; }
    btn.style.display = "flex";
    var bw = btn.offsetWidth || 110, bh = btn.offsetHeight || 28;
    btn.style.left = Math.max(4, Math.min(r.right, innerWidth) - 8 - bw) + "px";
    btn.style.top = Math.max(4, Math.min(r.bottom, innerHeight) - 8 - bh) + "px";
  }

  function hideButton() { if (btn) btn.style.display = "none"; }

  function getText(el) {
    if (el.tagName === "TEXTAREA") return el.value;
    return AP.buildTextMap(el).text;
  }

  /* The free rules count mistakes as you type. No AI, no cost. */
  function updateCount() {
    if (!btn || !currentEl || !currentEl.isConnected) return;
    var c = btn.querySelector(".count");
    var n = 0;
    try {
      var t = getText(currentEl);
      n = t.trim() ? AP.locateEdits(t, AP.localCheck(t)).length : 0;
    } catch (e) { n = 0; }
    c.textContent = n ? String(n) : "";
    c.style.display = n ? "inline-block" : "none";
    btn.title = n ? n + " possible mistakes found by the free check. Click to see them." : "Proofreader (Alt+Shift+P)";
  }

  document.addEventListener("focusin", function (e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    if (host && path.indexOf(host) >= 0) return;
    var el = editableRoot(path[0]);
    if (!el) return;
    clearTimeout(hideTimer);
    currentEl = el;
    ensureUi();
    if (!settings) loadSettings().then(updateCount); else updateCount();
    placeButton();
  }, true);

  document.addEventListener("focusout", function () {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      var a = editableRoot(deepActive());
      if (!a && (!panel || panel.style.display === "none")) hideButton();
    }, 250);
  }, true);

  window.addEventListener("scroll", function () { if (btn && btn.style.display !== "none") placeButton(); }, true);
  window.addEventListener("resize", function () { if (btn && btn.style.display !== "none") placeButton(); });
  document.addEventListener("input", function (e) {
    if (!btn || btn.style.display === "none") return;
    placeButton();
    clearTimeout(countTimer);
    countTimer = setTimeout(updateCount, 600);
  }, true);

  /* Remember the caret in the text box, and text selected elsewhere on the page (the email to reply to). */
  document.addEventListener("selectionchange", function () {
    var sel = document.getSelection();
    if (!sel || !sel.rangeCount) return;
    var node = sel.anchorNode;
    var inside = currentEl && node && (currentEl === node || currentEl.contains(node));
    if (inside && currentEl.tagName !== "TEXTAREA") {
      savedCaret = sel.getRangeAt(0).cloneRange();
    } else if (!inside) {
      var t = String(sel.toString() || "").trim();
      if (t.length > 25) lastSelection = { text: t, time: Date.now() };
    }
  });

  /* ---------- Panel ---------- */
  function shell(bodyHtml, footHtml) {
    ensureUi();
    var label = settings ? settings.providerLabel : "";
    panel.innerHTML =
      '<div class="head"><span><b>Proofreader</b><small>' + esc(label) + '</small></span><span><button class="gear" data-settings type="button">Settings</button><button class="x" type="button" title="Close">\u00d7</button></span></div>' +
      '<div class="tabs">' +
      [["check", "Check"], ["rewrite", "Rewrite"], ["reply", "Reply"], ["translate", "Translate"], ["dictate", "Dictate"], ["quick", "Quick"]].map(function (t) {
        return '<button class="tab' + (tab === t[0] ? " on" : "") + '" data-tab="' + t[0] + '" type="button">' + t[1] + "</button>";
      }).join("") + "</div>" +
      '<div class="body">' + bodyHtml + "</div>" + (footHtml ? '<div class="foot">' + footHtml + "</div>" : "");
    panel.style.display = "flex";
    panel.querySelector(".x").addEventListener("click", closePanel);
    panel.querySelectorAll(".tab").forEach(function (b) {
      b.addEventListener("click", function () { openPanel(b.getAttribute("data-tab")); });
    });
    panel.querySelectorAll("[data-settings]").forEach(function (b) {
      b.addEventListener("click", function () { send({ action: "openOptions" }); });
    });
  }

  function closePanel() { if (panel) panel.style.display = "none"; run++; }

  async function openPanel(which) {
    tab = which;
    await loadSettings();
    if (!currentEl) { shell('<div class="msg">Click in a text box first.</div>'); return; }
    if (which === "check") return showCheck();
    if (which === "rewrite") return showRewrite();
    if (which === "reply") return showReply();
    if (which === "translate") return showTranslate();
    if (which === "dictate") return showDictate();
    return showQuick();
  }

  function needsAiNote(what) {
    return '<div class="info">' + what + ' needs an AI. Choose one in the <button class="link" data-settings type="button">settings</button>. ' +
      "Free choices: Chrome on-device AI, Ollama, or OpenRouter's free tier.</div>";
  }

  /* ---------- Check ---------- */
  async function showCheck(mode) {
    var el = currentEl;
    var my = ++run;
    mode = mode || settings.mode || "light";
    var text = getText(el);
    if (!text.trim()) { shell('<div class="msg">There is no text to check yet.</div>'); return; }
    var local = AP.localCheck(text);
    var useAi = settings.provider !== "rules";
    renderCheck(el, text, { edits: local, flags: [] }, mode, useAi ? "loading" : "none");
    if (!useAi) return;
    var resp = await send({ action: "check", text: text, mode: mode });
    if (my !== run || tab !== "check") return;
    if (!resp.ok) { renderCheck(el, text, { edits: local, flags: [] }, mode, "error", resp.error); return; }
    renderCheck(el, text, resp.result, mode, resp.result.aiError ? "error" : "done", resp.result.aiError);
  }

  function renderCheck(el, text, result, mode, aiState, aiError) {
    var located = AP.locateEdits(text, result.edits);
    var h = '<label class="cb"><input type="checkbox" data-reread' + (mode === "reread" ? " checked" : "") + "> Also flag things that could land badly</label>";
    if (aiState === "loading") h += '<div class="info"><span class="spin"></span>The free check is done. The AI is checking too\u2026</div>';
    if (aiState === "error") h += '<div class="info err">The AI check did not run: ' + esc(aiError) + " The free check results are below.</div>";
    if (!located.length) {
      h += '<div class="msg">' + (aiState === "loading" ? "The free check found nothing." : "Clean, nothing to fix.") + "</div>";
    } else {
      h += '<div class="msg">' + located.length + (located.length === 1 ? " change" : " changes") + ". Untick any you do not want.</div>";
      located.forEach(function (e) {
        h += '<label class="row"><input type="checkbox" checked data-id="' + e.id + '"><span>' +
          '<span class="was">' + esc(e.was) + '</span> \u2192 <span class="now">' + esc(e.now) + "</span>" +
          (e.source === "rules" ? '<span class="tag free">free check</span>' : '<span class="tag ai">AI</span>') +
          (e.guess ? '<span class="tag guess">guess: check</span>' : "") +
          '<span class="meta">' + esc(e.type) + "</span></span></label>";
      });
    }
    var flags = result.flags || [];
    if (flags.length) h += '<div class="flags"><b>To check</b>' + flags.map(function (f) { return "<div>\u26a0 " + esc(f) + "</div>"; }).join("") + "</div>";
    var foot = located.length
      ? '<button class="primary" data-apply type="button">Apply changes</button><button class="secondary" data-copy type="button">Copy text</button>'
      : "";
    shell(h, foot);
    panel.querySelector("[data-reread]").addEventListener("change", function (ev) { showCheck(ev.target.checked ? "reread" : "light"); });

    function accepted() {
      var set = new Set();
      panel.querySelectorAll("input[data-id]").forEach(function (c) { if (c.checked) set.add(Number(c.getAttribute("data-id"))); });
      return set;
    }
    var apply = panel.querySelector("[data-apply]");
    if (apply) apply.addEventListener("click", function () {
      var set = accepted();
      if (!set.size) { closePanel(); return; }
      if (getText(el) !== text) { shell('<div class="msg">You changed the text after the check. Click Check again.</div>'); return; }
      var n = el.tagName === "TEXTAREA" ? AP.applyToTextarea(el, result.edits, set) : AP.applyToEditable(el, result.edits, set);
      shell('<div class="msg ok">Done. ' + n + (n === 1 ? " change" : " changes") + " applied. Press Ctrl+Z to undo.</div>");
      updateCount();
    });
    var copy = panel.querySelector("[data-copy]");
    if (copy) copy.addEventListener("click", function () {
      var out = AP.applyToString(text, located, accepted());
      navigator.clipboard.writeText(out).then(function () { copy.textContent = "Copied"; }, function () { copy.textContent = "Copy failed"; });
    });
  }

  /* ---------- Rewrite ---------- */
  function chipsHtml(active) {
    return '<div class="chips">' + STYLES.map(function (s) {
      return '<button class="chip' + (active === s[0] ? " on" : "") + '" data-style="' + s[0] + '" type="button">' + s[1] + "</button>";
    }).join("") + "</div>";
  }

  function privacyLine(hidden) {
    if (settings.local) return '<div class="info">Your text stayed on this computer.</div>';
    if (hidden) return '<div class="info">' + hidden + " private details (names, amounts, dates, addresses) were hidden from the AI and put back here.</div>";
    return "";
  }

  function showRewrite() {
    if (settings.provider === "rules") { shell(needsAiNote("Rewrite")); return; }
    shell('<div class="msg">Choose a style. It rewrites the whole message in your voice.</div>' + chipsHtml(""));
    panel.querySelectorAll(".chip").forEach(function (b) {
      b.addEventListener("click", function () { runRewrite(b.getAttribute("data-style")); });
    });
  }

  async function runRewrite(style) {
    var el = currentEl;
    var my = ++run;
    var text = getText(el);
    if (!text.trim()) { shell('<div class="msg">There is no text to reword yet.</div>'); return; }
    shell(chipsHtml(style) + '<div class="msg"><span class="spin"></span>Rewording your text\u2026</div>');
    var resp = await send({ action: "rewrite", text: text, style: style });
    if (my !== run || tab !== "rewrite") return;
    if (!resp.ok) {
      shell(chipsHtml(style) + '<div class="msg err">' + esc(resp.error) + '</div><button class="link" data-settings type="button">Open settings</button>');
      bindChips(runRewrite);
      return;
    }
    showResult(el, text, resp.result, chipsHtml(style), "Replace my text", runRewrite);
  }

  function bindChips(fn) {
    panel.querySelectorAll(".chip").forEach(function (b) {
      b.addEventListener("click", function () { fn(b.getAttribute("data-style")); });
    });
  }

  function showResult(el, original, r, top, actionLabel, again, both) {
    shell(top + '<div class="lbl">You can edit it here before you use it.</div><textarea class="big" dir="auto" data-out></textarea>' +
      (r.notes && r.notes.length ? '<div class="notes">' + r.notes.map(function (n) { return "<div>\u2022 " + esc(n) + "</div>"; }).join("") + "</div>" : "") +
      privacyLine(r.hidden),
      '<button class="primary" data-use type="button">' + actionLabel + "</button>" + (both ? '<button class="secondary" data-both type="button">Use both languages</button>' : "") + '<button class="secondary" data-copy type="button">Copy</button>');
    var ta = panel.querySelector("[data-out]");
    ta.value = r.text;
    bindChips(again);
    function put(text) {
      if (getText(el) !== original) { shell('<div class="msg">You changed the text in the meantime. Try again.</div>'); return; }
      var ok = el.tagName === "TEXTAREA" ? AP.replaceAllInTextarea(el, text) : AP.replaceAllInEditable(el, text);
      shell('<div class="msg ' + (ok ? "ok" : "err") + '">' + (ok ? "Done. Press Ctrl+Z to undo." : "Could not put the text in. Use Copy and paste it.") + "</div>");
      updateCount();
    }
    panel.querySelector("[data-use]").addEventListener("click", function () { put(ta.value); });
    var bb = panel.querySelector("[data-both]");
    if (bb) bb.addEventListener("click", function () { put(original.trim() + "\n\n" + ta.value.trim()); });
    var copy = panel.querySelector("[data-copy]");
    copy.addEventListener("click", function () {
      navigator.clipboard.writeText(ta.value).then(function () { copy.textContent = "Copied"; }, function () { copy.textContent = "Copy failed"; });
    });
  }

  /* ---------- Reply ---------- */
  function lastOf(list, ok) {
    for (var i = list.length - 1; i >= 0; i--) if (!ok || ok(list[i])) return list[i];
    return null;
  }

  function findEmail() {
    if (lastSelection && Date.now() - lastSelection.time < 10 * 60 * 1000) {
      return { text: lastSelection.text, from: "", how: "the text that you selected" };
    }
    var gm = lastOf(document.querySelectorAll("div.a3s"), function (x) { return x.offsetParent !== null && x.innerText.trim(); });
    if (gm) {
      var who = lastOf(document.querySelectorAll("span.gD"));
      return { text: gm.innerText, from: who ? (who.getAttribute("name") || who.textContent) : "", how: "the last email in this Gmail thread" };
    }
    var ow = lastOf(document.querySelectorAll("div[aria-label='Message body'], div[role='document']"), function (x) {
      return !x.isContentEditable && x.innerText.trim() && !(currentEl && currentEl.contains(x));
    });
    if (ow) return { text: ow.innerText, from: "", how: "the open email" };
    if (currentEl && currentEl.tagName !== "TEXTAREA") {
      var q = currentEl.querySelector(".gmail_quote, blockquote, #divRplyFwdMsg");
      if (q && q.innerText.trim()) return { text: q.innerText, from: "", how: "the quoted email in your reply" };
    }
    return null;
  }

  function showReply() {
    if (settings.provider === "rules") { shell(needsAiNote("Reply")); return; }
    var found = findEmail();
    var h = "";
    if (found) {
      var t = found.text.trim();
      h += '<div class="lbl">Replying to ' + esc(found.how) + (found.from ? " from " + esc(found.from) : "") + ":</div>" +
        '<div class="preview">' + esc(t.length > 600 ? t.slice(0, 600) + "\u2026" : t) + "</div>" +
        '<div class="msg" style="font-size:12px;padding:4px 0">Not the right email? Select its text on the page, then click Reply again.</div>';
    } else {
      h += '<div class="info">I cannot find the email. Select the text of the email on the page, then click Reply again.</div>';
    }
    h += '<div class="lbl">What do you want to say? (optional)</div><textarea class="small" data-notes placeholder="For example: yes, valuation booked for Tuesday, need bank statements"></textarea>' +
      '<div class="lbl">Reply language</div><select data-lang><option value="auto">Their language</option><option value="en">English</option><option value="he">Hebrew</option></select>' +
      '<div class="lbl">Style</div>' + chipsHtml("clearer");
    shell(h, found ? '<button class="primary" data-draft type="button">Draft reply</button>' : "");
    var style = "clearer";
    panel.querySelectorAll(".chip").forEach(function (b) {
      b.addEventListener("click", function () {
        style = b.getAttribute("data-style");
        panel.querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("on", c === b); });
      });
    });
    var d = panel.querySelector("[data-draft]");
    if (d) d.addEventListener("click", function () {
      runReply(found, panel.querySelector("[data-notes]").value, style, panel.querySelector("[data-lang]").value);
    });
  }

  async function runReply(found, notes, style, lang) {
    var el = currentEl;
    var my = ++run;
    var draft = getText(el);
    shell('<div class="msg"><span class="spin"></span>Drafting your reply\u2026</div>');
    var resp = await send({
      action: "reply",
      data: { email: found.text.slice(0, 12000), from: found.from, notes: notes, draft: draft, style: style, subject: "", lang: lang }
    });
    if (my !== run || tab !== "reply") return;
    if (!resp.ok) {
      shell('<div class="msg err">' + esc(resp.error) + '</div><button class="link" data-settings type="button">Open settings</button>');
      return;
    }
    showResult(el, draft, resp.result, chipsHtml(style), "Put in my email", function (st) { runReply(found, notes, st, lang); });
  }

  /* ---------- Translate ---------- */
  function langName(l) { return l === "he" ? "Hebrew" : "English"; }
  function otherLang(t) { return AP.isHebrew(t) ? "en" : "he"; }

  function showTranslate() {
    var el = currentEl;
    var mine = getText(el);
    var found = findEmail();
    var h = settings.provider === "rules" && settings.translateWith !== "chrome"
      ? '<div class="info">Translation needs an AI, or Chrome\'s free private translation. Choose one in the <button class="link" data-settings type="button">settings</button>.</div>' : "";
    if (!h) {
      h = '<div class="lbl">What I wrote</div>' + (mine.trim()
        ? '<button class="primary wide" data-mine type="button">Translate my text to ' + langName(otherLang(mine)) + "</button>"
        : '<div class="msg">Write your text in the email first.</div>');
      h += '<div class="lbl" style="margin-top:16px">The email I received</div>' + (found
        ? '<div class="preview" dir="auto">' + esc(found.text.trim().slice(0, 300)) + '</div><button class="secondary wide" data-theirs type="button">Read it in ' + langName(otherLang(found.text)) + "</button>"
        : '<div class="msg">Select the text of the email on the page. Then open Translate again.</div>');
    }
    shell(h);
    var a = panel.querySelector("[data-mine]");
    if (a) a.addEventListener("click", function () { translateMine(el, mine, otherLang(mine)); });
    var b = panel.querySelector("[data-theirs]");
    if (b) b.addEventListener("click", function () { translateTheirs(found, otherLang(found.text)); });
  }

  function waitText(t) { shell('<div class="msg"><span class="spin"></span>' + t + "</div>"); }

  function showError(e) {
    shell('<div class="msg err">' + esc(e) + '</div><button class="link" data-settings type="button">Open settings</button>');
  }

  async function translateMine(el, text, to) {
    var my = ++run;
    if (getText(el) !== text) { showTranslate(); return; }
    waitText("Translating to " + langName(to) + "\u2026");
    var resp = await send({ action: "translate", text: text, to: to });
    if (my !== run || tab !== "translate") return;
    if (!resp.ok) { showError(resp.error); return; }
    var r = resp.result;
    showResult(el, text, r, r.local ? '<div class="info">Translated on this computer.</div>' : "", "Replace my text", function () {}, true);
  }

  async function translateTheirs(found, to) {
    var my = ++run;
    var full = found.text.trim();
    var text = full.slice(0, 15000);
    waitText("Translating to " + langName(to) + "\u2026");
    var resp = await send({ action: "translate", text: text, to: to, names: found.from ? [found.from] : [] });
    if (my !== run || tab !== "translate") return;
    if (!resp.ok) { showError(resp.error); return; }
    var r = resp.result;
    shell('<div class="lbl">Their email in ' + langName(to) + '</div><div class="read" dir="auto">' + esc(r.text) + "</div>" +
      (full.length > text.length ? '<div class="flags">The email is long. This is only the first part.</div>' : "") +
      (r.notes.length ? '<div class="notes">' + r.notes.map(function (n) { return "<div>\u2022 " + esc(n) + "</div>"; }).join("") + "</div>" : "") +
      (r.local ? '<div class="info">Translated on this computer.</div>' : privacyLine(r.hidden)),
      '<button class="primary" data-reply type="button">Reply</button><button class="secondary" data-copy type="button">Copy</button>');
    panel.querySelector("[data-reply]").addEventListener("click", function () { openPanel("reply"); });
    var c = panel.querySelector("[data-copy]");
    c.addEventListener("click", function () { navigator.clipboard.writeText(r.text).then(function () { c.textContent = "Copied"; }, function () { c.textContent = "Copy failed"; }); });
  }

  /* ---------- Dictate ---------- */
  function showDictate() {
    if (!settings.dictation) {
      shell('<div class="info">Dictation is off. Choose a speech service in the <button class="link" data-settings type="button">settings</button>. There is a private choice and there are cloud choices.</div>');
      return;
    }
    shell('<div class="msg">Speak, and Proofreader writes clean text in your style. A small window opens, because websites do not let Proofreader use the microphone.</div>' +
      '<div class="msg">Click in your email first, where the text must go.</div>' +
      '<button class="primary wide" data-open type="button">Open the dictation window</button>');
    panel.querySelector("[data-open]").addEventListener("click", async function () {
      var r = await send({ action: "openDictation" });
      if (!r.ok) showError(r.error);
    });
  }

  /* ---------- Quick replies (no AI) ---------- */
  function showQuick() {
    var list = settings.quickReplies || [];
    var h = '<div class="msg">Click one to add it where your cursor is. No AI is used.</div>';
    if (!list.length) h += '<div class="info">You have no quick replies yet.</div>';
    list.forEach(function (q, i) { h += '<button class="qr" data-q="' + i + '" type="button">' + esc(q) + "</button>"; });
    h += '<button class="link" data-settings type="button">Add or change quick replies</button>';
    shell(h);
    panel.querySelectorAll(".qr").forEach(function (b) {
      b.addEventListener("click", function () { insertAtCaret(list[Number(b.getAttribute("data-q"))]); });
    });
  }

  function insertAtCaret(text) {
    var el = currentEl;
    if (!el) return;
    el.focus();
    if (el.tagName === "TEXTAREA") {
      try { el.ownerDocument.execCommand("insertText", false, text); } catch (e) { el.setRangeText(text, el.selectionStart, el.selectionEnd, "end"); }
    } else {
      var sel = document.getSelection();
      if (savedCaret && el.contains(savedCaret.startContainer)) {
        sel.removeAllRanges();
        sel.addRange(savedCaret);
      } else if (!sel.rangeCount || !el.contains(sel.anchorNode)) {
        var r = document.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      var ok = false;
      try {
        ok = AP.hasRtl(text) ? document.execCommand("insertHTML", false, AP.textToHtml(text)) : document.execCommand("insertText", false, text);
      } catch (e) { ok = false; }
      if (!ok) el.appendChild(document.createTextNode(text));
    }
    updateCount();
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (msg && msg.action === "insertText") {
      var there = !!(currentEl && currentEl.isConnected);
      if (there) { insertAtCaret(String(msg.text || "")); closePanel(); }
      sendResponse({ ok: there });
      return;
    }
    if (!msg || msg.action !== "open") return;
    if (msg.fromShortcut && !document.hasFocus()) return;
    var el = editableRoot(deepActive()) || currentEl;
    ensureUi();
    if (!el) { shell('<div class="msg">Click in a text box first. Then open Proofreader again.</div>'); return; }
    currentEl = el;
    placeButton();
    openPanel("check");
  });
})();
