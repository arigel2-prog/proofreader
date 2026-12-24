/* Proofreader: background worker. It keeps the settings and talks to the chosen AI. MIT licence. */
importScripts("shared/core.js", "shared/rules.js", "shared/redact.js", "shared/prompts.js", "shared/providers.js", "shared/tasks.js");

var AP = self.Proofreader;

function getSettings() {
  return chrome.storage.local.get({ settings: {} }).then(function (d) { return AP.prepare(d.settings || {}); });
}

/* ---------- Chrome on-device AI (Gemini Nano) through an offscreen page ---------- */
var offscreenReady = null;
function ensureOffscreen() {
  if (offscreenReady) return offscreenReady;
  offscreenReady = (async function () {
    try {
      var has = chrome.offscreen.hasDocument ? await chrome.offscreen.hasDocument() : false;
      if (!has) {
        await chrome.offscreen.createDocument({
          url: "offscreen.html",
          reasons: ["DOM_PARSER"],
          justification: "Runs Chrome's on-device AI for proofreading."
        });
      }
    } catch (e) {
      if (!/single offscreen/i.test(String(e && e.message))) { offscreenReady = null; throw e; }
    }
  })();
  return offscreenReady;
}

AP.chromeAI = async function (task) {
  await ensureOffscreen();
  var resp = await chrome.runtime.sendMessage({ target: "offscreen", action: "prompt", task: task });
  if (!resp || !resp.ok) throw new Error((resp && resp.error) || "Chrome on-device AI did not answer.");
  return resp.text;
};

/* Moves settings from version 1 to the new format, keeping the keys. */
async function migrate() {
  var all = await chrome.storage.local.get(null);
  if (all.settings || !(all.apiKey || all.geminiKey)) return;
  var keys = {};
  if (all.apiKey) keys.anthropic = all.apiKey;
  if (all.geminiKey) keys.gemini = all.geminiKey;
  var provider = all.provider === "gemini" ? "gemini" : (all.apiKey ? "anthropic" : "gemini");
  var models = {};
  if (all.modelAnthropic) models.anthropic = all.modelAnthropic;
  if (all.modelGemini) models.gemini = all.modelGemini;
  await chrome.storage.local.set({ settings: { provider: provider, keys: keys, models: models, mode: all.mode || "light", keep: all.extraWords || "" } });
}

chrome.runtime.onInstalled.addListener(function (details) {
  migrate().catch(function () {});
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({ id: "pr-open", title: "Proofreader", contexts: ["editable"] });
  });
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

/* On the email sites in the manifest, the button is always there.
   On any other site, Proofreader is added only when you click its icon, use the shortcut
   or use the right-click menu. Chrome gives access to that one tab only (activeTab). */
var FILES = ["shared/core.js", "shared/rules.js", "content.js"];

async function openOn(tab, frameId, fromShortcut) {
  if (!tab || !tab.id) return;
  var msg = { action: "open", fromShortcut: !!fromShortcut };
  var target = frameId ? { tabId: tab.id, frameIds: [frameId] } : { tabId: tab.id };
  try {
    /* content.js stops at once if it already runs in the page. */
    await chrome.scripting.executeScript({ target: target, files: FILES });
  } catch (e) {
    /* Chrome's own pages and the Web Store do not allow extensions. */
    if (!fromShortcut && !frameId) chrome.runtime.openOptionsPage();
    return;
  }
  chrome.tabs.sendMessage(tab.id, msg, { frameId: frameId || 0 }).catch(function () {});
}

chrome.action.onClicked.addListener(function (tab) { openOn(tab, 0, false); });

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId !== "pr-open" || !tab) return;
  openOn(tab, info.frameId || 0, false);
});

chrome.commands.onCommand.addListener(function (command, tab) {
  if (command !== "proofread" || !tab) return;
  openOn(tab, 0, true);
});

function reply(sendResponse, promise) {
  promise.then(function (result) { sendResponse({ ok: true, result: result }); })
    .catch(function (err) { sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }); });
  return true;
}

/* Chrome's private translation, on this computer. */
AP.chromeTranslate = async function (text, from, to) {
  await ensureOffscreen();
  var resp = await chrome.runtime.sendMessage({ target: "offscreen", action: "translate", text: text, from: from, to: to });
  if (!resp || !resp.ok) throw new Error((resp && resp.error) || "Chrome's translation did not answer.");
  return resp.text;
};

/* Puts the dictated text where the cursor was. */
async function insertDictation(msg) {
  try {
    var t = await chrome.tabs.update(msg.tab, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
    var r = await chrome.tabs.sendMessage(msg.tab, { action: "insertText", text: msg.text }, { frameId: msg.frame || 0 });
    if (r && r.ok) return true;
  } catch (e) {}
  throw new Error("Your email is not open any more. Click Copy, then paste the text.");
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.target === "offscreen") return;
  if (msg.action === "openDictation" && sender.tab) {
    return reply(sendResponse, chrome.windows.create({
      url: "dictate.html?tab=" + sender.tab.id + "&frame=" + (sender.frameId || 0), type: "popup", width: 440, height: 600
    }).then(function () { return true; }));
  }
  if (msg.action === "cleanDictation") {
    return reply(sendResponse, getSettings().then(function (s) { return AP.cleanDictation(s, msg.text); }));
  }
  if (msg.action === "insertDictation") return reply(sendResponse, insertDictation(msg));
  if (msg.action === "translate") {
    return reply(sendResponse, getSettings().then(function (s) { return AP.translateText(s, msg.text, msg.to, { names: msg.names }); }));
  }
  if (msg.action === "settings") {
    return reply(sendResponse, getSettings().then(function (s) {
      /* Content scripts get the settings without the keys. */
      return {
        provider: s.provider, mode: s.mode, typos: s.typos, keep: s.keep, signatureStarts: s.signatureStarts,
        quickReplies: AP.quickReplyList(s), hidePrivate: s.hidePrivate,
        providerLabel: AP.provider(s.provider).label, local: AP.isLocal(s.provider), dictation: s.speechProvider !== "off", translateWith: s.translateWith
      };
    }));
  }
  if (msg.action === "check") {
    return reply(sendResponse, getSettings().then(function (s) { return AP.proofread(s, msg.text, msg.mode); }));
  }
  if (msg.action === "rewrite") {
    return reply(sendResponse, getSettings().then(function (s) { return AP.rewriteText(s, msg.text, msg.style); }));
  }
  if (msg.action === "reply") {
    return reply(sendResponse, getSettings().then(function (s) { return AP.draftReply(s, msg.data); }));
  }
  if (msg.action === "test") {
    return reply(sendResponse, getSettings().then(function (s) { return AP.testConfig(AP.activeConfig(s)); }));
  }
  if (msg.action === "openOptions") {
    chrome.runtime.openOptionsPage();
  }
});
