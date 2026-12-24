/* Proofreader speech: turns a recording into text. The recording stays in memory and is never saved.
   MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  /* key: which saved API key it uses. local: the sound stays on the computer. */
  AP.SPEECH = [
    { id: "off", label: "Off", kind: "off", help: "Choose a service to turn on dictation." },
    { id: "chrome", label: "Chrome on this computer (free, private)", kind: "chrome", local: true, chromeOnly: true,
      help: "The sound stays on your computer. It works only for languages that Chrome can download. Hebrew may not be available." },
    { id: "gemini", label: "Google Gemini (cloud)", kind: "gemini", key: "gemini", models: ["gemini-3.5-transcribe"],
      help: "English, Hebrew and mixed speech. Uses your Gemini key. The recording goes to Google." },
    { id: "openai", label: "OpenAI (cloud)", kind: "openai", key: "openai", base: "https://api.openai.com/v1", models: ["gpt-transcribe"],
      help: "Uses your OpenAI key. The recording goes to OpenAI." },
    { id: "groq", label: "Groq Whisper (cloud, very cheap)", kind: "openai", key: "groq", base: "https://api.groq.com/openai/v1", models: ["whisper-large-v3"],
      help: "Uses your Groq key. Good for English. Weaker for Hebrew. The recording goes to Groq." },
    { id: "own", label: "My own speech server", kind: "openai", own: true, base: "http://localhost:8000/v1", models: ["whisper-large-v3"],
      help: "A Whisper server that works like OpenAI. If it runs on this computer, the sound stays here." }
  ];

  AP.speechProvider = function (id) {
    for (var i = 0; i < AP.SPEECH.length; i++) if (AP.SPEECH[i].id === id) return AP.SPEECH[i];
    return AP.SPEECH[0];
  };

  function isThisComputer(url) {
    try { return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname); } catch (e) { return false; }
  }

  AP.speechConfig = function (s) {
    var p = AP.speechProvider(s.speechProvider);
    var base = (p.own ? (s.speechBase || "").trim() || p.base : p.base) || "";
    return {
      id: p.id, kind: p.kind, label: p.label, keyName: p.key || "",
      apiKey: p.key ? (s.keys || {})[p.key] || "" : "",
      model: (((s.speechModels || {})[p.id] || "").trim()) || (p.models && p.models[0]) || "",
      baseUrl: base.replace(/\/+$/, ""),
      local: p.own ? isThisComputer(base) : !!p.local
    };
  };

  /* Makes a small WAV file (16 kHz, one channel) that every service can read. */
  AP.encodeWav = function (samples, rate) {
    var buf = new ArrayBuffer(44 + samples.length * 2);
    var v = new DataView(buf);
    function str(o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); }
    str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, samples.length * 2, true);
    for (var i = 0; i < samples.length; i++) {
      var x = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  };

  AP.toWav = async function (blob) {
    var RATE = 16000;
    var ctx = new (root.AudioContext || root.webkitAudioContext)();
    try {
      var audio = await ctx.decodeAudioData(await blob.arrayBuffer());
      var off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * RATE)), RATE);
      var src = off.createBufferSource();
      src.buffer = audio;
      src.connect(off.destination);
      src.start();
      var out = (await off.startRendering()).getChannelData(0);
      var peak = 0;
      for (var i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
      if (peak < 0.005) throw new Error("I heard nothing. Check your microphone and try again.");
      return AP.encodeWav(out, RATE);
    } finally { ctx.close(); }
  };

  function toBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1]); };
      r.onerror = function () { reject(new Error("The recording could not be read.")); };
      r.readAsDataURL(blob);
    });
  }

  /* Names and terms that help the service hear them. Words on the "hide" list are never sent. */
  function hints(s) {
    var hide = {};
    String(s.hideWords || "").split(/[\n,]/).forEach(function (w) { hide[w.trim().toLowerCase()] = true; });
    return String(s.keep || "").split(/[\n,]/).map(function (w) { return w.trim(); })
      .filter(function (w) { return w && w.length < 50 && !hide[w.toLowerCase()]; }).slice(0, 100);
  }

  /* lang: "auto" (English, Hebrew or both), "en" or "he". Returns the spoken words. */
  AP.transcribe = async function (s, wav, lang) {
    var c = AP.speechConfig(s);
    if (c.kind === "off") throw new Error("Dictation is off. Choose a speech service in the settings.");
    if (c.keyName && !c.apiKey) throw new Error("No API key yet for " + c.label + ". Open the settings and paste it.");
    var words = hints(s);
    var url, init;
    if (c.kind === "gemini") {
      var cfg = { languageCodes: lang === "en" ? ["en-GB"] : lang === "he" ? ["he-IL"] : ["en-GB", "he-IL"] };
      if (words.length) cfg.customVocabulary = words;
      url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(c.model) + ":generateContent";
      init = {
        headers: { "content-type": "application/json", "x-goog-api-key": c.apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: await toBase64(wav) } }] }],
          generationConfig: { audioTranscriptionConfig: cfg }
        })
      };
    } else {
      if (!c.baseUrl) throw new Error("Enter the address of your speech server in the settings.");
      var f = new FormData();
      f.append("file", wav, "speech.wav");
      f.append("model", c.model);
      if (/^gpt-transcribe/.test(c.model)) {
        (lang === "en" || lang === "he" ? [lang] : ["en", "he"]).forEach(function (l) { f.append("languages[]", l); });
        words.forEach(function (w) { f.append("keywords[]", w); });
      } else {
        if (lang === "en" || lang === "he") f.append("language", lang);
        if (words.length) f.append("prompt", words.slice(0, 40).join(", "));
      }
      url = c.baseUrl + "/audio/transcriptions";
      init = { headers: c.apiKey ? { authorization: "Bearer " + c.apiKey } : {}, body: f };
    }
    init.method = "POST";
    var res;
    try { res = await fetch(url, init); } catch (e) {
      throw new Error("Cannot reach " + c.label + ". Check your internet connection, or choose another speech service.");
    }
    if (!res.ok) {
      var m = "";
      try { var j = await res.json(); m = (j.error && (j.error.message || j.error)) || ""; } catch (e) {}
      throw new Error(AP.providerError(c.label, res.status, String(m)));
    }
    var d = await res.json();
    var text = c.kind === "gemini"
      ? (((d.candidates || [])[0] || {}).content || { parts: [] }).parts.map(function (p) { return p.thought ? "" : p.text || ""; }).join("")
      : d.text;
    text = String(text || "").trim();
    if (!text) throw new Error("No words came back. Speak a little louder and try again.");
    return text;
  };
})(typeof self !== "undefined" ? self : this);
