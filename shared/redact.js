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

  /* Hebrew details. JavaScript's word edges (\b) do not work with Hebrew letters, so these spell the edges out. */
  var HE = "\u0590-\u05ff";
  var HE_MONTHS = ["\u05d9\u05e0\u05d5\u05d0\u05e8", "\u05e4\u05d1\u05e8\u05d5\u05d0\u05e8", "\u05de\u05e8\u05e5", "\u05d0\u05e4\u05e8\u05d9\u05dc", "\u05de\u05d0\u05d9", "\u05d9\u05d5\u05e0\u05d9",
    "\u05d9\u05d5\u05dc\u05d9", "\u05d0\u05d5\u05d2\u05d5\u05e1\u05d8", "\u05e1\u05e4\u05d8\u05de\u05d1\u05e8", "\u05d0\u05d5\u05e7\u05d8\u05d5\u05d1\u05e8", "\u05e0\u05d5\u05d1\u05de\u05d1\u05e8", "\u05d3\u05e6\u05de\u05d1\u05e8"];
  var EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var HE_MONEY = "(?:ש[\"\u05f4]ח|₪|שקלים|שקל|פאונד|ליש[\"\u05f4]ט|דולרים|דולר|יורו|אירו|אלף|מיליון)";
  PATTERNS.unshift(
    { kind: "AMOUNT", re: new RegExp("₪\\s?\\d[\\d,]*(?:\\.\\d+)?|\\d[\\d,]*(?:\\.\\d+)?\\s?" + HE_MONEY + "(?:\\s?" + HE_MONEY + ")?(?![" + HE + "])", "g") },
    { kind: "DATE", re: new RegExp("\\d{1,2}\\s?(?:ל|ב)?(?:" + HE_MONTHS.join("|") + "|מרס)(?:\\s\\d{2,4})?(?![" + HE + "])", "g") },
    { kind: "ADDRESS", re: new RegExp("(?:רחוב|רח['\u05f3]|שדרות|שד['\u05f3]|סמטת|כיכר)\\s[" + HE + "'\"\\-]+(?:\\s[" + HE + "'\"\\-]+){0,2}\\s\\d{1,4}", "g") }
  );

  /* A Hebrew name after a greeting or sign-off ("היי שרה,") must end the phrase. After a title it is always hidden. */
  var HE_GREETING = new RegExp("(?:^|[^" + HE + "])(?:היי|הי|שלום|אהלן|יקר|יקרה|תודה רבה|תודה|בברכה|בוקר טוב|ערב טוב|צהריים טובים|שבוע טוב|בתודה|בהצלחה)[ ,\\n]+([" + HE + "]{2,}(?: [" + HE + "]{2,})?)(?=\\s*(?:[,.!?:\\n]|$))", "g");
  var HE_TITLE = new RegExp("(?:^|[^" + HE + "])(?:לכבוד|מר|גב['\u05f3]|גברת|ד[\"\u05f4]ר|עו[\"\u05f4]ד|הרב) ([" + HE + "]{2,})", "g");
  var HE_NOT_NAMES = /^(כולם|לכולם|לכם|לך|לכן|לכולכם|על|רבה|רב|מראש|צוות|שוב|חברים|אני|אנחנו|מה|איך|הכל|הכול|לב|ומבורך|טוב|טובה|שלום|תודה|היי|מר|גברת|הרב)$/;

  /* Names that come after a greeting or a sign-off, for example "Hi Sarah," or "Thanks, Tom". */
  var GREETING = /\b(?:[Hh]i|[Hh]ello|[Hh]ey|[Dd]ear|Morning|Afternoon|Evening|[Tt]hanks|[Tt]hank you|[Cc]heers|[Rr]egards|Best|[Kk]ind regards|[Mm]any thanks)\b[ ,]+((?:[A-Z][a-z'\-]+)(?: [A-Z][a-z'\-]+){0,2})\b/g;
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
    [HE_GREETING, HE_TITLE].forEach(function (re) {
      re.lastIndex = 0;
      while ((g = re.exec(all))) {
        var words = g[1].split(" ");
        if (HE_NOT_NAMES.test(words[0])) continue;
        words.forEach(function (p) { if (!HE_NOT_NAMES.test(p)) names.push(p); });
        if (words.length === 1 || !HE_NOT_NAMES.test(words[1])) names.push(g[1]);
      }
    });
    names = names.filter(function (n, i) { return names.indexOf(n) === i; })
      .sort(function (a, b) { return b.length - a.length; });

    var out = texts.map(function (t) {
      t = String(t || "");
      PATTERNS.forEach(function (p) {
        t = t.replace(p.re, function (v) { return /^\[[A-Z]+\d+\]$/.test(v) ? v : label(p.kind, v); });
      });
      names.forEach(function (n) {
        if (new RegExp("[" + HE + "]").test(n)) {
          /* Hebrew joins small words to a name ("לשרה" is "to Sarah"). The small word stays outside the label. */
          var hr = new RegExp("(^|[^\\w\\[" + HE + "])([ובלמשהכ]{0,2})(" + escapeRe(n) + ")(?![\\w\\]" + HE + "])", "g");
          t = t.replace(hr, function (all0, pre, small, v) { return pre + small + label("NAME", v); });
          return;
        }
        var re = new RegExp("(^|[^\\w\\[])(" + escapeRe(n) + ")(?![\\w\\]])", "g");
        t = t.replace(re, function (all0, pre, v) { return pre + label("NAME", v); });
      });
      return t;
    });
    return { texts: out, map: map };
  };

  var MONEY_WORDS = [[/ש["\u05f4]ח|שקלים|שקל/g, "₪"], [/אלף/g, "thousand"], [/מיליון/g, "million"], [/פאונד|ליש["\u05f4]ט/g, "pounds"], [/דולרים|דולר/g, "dollars"], [/יורו|אירו/g, "euros"]];

  /* A hidden date or amount never reached the AI, so its words are translated here. */
  AP.localize = function (label, value, to) {
    var v = String(value);
    if (/^\[DATE/.test(label)) {
      for (var i = 0; i < 12; i++) {
        if (to === "en") v = v.replace(new RegExp("\\s?(?:ב|ל)?" + (i === 2 ? "(?:מרץ|מרס)" : HE_MONTHS[i])), " " + EN_MONTHS[i]);
        if (to === "he") v = v.replace(new RegExp("(\\d)(?:st|nd|rd|th)? (?:" + EN_MONTHS[i] + "|" + EN_MONTHS[i].slice(0, 3) + (i === 8 ? "t?" : "") + ")\\b", "i"), "$1 ב" + HE_MONTHS[i]);
      }
    }
    if (/^\[AMOUNT/.test(label) && to === "en") MONEY_WORDS.forEach(function (w) { v = v.replace(w[0], w[1]); });
    return v;
  };

  /* Puts the real details back. to: the language of the text ("en" or "he"), if it was translated. */
  AP.restore = function (text, map, to) {
    return String(text || "").replace(/\[([A-Z]+\d+)\]/g, function (all, inner) {
      var l = "[" + inner + "]";
      if (!Object.prototype.hasOwnProperty.call(map, l)) return all;
      return to ? AP.localize(l, map[l], to) : map[l];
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
