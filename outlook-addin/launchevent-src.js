/* Proofreader: checks the email when you click Send (Outlook Smart Alerts).
   It never stops an email because of an error in Proofreader itself. MIT licence. */
(function () {
  var AP = (typeof globalThis !== "undefined" ? globalThis : self).Proofreader;

  function readSettings() {
    try {
      var rs = Office.context.roamingSettings;
      var raw = rs.get("settings");
      if (raw) return AP.prepare(JSON.parse(raw));
      var keys = {};
      if (rs.get("apiKey")) keys.anthropic = rs.get("apiKey");
      if (rs.get("geminiKey")) keys.gemini = rs.get("geminiKey");
      return AP.prepare({
        provider: rs.get("provider") === "gemini" ? "gemini" : (keys.anthropic ? "anthropic" : (keys.gemini ? "gemini" : "rules")),
        keys: keys,
        checkOnSend: rs.get("checkOnSend") !== false
      });
    } catch (e) { return AP.prepare({}); }
  }

  function call(fn) {
    return new Promise(function (resolve, reject) {
      fn(function (r) {
        if (r.status === Office.AsyncResultStatus.Succeeded) resolve(r.value);
        else reject(new Error("failed"));
      });
    });
  }

  function session(item, method, key, value) {
    return new Promise(function (resolve) {
      try {
        if (!item.sessionData) return resolve(null);
        var cb = function (r) { resolve(r.status === Office.AsyncResultStatus.Succeeded ? r.value : null); };
        if (method === "get") item.sessionData.getAsync(key, cb);
        else item.sessionData.setAsync(key, value, cb);
      } catch (e) { resolve(null); }
    });
  }

  function shorten(s, n) {
    s = String(s || "").replace(/\s+/g, " ");
    return s.length > n ? s.slice(0, n - 1) + "\u2026" : s;
  }

  function onMessageSendHandler(event) {
    var item = Office.context.mailbox.item;
    var S = readSettings();
    function allow() { event.completed({ allowEvent: true }); }
    if (S.checkOnSend === false) { allow(); return; }

    var text, useAi;
    call(function (cb) { item.body.getAsync(Office.CoercionType.Text, cb); }).then(function (raw) {
      text = AP.plainForCheck(raw || "");
      if (!text) return null;
      return session(item, "get", "prOk").then(function (ok) {
        if (ok && ok === text) return null;
        useAi = S.provider !== "rules" && AP.provider(S.provider).kind !== "chrome";
        return AP.proofread(S, text, "light", { rulesOnly: !useAi });
      });
    }).then(function (res) {
      if (!res) { allow(); return; }
      var located = AP.locateEdits(text, res.edits);
      if (!located.length) {
        if (res.ai && !res.aiError) session(item, "set", "prOk", text).then(allow);
        else allow();
        return;
      }
      var lines = located.slice(0, 5).map(function (e) { return "\u2022 " + shorten(e.was, 30) + " \u2192 " + shorten(e.now, 30); });
      if (located.length > 5) lines.push("\u2022 and " + (located.length - 5) + " more");
      var msg = "Proofreader found " + located.length + (located.length === 1 ? " possible mistake" : " possible mistakes") + ":\n" +
        lines.join("\n") + "\n\nClick Fix to see and apply the changes, or Send Anyway.";
      if (msg.length > 490) msg = msg.slice(0, 489) + "\u2026";
      var payload = JSON.stringify({ edits: res.edits, flags: res.flags || [], ai: !!res.ai });
      session(item, "set", "prResult", payload).then(function () {
        var opts = { allowEvent: false, errorMessage: msg };
        try {
          if (Office.context.requirements.isSetSupported("Mailbox", "1.14")) {
            opts.cancelLabel = "Fix";
            opts.commandId = "msgComposeOpenPaneButton";
          }
        } catch (e) {}
        event.completed(opts);
      });
    }).catch(function () { allow(); });
  }

  if (typeof Office !== "undefined" && Office.actions && Office.actions.associate) {
    Office.actions.associate("onMessageSendHandler", onMessageSendHandler);
  }
})();
