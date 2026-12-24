/* Proofreader tasks: check, rewrite, draft a reply. Uses the free rules, the privacy filter and the chosen AI.
   s: the settings object (see README). MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  AP.DEFAULT_SETTINGS = {
    provider: "rules",
    keys: {},
    models: {},
    baseUrls: {},
    mode: "light",
    profile: "",
    keep: "",
    typos: "",
    signatureStarts: "",
    hidePrivate: true,
    hideWords: "",
    aiWhileWriting: false,
    checkOnSend: true,
    autoCheck: true,
    speechProvider: "off",
    speechModels: {},
    speechBase: "",
    speechLang: "auto",
    speechConsent: "",
    translateWith: "ai",
    quickReplies: [
      "Received, thanks.",
      "Thanks, I will come back to you shortly.",
      "Please see attached.",
      "Any update on this?",
      "Call me when you have a minute.",
      "Thanks, all received."
    ].join("\n---\n")
  };

  /* Fills in missing settings and passes the rule and signature options to the other parts. */
  AP.prepare = function (s) {
    var out = {};
    Object.keys(AP.DEFAULT_SETTINGS).forEach(function (k) {
      out[k] = s && s[k] !== undefined && s[k] !== null ? s[k] : AP.DEFAULT_SETTINGS[k];
    });
    ["keys", "models", "baseUrls", "speechModels"].forEach(function (k) {
      if (typeof out[k] === "string") { try { out[k] = JSON.parse(out[k]); } catch (e) { out[k] = {}; } }
      out[k] = out[k] || {};
    });
    AP.setRuleOptions({ typos: out.typos, keep: out.keep });
    AP.setSignatureStarts(String(out.signatureStarts || "").split("\n"));
    return out;
  };

  AP.quickReplyList = function (s) {
    return String(s.quickReplies || "").split(/\n\s*-{3,}\s*\n/).map(function (t) { return t.trim(); }).filter(Boolean);
  };

  /* Check: free rules at once, then the AI if one is chosen. Returns { edits, flags, aiError }. */
  AP.proofread = async function (s, text, mode, opts) {
    opts = opts || {};
    var local = AP.localCheck(text);
    var cfg = AP.activeConfig(s);
    if (cfg.kind === "none" || opts.rulesOnly) return { edits: local, flags: [], ai: false };
    if (text.length > 20000) return { edits: local, flags: [], ai: false, aiError: "The text is too long for the AI. Only the free rules ran." };
    try {
      var r = await AP.callJSON(cfg, {
        system: AP.proofreadSystem(s.profile, s.keep),
        user: AP.proofreadUser(text, mode || s.mode),
        schema: AP.PROOFREAD_SCHEMA
      });
      var aiEdits = (r && Array.isArray(r.edits) ? r.edits : []).map(function (e) { e.source = "ai"; return e; });
      return { edits: local.concat(aiEdits), flags: r && Array.isArray(r.flags) ? r.flags.slice(0, 5) : [], ai: true };
    } catch (e) {
      return { edits: local, flags: [], ai: false, aiError: e.message || String(e) };
    }
  };

  function hideWordsList(s) {
    return String(s.hideWords || "").split(/[\n,]/).map(function (w) { return w.trim(); }).filter(Boolean);
  }

  /* Runs a writing task, with private details hidden from a cloud AI. */
  async function writeTask(s, systemText, userBuilder, texts, names, to) {
    var cfg = AP.activeConfig(s);
    var hide = s.hidePrivate !== false && !AP.isLocal(cfg.provider);
    var map = {};
    var used = texts;
    if (hide) {
      var red = AP.redact(texts, names.concat(hideWordsList(s)));
      used = red.texts;
      map = red.map;
    }
    var r = await AP.callJSON(cfg, {
      system: systemText,
      user: userBuilder(used),
      schema: AP.TEXT_SCHEMA,
      temperature: 0.3
    });
    var out = String((r && (r.text || r.rewrite || r.reply)) || "").replace(/\r\n?/g, "\n").trim();
    if (!out) throw new Error("No text came back. Try again.");
    var notes = r && Array.isArray(r.notes) ? r.notes.slice(0, 3) : [];
    if (hide) {
      var unknown = AP.unknownLabels(out, map);
      out = AP.restore(out, map, to);
      notes = notes.map(function (n) { return AP.restore(n, map); });
      if (unknown.length) notes.push("check: the AI used " + unknown.join(", ") + ", which is not a real detail. Fill it in yourself.");
    }
    return { text: out, notes: notes, hidden: Object.keys(map).length };
  }

  AP.rewriteText = function (s, text, style) {
    if (!text || !text.trim()) return Promise.reject(new Error("There is no text to reword yet."));
    return writeTask(s, AP.rewriteSystem(s.profile, s.keep), function (t) { return AP.rewriteUser(t[0], style); }, [text], []);
  };

  /* o: { email, notes, draft, from, subject, style, names } */
  AP.draftReply = function (s, o) {
    if (!o.email || !o.email.trim()) return Promise.reject(new Error("I cannot find the email to reply to. Select its text first, then click Reply."));
    var names = (o.names || []).slice();
    if (o.from) names.push(o.from);
    /* A hidden date or amount is changed to the language of the reply. */
    var to = AP.LANGS[o.lang] ? o.lang : (AP.isHebrew(o.email) ? "he" : "en");
    return writeTask(s, AP.replySystem(s.profile, s.keep), function (t) {
      return AP.replyUser({ email: t[0], notes: t[1], draft: t[2], from: t[3], subject: t[4], style: o.style, lang: o.lang });
    }, [o.email, o.notes || "", o.draft || "", o.from || "", o.subject || ""], names, to);
  };

  /* Translates text to "en" or "he". o: { names } */
  AP.translateText = async function (s, text, to, o) {
    if (!text || !text.trim()) throw new Error("There is no text to translate yet.");
    if (!AP.LANGS[to]) throw new Error("Choose English or Hebrew.");
    if (text.length > 20000) throw new Error("The text is too long. Translate a part of it.");
    if (s.translateWith === "chrome") {
      /* Never falls back to a cloud AI: the person chose the private way. */
      if (typeof AP.chromeTranslate !== "function") throw new Error("Chrome's private translation works only in the Chrome extension. Choose the AI translation in the settings.");
      return { text: await AP.chromeTranslate(text, to === "en" ? "he" : "en", to), notes: [], hidden: 0, local: true };
    }
    var r = await writeTask(s, AP.translateSystem(s.profile, s.keep), function (t) { return AP.translateUser(t[0], to); }, [text], (o && o.names) || [], to);
    if (to === "en" && AP.hasRtl(r.text)) r.notes.push("Hidden names and addresses stay in Hebrew letters. Change them if you need to.");
    return r;
  };

  AP.bothLanguages = function (original, translation) { return original.trim() + "\n\n" + translation.trim(); };

  /* Removes the clearest filler words, for people who use no AI. */
  AP.basicClean = function (text) {
    var t = String(text).replace(/(^|[\s,])(?:um+|uh+|erm+|er|אהה*|אמ+)(?=[\s,.!?]|$),?/gi, "$1").replace(/[ \t]{2,}/g, " ").replace(/ +([,.!?])/g, "$1").replace(/^[ ,]+/, "").trim();
    return AP.applyToString(t, AP.locateEdits(t, AP.localCheck(t)));
  };

  /* Spoken words to clean text in the person's style. */
  AP.cleanDictation = async function (s, spoken) {
    if (AP.activeConfig(s).kind === "none") return { text: AP.basicClean(spoken), notes: ["Only a basic clean-up, because no writing AI is chosen."], hidden: 0 };
    return writeTask(s, AP.dictateSystem(s.profile, s.keep), function (t) { return AP.dictateUser(t[0]); }, [spoken], []);
  };
})(typeof self !== "undefined" ? self : this);
