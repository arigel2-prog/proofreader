/* Proofreader core: reads the text of an email editor, finds edits in it and applies them.
   Works on plain text, on live editors (Gmail, Outlook on the web) and on email HTML (Outlook add-in).
   MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  var BLOCK_TAGS = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|CENTER|DIV|DL|DT|DD|FIELDSET|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TBODY|THEAD|TR|TD|TH|UL)$/;
  var SKIP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|TITLE|META|LINK|IMG|SVG|OBJECT|IFRAME|BUTTON|SELECT|TEXTAREA|INPUT)$/;

  /* Everything from these elements onwards is the earlier email thread. */
  AP.STOP_SELECTOR = [
    "blockquote", ".gmail_quote", ".gmail_extra", "#divRplyFwdMsg", "[id^='divRplyFwdMsg']",
    "#appendonsend", "[id^='appendonsend']", ".OutlookMessageHeader", "#mail-editor-reference-message-container",
    ".yahoo_quoted", ".moz-cite-prefix", "a[name='_MailAutoSig']"
  ].join(",");

  /* Saved signatures are a fixed template, so skip them. */
  AP.SKIP_SELECTOR = [
    ".gmail_signature", "[data-smartmail='gmail_signature']", "#Signature", "[id^='Signature']", "#signature"
  ].join(",");

  /* A plain-text reply header starts the earlier thread. */
  var REPLY_HEADER = /(^|\n)[ \t]*(-{2,}\s*Original Message\s*-{2,}|From:[^\n]*\n[ \t]*(Sent|Date):|On [^\n]{5,160} wrote:)/i;

  /* Lines that start a saved signature. Users add their own in the settings (for example their full name). */
  var signatureStarts = [];
  AP.setSignatureStarts = function (lines) {
    signatureStarts = (lines || []).map(function (s) { return String(s).trim(); }).filter(Boolean);
  };

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function signatureRegex() {
    var parts = ["--[ \\t]*$", "Sent from my ", "Sent from Outlook", "Get Outlook for "];
    signatureStarts.forEach(function (s) { parts.push(escapeRe(s)); });
    return new RegExp("(^|\\n)[ \\t]*(" + parts.join("|") + ")", "im");
  }

  /* Cuts the earlier thread and the saved signature from plain text. */
  AP.cutTail = function (text) {
    var m = REPLY_HEADER.exec(text);
    if (m) text = text.slice(0, m.index + m[1].length);
    var g = signatureRegex().exec(text);
    if (g) text = text.slice(0, g.index + g[1].length);
    return text;
  };

  /* The earlier thread only (what the person replies to), from plain text. */
  AP.threadOf = function (text) {
    text = String(text || "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
    var m = REPLY_HEADER.exec(text);
    return m ? text.slice(m.index + m[1].length).trim() : "";
  };

  /* Plain email text, the same way each time. */
  AP.plainForCheck = function (text) {
    text = String(text || "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
    text = AP.cutTail(text);
    return text.split("\n").map(function (l) { return l.replace(/[ \t]+/g, " ").trim(); })
      .join("\n").replace(/\n{3,}/g, "\n\n").trim();
  };

  function matches(el, sel) {
    try { return el.matches && el.matches(sel); } catch (e) { return false; }
  }

  function isPre(el) {
    while (el && el.nodeType === 1) {
      if (el.tagName === "PRE") return true;
      el = el.parentNode;
    }
    return false;
  }

  /* Builds the text the way the email shows it, and a map back to the text nodes. */
  AP.buildTextMap = function (rootEl, opts) {
    opts = opts || {};
    var stopSel = opts.stopSelector || AP.STOP_SELECTOR;
    var skipSel = opts.skipSelector || AP.SKIP_SELECTOR;
    var text = "";
    var segs = [];
    var stopped = false;

    function newline() {
      if (text.length && text[text.length - 1] !== "\n") text += "\n";
    }

    function addText(node) {
      var raw = node.data;
      if (!raw) return;
      var pre = isPre(node.parentNode);
      var norm = "";
      var map = [];
      for (var i = 0; i < raw.length; i++) {
        var ch = raw[i];
        if (ch === "\u00a0") { norm += " "; map.push(i); continue; }
        if (!pre && /\s/.test(ch)) {
          var prev = norm.length ? norm[norm.length - 1] : text[text.length - 1];
          if (prev === undefined || prev === " " || prev === "\n") continue;
          norm += " "; map.push(i); continue;
        }
        norm += ch; map.push(i);
      }
      if (!norm.length) return;
      map.push(map[map.length - 1] + 1);
      segs.push({ node: node, start: text.length, len: norm.length, raw: map });
      text += norm;
    }

    function walk(node) {
      if (stopped) return;
      if (node.nodeType === 3) { addText(node); return; }
      if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
      if (node.nodeType === 1) {
        var tag = node.tagName.toUpperCase();
        if (node !== rootEl && matches(node, stopSel)) { stopped = true; return; }
        if (node !== rootEl && matches(node, skipSel)) return;
        if (SKIP_TAGS.test(tag)) return;
        if (tag === "BR") { text += "\n"; return; }
        var block = BLOCK_TAGS.test(tag);
        if (block) newline();
        for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
        if (block) newline();
        return;
      }
      for (var k = node.firstChild; k; k = k.nextSibling) walk(k);
    }

    walk(rootEl);

    /* Cut at a plain-text reply header or the saved signature. */
    var cutText = AP.cutTail(text);
    if (cutText.length < text.length) {
      var cut = cutText.length;
      text = text.slice(0, cut);
      segs = segs.filter(function (s) { return s.start < cut; });
      segs.forEach(function (s) { if (s.start + s.len > cut) s.len = cut - s.start; });
    }

    return { text: text.replace(/\s+$/, ""), segs: segs };
  };

  function findLoose(text, find, from) {
    var parts = find.trim().split(/\s+/).map(escapeRe);
    if (!parts.length || !parts[0]) return null;
    var re = new RegExp(parts.join("\\s+"), "g");
    re.lastIndex = from || 0;
    var m = re.exec(text);
    if (!m && from) { re.lastIndex = 0; m = re.exec(text); }
    return m ? { index: m.index, text: m[0] } : null;
  }

  /* Finds each edit in the text. Returns the edits with start and end, smallest change only.
     An edit can carry start (from the free rules) to say exactly where it is. */
  AP.locateEdits = function (text, edits) {
    var out = [];
    var taken = [];
    var cursor = 0;
    (edits || []).forEach(function (e, i) {
      if (!e || typeof e.find !== "string" || typeof e.replace !== "string" || !e.find) return;
      var find = e.find.replace(/\u00a0/g, " ");
      var rep = e.replace.replace(/\u00a0/g, " ");
      if (find === rep) return;
      if (/\n/.test(find) || /\n/.test(rep)) return;

      /* Only the changed part counts as taken, so context words can be shared. */
      function overlaps(a, b) {
        return taken.some(function (t) {
          if (a === b) return (a > t[0] && a < t[1]) || (t[0] === t[1] && t[0] === a);
          if (t[0] === t[1]) return t[0] > a && t[0] < b;
          return a < t[1] && b > t[0];
        });
      }

      function trimmed(idx, f) {
        var p = 0;
        while (p < f.length && p < rep.length && f[p] === rep[p]) p++;
        var s = 0;
        while (s < f.length - p && s < rep.length - p && f[f.length - 1 - s] === rep[rep.length - 1 - s]) s++;
        return { start: idx + p, end: idx + f.length - s, replace: rep.slice(p, rep.length - s) };
      }

      var hit = null;
      if (typeof e.start === "number" && text.substr(e.start, find.length) === find) {
        var t0 = trimmed(e.start, find);
        if (!overlaps(t0.start, t0.end)) hit = t0;
      }
      var starts = [cursor, 0];
      for (var k = 0; k < starts.length && !hit; k++) {
        var idx = text.indexOf(find, starts[k]);
        while (idx >= 0) {
          var t = trimmed(idx, find);
          if (!overlaps(t.start, t.end)) { hit = t; break; }
          idx = text.indexOf(find, idx + 1);
        }
      }
      if (!hit) {
        var loose = findLoose(text, find, cursor);
        if (loose) {
          var t2 = trimmed(loose.index, loose.text);
          if (!overlaps(t2.start, t2.end)) hit = t2;
        }
      }
      if (!hit) return;

      out.push({
        id: i,
        start: hit.start,
        end: hit.end,
        replace: hit.replace,
        was: e.was || find,
        now: e.now || rep,
        type: e.type || "",
        guess: !!e.guess,
        source: e.source || "ai"
      });
      taken.push([hit.start, hit.end]);
      cursor = hit.end;
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  };

  /* Applies accepted edits to a plain string. */
  AP.applyToString = function (text, located, accepted) {
    var list = located.filter(function (e) { return !accepted || accepted.has(e.id); })
      .sort(function (a, b) { return b.start - a.start; });
    list.forEach(function (e) { text = text.slice(0, e.start) + e.replace + text.slice(e.end); });
    return text;
  };

  /* Maps a text position to a text node and offset. */
  AP.posToDom = function (segs, pos, isEnd) {
    var i, s;
    for (i = 0; i < segs.length; i++) {
      s = segs[i];
      if (isEnd ? (pos > s.start && pos <= s.start + s.len) : (pos >= s.start && pos < s.start + s.len)) {
        return { node: s.node, offset: s.raw[pos - s.start], seg: i };
      }
    }
    if (!isEnd) {
      for (i = 0; i < segs.length; i++) { s = segs[i]; if (s.start >= pos) return { node: s.node, offset: s.raw[0], seg: i }; }
      if (segs.length) { s = segs[segs.length - 1]; return { node: s.node, offset: s.raw[s.len], seg: segs.length - 1 }; }
    } else {
      for (i = segs.length - 1; i >= 0; i--) { s = segs[i]; if (s.start + s.len <= pos) return { node: s.node, offset: s.raw[s.len], seg: i }; }
    }
    return null;
  };

  /* Replaces a text range by changing the text nodes directly. Keeps the formatting. */
  AP.replaceInNodes = function (segs, start, end, replacement) {
    var a = AP.posToDom(segs, start, false);
    var b = start === end ? a : AP.posToDom(segs, end, true);
    if (!a || !b) return false;
    if (start === end) {
      a.node.data = a.node.data.slice(0, a.offset) + replacement + a.node.data.slice(a.offset);
      return true;
    }
    if (a.node === b.node) {
      a.node.data = a.node.data.slice(0, a.offset) + replacement + a.node.data.slice(b.offset);
      return true;
    }
    var endData = b.node.data.slice(b.offset);
    a.node.data = a.node.data.slice(0, a.offset) + replacement;
    for (var i = a.seg + 1; i < b.seg; i++) segs[i].node.data = "";
    b.node.data = endData;
    return true;
  };

  function serialize(doc, html) {
    var doctype = /^\s*<!doctype[^>]*>/i.exec(html);
    return (doctype ? doctype[0] + "\n" : "") + doc.documentElement.outerHTML;
  }

  /* Applies accepted edits to email HTML (Outlook add-in). Returns the new HTML. */
  AP.applyToHtml = function (html, edits, accepted) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var tm = AP.buildTextMap(doc.body);
    var located = AP.locateEdits(tm.text, edits);
    var list = located.filter(function (e) { return accepted.has(e.id); })
      .sort(function (x, y) { return y.start - x.start; });
    var done = 0;
    list.forEach(function (e) { if (AP.replaceInNodes(tm.segs, e.start, e.end, e.replace)) done++; });
    return { html: serialize(doc, html), applied: done };
  };

  /* Applies accepted edits in a live editor (Gmail, Outlook on the web). Keeps undo where it can. */
  AP.applyToEditable = function (el, edits, accepted) {
    var doc = el.ownerDocument;
    var tm = AP.buildTextMap(el);
    var located = AP.locateEdits(tm.text, edits);
    var list = located.filter(function (e) { return accepted.has(e.id); })
      .sort(function (x, y) { return y.start - x.start; });
    var done = 0;
    el.focus();
    list.forEach(function (e) {
      /* Positions before this edit do not change, because we work from the end. */
      tm = AP.buildTextMap(el);
      var a = AP.posToDom(tm.segs, e.start, false);
      var b = e.start === e.end ? a : AP.posToDom(tm.segs, e.end, true);
      if (!a || !b) return;
      var ok = false;
      try {
        var r = doc.createRange();
        r.setStart(a.node, a.offset);
        r.setEnd(b.node, b.offset);
        var sel = doc.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        ok = e.replace === "" ? doc.execCommand("delete", false) : doc.execCommand("insertText", false, e.replace);
      } catch (err) { ok = false; }
      if (!ok) ok = AP.replaceInNodes(tm.segs, e.start, e.end, e.replace);
      if (ok) done++;
    });
    try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch (err) {}
    return done;
  };

  /* Applies accepted edits in a textarea. */
  AP.applyToTextarea = function (el, edits, accepted) {
    var located = AP.locateEdits(el.value, edits);
    var list = located.filter(function (e) { return accepted.has(e.id); })
      .sort(function (x, y) { return y.start - x.start; });
    var done = 0;
    el.focus();
    list.forEach(function (e) {
      el.setSelectionRange(e.start, e.end);
      var ok = false;
      try { ok = el.ownerDocument.execCommand("insertText", false, e.replace); } catch (err) {}
      if (!ok) {
        el.setRangeText(e.replace, e.start, e.end, "end");
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      done++;
    });
    return done;
  };

  /* ---------- Replace or add the person's own text (Rewrite and Reply) ---------- */

  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  /* ---------- Text direction (Hebrew is written from right to left) ---------- */
  var RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

  AP.hasRtl = function (t) { return RTL.test(String(t || "")); };

  /* A line takes its direction from most of its letters, so an English name in a Hebrew line is fine. */
  AP.dirOf = function (t) {
    t = String(t || "");
    var r = (t.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/g) || []).length;
    var l = (t.match(/[A-Za-z\u00c0-\u024f]/g) || []).length;
    return r > l ? "rtl" : "ltr";
  };

  /* Header lines, links and addresses are often in English, so they do not count. */
  AP.isHebrew = function (t) {
    return AP.dirOf(String(t || "").replace(/^[ \t]*(?:From|Sent|To|Cc|Bcc|Subject|Date|Importance|On [^\n]{5,160} wrote):?[^\n]*$/gim, "").replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+/g, "")) === "rtl";
  };

  AP.textToHtml = function (text, blocks) {
    var lines = String(text).split("\n");
    if (!blocks && !AP.hasRtl(text)) return lines.map(escHtml).join("<br>");
    return lines.map(function (l) {
      var d = AP.dirOf(l);
      return '<div dir="' + d + '" style="text-align:' + (d === "rtl" ? "right" : "left") + '">' + (l.trim() ? escHtml(l) : "<br>") + "</div>";
    }).join("");
  };

  function inRtlBlock(node, rootEl) {
    for (var n = node; n; n = n.parentNode) {
      if (n.nodeType === 1 && n.getAttribute("dir")) return n.getAttribute("dir").toLowerCase() === "rtl";
      if (n === rootEl) return false;
    }
    return false;
  }

  /* One paragraph for each line, each with its own direction. Copies the look of the paragraph it replaces. */
  function rtlBlocks(doc, text, like) {
    var frag = doc.createDocumentFragment();
    String(text).split("\n").forEach(function (l) {
      var d = AP.dirOf(l);
      var b = doc.createElement(like && like.tagName === "P" ? "p" : "div");
      if (like && like.className) b.className = like.className;
      if (like && like.getAttribute("style")) b.setAttribute("style", like.getAttribute("style"));
      b.setAttribute("dir", d);
      b.style.textAlign = d === "rtl" ? "right" : "left";
      if (l.trim()) b.appendChild(doc.createTextNode(l)); else b.appendChild(doc.createElement("br"));
      frag.appendChild(b);
    });
    return frag;
  }

  function blockOf(node, rootEl) {
    var n = node.nodeType === 1 ? node : node.parentNode;
    while (n && n !== rootEl) {
      if (n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|TD|PRE)$/.test(n.tagName)) return n;
      n = n.parentNode;
    }
    return rootEl;
  }

  /* The range that covers what the person typed, before the signature and thread. */
  AP.userRange = function (doc, rootEl) {
    var tm = AP.buildTextMap(rootEl);
    if (!tm.segs.length || !tm.text.length) return null;
    var a = AP.posToDom(tm.segs, 0, false);
    var b = AP.posToDom(tm.segs, tm.text.length, true);
    if (!a || !b) return null;
    var r = doc.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return { range: r, startBlock: blockOf(a.node, rootEl), endBlock: blockOf(b.node, rootEl) };
  };

  function fragmentOf(doc, newText) {
    var frag = doc.createDocumentFragment();
    String(newText).split("\n").forEach(function (line, i) {
      if (i) frag.appendChild(doc.createElement("br"));
      frag.appendChild(doc.createTextNode(line));
    });
    return frag;
  }

  /* Replaces the person's text in a parsed document. If there is none, adds the text at the top. */
  AP.replaceAllInDoc = function (doc, rootEl, newText) {
    var u = AP.userRange(doc, rootEl);
    if (!u) {
      var p = doc.createElement("div");
      p.appendChild(AP.hasRtl(newText) ? rtlBlocks(doc, newText) : fragmentOf(doc, newText));
      rootEl.insertBefore(p, rootEl.firstChild);
      return true;
    }
    var sb = u.startBlock;
    if (AP.hasRtl(newText) || inRtlBlock(sb, rootEl)) {
      u.range.deleteContents();
      if (sb !== rootEl && /^(P|DIV|H[1-6])$/.test(sb.tagName)) {
        sb.parentNode.insertBefore(rtlBlocks(doc, newText, sb), sb);
        if (!sb.textContent.trim() && !sb.querySelector("img,table")) sb.parentNode.removeChild(sb);
      } else {
        u.range.insertNode(rtlBlocks(doc, newText));
      }
    } else {
      u.range.deleteContents();
      u.range.insertNode(fragmentOf(doc, newText));
    }
    /* Remove a block that is now empty, so no blank line is left behind. */
    var eb = u.endBlock;
    if (eb && eb !== u.startBlock && eb !== rootEl && eb.parentNode && !eb.textContent.trim() && !eb.querySelector("img,table")) {
      eb.parentNode.removeChild(eb);
    }
    return true;
  };

  AP.replaceAllHtml = function (html, newText) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var ok = AP.replaceAllInDoc(doc, doc.body, newText);
    return { ok: ok, html: serialize(doc, html) };
  };

  /* Replaces the text in a live editor. Keeps undo where it can. */
  AP.replaceAllInEditable = function (el, newText) {
    var doc = el.ownerDocument;
    var u = AP.userRange(doc, el);
    el.focus();
    var ok = false;
    try {
      var sel = doc.getSelection();
      sel.removeAllRanges();
      if (u) sel.addRange(u.range);
      else {
        var r = doc.createRange();
        r.setStart(el, 0);
        r.collapse(true);
        sel.addRange(r);
      }
      ok = doc.execCommand("insertHTML", false, AP.textToHtml(newText, u && inRtlBlock(u.startBlock, el)));
    } catch (e) { ok = false; }
    if (!ok) ok = AP.replaceAllInDoc(doc, el, newText);
    try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
    return ok;
  };

  AP.replaceAllInTextarea = function (el, newText) {
    el.focus();
    el.setSelectionRange(0, el.value.length);
    var ok = false;
    try { ok = el.ownerDocument.execCommand("insertText", false, newText); } catch (e) {}
    if (!ok) {
      el.value = newText;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return true;
  };
})(typeof self !== "undefined" ? self : this);
