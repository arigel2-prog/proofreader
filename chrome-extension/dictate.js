/* Proofreader: the dictation window in Chrome. MIT licence. */
(function () {
  var AP = window.Proofreader;
  var q = new URLSearchParams(location.search);
  var tab = Number(q.get("tab"));
  var frame = Number(q.get("frame")) || 0;
  var screen = null;

  function send(msg) {
    return new Promise(function (resolve, reject) {
      chrome.runtime.sendMessage(msg, function (r) {
        if (chrome.runtime.lastError || !r) reject(new Error("No answer from Proofreader. Close this window and try again."));
        else if (!r.ok) reject(new Error(r.error));
        else resolve(r.result);
      });
    });
  }

  function load() {
    chrome.storage.local.get({ settings: {} }, function (d) {
      if (screen) screen.close();
      screen = AP.mountDictation(document.getElementById("box"), {
        settings: AP.prepare(d.settings || {}),
        save: async function (changes) {
          var now = (await chrome.storage.local.get({ settings: {} })).settings || {};
          mine = true;
          await chrome.storage.local.set({ settings: Object.assign({}, now, changes) });
        },
        clean: function (spoken) { return send({ action: "cleanDictation", text: spoken }); },
        use: tab ? async function (text) {
          await send({ action: "insertDictation", tab: tab, frame: frame, text: text });
          setTimeout(function () { window.close(); }, 900);
        } : null
      });
    });
  }

  /* Load again when the settings page changes something, but not after our own small saves. */
  var mine = false;
  chrome.storage.onChanged.addListener(function () { if (mine) { mine = false; return; } load(); });
  document.getElementById("settings").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });
  window.addEventListener("pagehide", function () { if (screen) screen.close(); });
  load();
})();
