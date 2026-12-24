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
    ["keys", "models", "baseUrls"].forEach(function (k) {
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
  async function writeTask(s, systemText, userBuilder, texts, names) {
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
      out = AP.restore(out, map);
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
    return writeTask(s, AP.replySystem(s.profile, s.keep), function (t) {
      return AP.replyUser({ email: t[0], notes: t[1], draft: t[2], from: t[3], subject: t[4], style: o.style });
    }, [o.email, o.notes || "", o.draft || "", o.from || "", o.subject || ""], names);
  };
})(typeof self !== "undefined" ? self : this);
