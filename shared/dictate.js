/* Proofreader dictation screen. Used in the Chrome dictation window and in Outlook.
   The recording stays in memory. It is dropped as soon as the text comes back. MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});
  var MAX_SECONDS = 300;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function micError(e) {
    var n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "The microphone is blocked here.";
    if (n === "NotFoundError") return "I cannot find a microphone.";
    if (n === "NotReadableError") return "Another program is using the microphone.";
    return "The microphone did not start: " + ((e && e.message) || e);
  }

  /* o: { settings, save(changes), clean(spoken) -> {text, notes, hidden}, use(text) -> Promise, useLabel, micHelp (HTML shown when the microphone is blocked), onMicBlocked() } */
  AP.mountDictation = function (box, o) {
    var S = o.settings;
    var c = AP.speechConfig(S);
    var live = null;
    var stopped = false;

    function $(q) { return box.querySelector(q); }
    function status(html, cls) { var el = $("[data-status]"); if (el) { el.className = "msg " + (cls || ""); el.innerHTML = html; } }

    function start() {
      if (c.kind === "off") {
        box.innerHTML = '<div class="info">Dictation is off. Choose a speech service in the settings first.</div>';
        return;
      }
      /* The first time with each cloud service, the person must agree before the microphone opens. */
      if (!c.local && S.speechConsent !== c.id + "|" + c.baseUrl) return consent();
      ready();
    }

    function consent() {
      box.innerHTML = '<div class="flags"><b>Before you start</b><div>Your voice recording goes to <b>' + esc(c.label) + "</b>" + (c.id === "own" ? " (" + esc(c.baseUrl) + ")" : "") + ".</div>" +
        "<div>I cannot hide names, amounts or other private details in a recording.</div>" +
        "<div>Do not say private client details unless your firm allows this service.</div>" +
        "<div>Proofreader does not save the recording. The service has its own rules.</div></div>" +
        '<div class="rowbtns"><button class="primary" data-agree type="button">I understand, continue</button></div>';
      $("[data-agree]").addEventListener("click", function () {
        S.speechConsent = c.id + "|" + c.baseUrl;
        Promise.resolve(o.save({ speechConsent: S.speechConsent })).then(ready, ready);
      });
    }

    function ready() {
      box.innerHTML = '<div class="info">' + (c.local ? "Private: the sound stays on this computer." : "\u26a0 The recording goes to " + esc(c.label) + ". Private details cannot be hidden in sound.") + "</div>" +
        '<label class="lbl" for="dcLang">I will speak</label><select id="dcLang" data-lang><option value="auto">English and Hebrew</option><option value="en">English</option><option value="he">Hebrew</option></select>' +
        '<button class="primary wide" data-rec type="button">\ud83c\udfa4 Start speaking</button><div class="msg" data-status role="status" aria-live="polite"></div><div data-out-box></div>';
      if (c.kind === "chrome") {
        /* Chrome's private recogniser understands one language at a time. */
        $("[data-lang]").querySelector('[value="auto"]').remove();
      }
      $("[data-lang]").value = S.speechLang || "auto";
      if (!$("[data-lang]").value) $("[data-lang]").value = "en";
      $("[data-lang]").addEventListener("change", function () { S.speechLang = this.value; o.save({ speechLang: this.value }); });
      $("[data-rec]").addEventListener("click", function () { if (live) live.stop(); else record(); });
    }

    function button(text, on) { var b = $("[data-rec]"); if (b) { b.textContent = text; b.disabled = !on; } }

    async function record() {
      $("[data-out-box]").innerHTML = "";
      var lang = $("[data-lang]").value;
      stopped = false;
      button("Starting\u2026", false);
      try {
        var spoken = c.kind === "chrome" ? await listenInChrome(lang) : await recordAndSend(lang);
        if (stopped === "closed") return;
        status('<span class="spin"></span>Cleaning up your words\u2026');
        var r;
        try { r = await o.clean(spoken); } catch (e) {
          /* The words are not lost when the writing AI does not answer. */
          r = { text: spoken, notes: ["The clean-up did not run: " + (e.message || e) + " These are your exact words."], hidden: 0 };
        }
        show(r, spoken);
      } catch (e) {
        live = null;
        status(esc(e.message || e), "err");
        if (e.mic && o.onMicBlocked) o.onMicBlocked($("[data-out-box]"));
      } finally { button("\ud83c\udfa4 Speak again", true); }
    }

    function openMic() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        var e0 = new Error("The microphone is blocked here."); e0.mic = true; return Promise.reject(e0);
      }
      return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(function (e) {
        var x = new Error(micError(e)); x.mic = true; throw x;
      });
    }

    function clock() {
      var t0 = Date.now();
      function tick() {
        var s = Math.floor((Date.now() - t0) / 1000);
        status('<span class="recdot"></span>Listening\u2026 ' + Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2) + (s > MAX_SECONDS - 30 ? " (stops at 5:00)" : ""));
        if (s >= MAX_SECONDS && live) live.stop();
      }
      tick();
      return setInterval(tick, 500);
    }

    async function recordAndSend(lang) {
      var stream = await openMic();
      var chunks = [];
      var rec = new MediaRecorder(stream);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      var ended = new Promise(function (resolve) { rec.onstop = resolve; });
      rec.start();
      live = { stop: function () { if (rec.state !== "inactive") rec.stop(); }, drop: function () { chunks = []; stream.getTracks().forEach(function (t) { t.stop(); }); } };
      button("\u25a0 Stop", true);
      var timer = clock();
      await ended;
      clearInterval(timer);
      stream.getTracks().forEach(function (t) { t.stop(); });
      live = null;
      button("Please wait\u2026", false);
      if (stopped === "closed") return "";
      status('<span class="spin"></span>Writing down your words\u2026');
      var blob = new Blob(chunks, { type: rec.mimeType });
      chunks = [];
      var wav = await AP.toWav(blob);
      blob = null;
      return AP.transcribe(S, wav, lang);
    }

    /* Chrome's own recogniser, only when it runs on this computer. An older Chrome would send the sound to Google, so it is refused. */
    async function listenInChrome(lang) {
      var R = root.SpeechRecognition || root.webkitSpeechRecognition;
      if (!R || !("processLocally" in R.prototype) || typeof R.available !== "function") throw new Error("This browser cannot do private dictation. Update Chrome, or choose another speech service.");
      var codes = lang === "he" ? ["he-IL"] : ["en-GB", "en-US"];
      var code = null;
      for (var i = 0; i < codes.length && !code; i++) {
        var a = await R.available({ langs: [codes[i]], processLocally: true });
        if (a === "available") code = codes[i];
        else if (a === "downloadable" || a === "downloading") {
          status('<span class="spin"></span>Downloading the language for private dictation. This happens one time\u2026');
          if (await R.install({ langs: [codes[i]], processLocally: true })) code = codes[i];
        }
      }
      if (!code) throw new Error((lang === "he" ? "Hebrew" : "English") + " is not available for private dictation on this computer. Choose another speech service in the settings.");
      return new Promise(function (resolve, reject) {
        var r = new R();
        var said = [];
        r.lang = code; r.continuous = true; r.interimResults = false; r.processLocally = true;
        var timer = null;
        r.onstart = function () { button("\u25a0 Stop", true); timer = clock(); };
        r.onresult = function (e) { for (var i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) said.push(e.results[i][0].transcript.trim()); };
        r.onerror = function (e) {
          clearInterval(timer);
          var x = new Error(e.error === "not-allowed" ? "The microphone is blocked here." : e.error === "no-speech" ? "I heard nothing. Try again." : "Dictation stopped: " + e.error);
          x.mic = e.error === "not-allowed"; reject(x);
        };
        r.onend = function () { clearInterval(timer); live = null; if (said.length) resolve(said.join(" ")); else reject(new Error("I heard nothing. Try again.")); };
        live = { stop: function () { r.stop(); }, drop: function () { r.abort(); } };
        r.start();
      });
    }

    function show(r, spoken) {
      status("");
      $("[data-out-box]").innerHTML = '<div class="lbl">Check it. You can change it here.</div><textarea class="big out" dir="auto" data-text></textarea>' +
        (r.notes && r.notes.length ? '<div class="notes">' + r.notes.map(function (n) { return "<div>\u2022 " + esc(n) + "</div>"; }).join("") + "</div>" : "") +
        (r.text.trim() !== spoken.trim() ? '<button class="link" data-exact type="button">Show my exact words</button>' : "") +
        '<div class="rowbtns">' + (o.use ? '<button class="primary" data-use type="button">' + esc(o.useLabel || "Put in my email") + "</button>" : "") +
        '<button class="secondary" data-copy type="button">Copy</button></div>';
      var ta = $("[data-text]");
      ta.value = r.text;
      var ex = $("[data-exact]");
      var exact = false;
      if (ex) ex.addEventListener("click", function () { exact = !exact; ta.value = exact ? spoken : r.text; ex.textContent = exact ? "Show the clean text" : "Show my exact words"; });
      var use = $("[data-use]");
      if (use) use.addEventListener("click", async function () {
        use.disabled = true;
        try { await o.use(ta.value); status("Done. The text is in your email.", "ok"); $("[data-out-box]").innerHTML = ""; }
        catch (e) { status(esc(e.message || e), "err"); use.disabled = false; }
      });
      $("[data-copy]").addEventListener("click", function () {
        var b = this;
        function done(ok) { b.textContent = ok ? "Copied" : "Select the text and press Ctrl+C"; }
        try { navigator.clipboard.writeText(ta.value).then(function () { done(true); }, function () { ta.select(); done(document.execCommand("copy")); }); }
        catch (e) { ta.select(); done(document.execCommand("copy")); }
      });
    }

    start();
    /* Stops the microphone and drops the sound, for example when the screen closes. */
    return { close: function () { stopped = "closed"; if (live) { var l = live; live = null; l.drop(); l.stop(); } } };
  };
})(typeof self !== "undefined" ? self : this);
