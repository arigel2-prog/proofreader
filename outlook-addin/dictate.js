/* Proofreader: the separate dictation window in Outlook. MIT licence. */
(function () {
  var AP = window.Proofreader;
  var box = document.getElementById("box");
  var screen = null;
  var answer = null;

  function tell(m) { Office.context.ui.messageParent(JSON.stringify(m)); }

  Office.onReady(function () {
    Office.context.ui.addHandlerAsync(Office.EventType.DialogParentMessageReceived, function (arg) {
      var m;
      try { m = JSON.parse(arg.message); } catch (e) { return; }
      if (m.type === "error" && answer) { answer(new Error(m.message)); answer = null; }
      if (m.type !== "settings" || screen) return;
      var S = AP.prepare(m.settings);
      screen = AP.mountDictation(box, {
        settings: S,
        save: function (changes) { tell({ type: "save", changes: changes }); return Promise.resolve(); },
        clean: function (spoken) { return AP.cleanDictation(S, spoken); },
        /* Outlook closes this window when the text is in the email. */
        use: function (text) {
          return new Promise(function (resolve, reject) {
            answer = reject;
            setTimeout(function () { answer = null; resolve(); }, 4000);
            tell({ type: "text", text: text });
          });
        },
        onMicBlocked: function (b) {
          b.innerHTML = '<div class="info">Your Outlook blocks the microphone here too. Use the dictation in the Chrome extension, then click Copy.</div>';
        }
      });
    }, function () { tell({ type: "ready" }); });
  });
  window.addEventListener("pagehide", function () { if (screen) screen.close(); });
})();
