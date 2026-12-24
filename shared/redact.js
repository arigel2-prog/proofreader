/* Proofreader privacy: hides private details before text goes to a cloud AI, and puts them back after.
   The AI sees labels such as [NAME1], [AMOUNT2] and [EMAIL1]. The real values never leave the computer.
   MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  var STREET = "(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Close|Drive|Dr|Way|Court|Ct|Gardens|Gdns|Place|Pl|Crescent|Cres|Terrace|Grove|Hill|Park|Square|Sq|Mews|Row|Walk|Parade|Boulevard|Blvd)";

  /* Order matters: longer and more specific patterns first. */
  var PATTERNS = [
    { kind: "EMAIL", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
    { kind: "LINK", re: /https?:\/\/[^\s<>"')]+|www\.[^\s<>"')]+/g },
    { kind: "IBAN", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}\b/g },
    { kind: "PHONE", re: /(?:\+\d{1,3}[\s-]?)?(?:\(0\)\s?)?(?:\d[\s-]?){9,12}\d\b/g },
    { kind: "POSTCODE", re: /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/g },
    { kind: "ADDRESS", re: new RegExp("\\b\\d{1,4}[A-Za-z]?,? (?:[A-Z][a-z]+ ){1,3}" + STREET + "\\b", "g") },
    { kind: "AMOUNT", re: /(?:[£$€]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:[kKmM]|bn|million|thousand)\b)?|\b\d[\d,]*(?:\.\d+)?\s?(?:GBP|USD|EUR|pounds|k)\b)/g },
    { kind: "PERCENT", re: /\b\d+(?:\.\d+)?\s?%/g },
    { kind: "DATE", re: /\b(?:\d{1,2}(?:st|nd|rd|th)?[\/.\- ](?:\d{1,2}|Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:[\/.\- ]\d{2,4})?)\b/gi },
    { kind: "NUMBER", re: /\b\d[\d\-\/]{5,}\d\b/g }
  ];

  /* Names that come after a greeting or a sign-off, for example "Hi Sarah," or "Thanks, Tom". */
  var GREETING = /\b(?:Hi|Hello|Hey|Dear|Morning|Afternoon|Evening|Thanks|Thank you|Cheers|Regards|Best|Kind regards|Many thanks)\b[ ,]+((?:[A-Z][a-z'\-]+)(?: [A-Z][a-z'\-]+){0,2})\b/g;
  var NOT_NAMES = /^(I|All|Team|There|Everyone|Again|You|So|For|Very|In|Much|And|The|A|Both|Guys|Sir|Madam)$/;

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /* Hides private details. extraNames: names you know (for example the sender), and words from the settings. */
  AP.redact = function (texts, extraNames) {
    var map = {};      /* label -> real value */
    var byValue = {};  /* real value -> label */
    var counts = {};

    function label(kind, value) {
      var key = kind + "|" + value.toLowerCase();
      if (byValue[key]) return byValue[key];
      counts[kind] = (counts[kind] || 0) + 1;
      var l = "[" + kind + counts[kind] + "]";
      byValue[key] = l;
      map[l] = value;
      return l;
    }

    var names = [];
    (extraNames || []).forEach(function (n) {
      n = String(n || "").trim();
      if (n.length < 2) return;
      names.push(n);
      /* Also hide each part of a full name, so "Sarah" is hidden when "Sarah Jones" is known. */
      n.split(/\s+/).forEach(function (p) { if (p.length > 2 && /^[A-Z]/.test(p)) names.push(p); });
    });
    var all = texts.join("\n");
    var g;
    GREETING.lastIndex = 0;
    while ((g = GREETING.exec(all))) {
      g[1].split(" ").forEach(function (p) { if (!NOT_NAMES.test(p)) names.push(p); });
      if (!NOT_NAMES.test(g[1].split(" ")[0])) names.push(g[1]);
    }
    names = names.filter(function (n, i) { return names.indexOf(n) === i; })
      .sort(function (a, b) { return b.length - a.length; });

    var out = texts.map(function (t) {
      t = String(t || "");
      PATTERNS.forEach(function (p) {
        t = t.replace(p.re, function (v) { return /^\[[A-Z]+\d+\]$/.test(v) ? v : label(p.kind, v); });
      });
      names.forEach(function (n) {
        var re = new RegExp("(^|[^\\w\\[])(" + escapeRe(n) + ")(?![\\w\\]])", "g");
        t = t.replace(re, function (all0, pre, v) { return pre + label("NAME", v); });
      });
      return t;
    });
    return { texts: out, map: map };
  };

  /* Puts the real details back. */
  AP.restore = function (text, map) {
    return String(text || "").replace(/\[([A-Z]+\d+)\]/g, function (all, inner) {
      var l = "[" + inner + "]";
      return Object.prototype.hasOwnProperty.call(map, l) ? map[l] : all;
    });
  };

  /* Labels in the AI answer that are not in the map (the AI made them up). */
  AP.unknownLabels = function (text, map) {
    var found = [];
    String(text || "").replace(/\[([A-Z]+\d+)\]/g, function (all) {
      if (!Object.prototype.hasOwnProperty.call(map, all) && found.indexOf(all) < 0) found.push(all);
      return all;
    });
    return found;
  };
})(typeof self !== "undefined" ? self : this);
