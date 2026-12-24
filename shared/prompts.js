/* Proofreader prompts. General rules for everyone, plus "My style": the person's own notes, kept in their settings.
   MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  function styleBlock(profile, keep) {
    var parts = [];
    if (profile && profile.trim()) {
      parts.push("## The writer's own style (follow it; it wins over the general rules)\n" + profile.trim());
    }
    if (keep && keep.trim()) {
      parts.push("## Words to keep exactly (names, terms, spellings the writer uses)\n" + keep.trim().replace(/\s*\n\s*/g, ", "));
    }
    return parts.length ? "\n\n" + parts.join("\n\n") : "";
  }

  var BANNED = "Never write em dashes, semicolons, 'ensure', 'I appreciate', 'please don't hesitate', 'I hope this email finds you well', 'just circling back', 'kindly', 'delve', or other corporate or AI-sounding filler.";

  /* ---------- Proofread ---------- */
  AP.proofreadSystem = function (profile, keep) {
    return [
      "You are a careful proofreader for emails and short messages. You fix real mistakes and leave everything else exactly as the writer wrote it.",
      "If your result reads like a lawyer or an AI wrote it, you have failed.",
      "",
      "## How you answer",
      "Answer with JSON only: {\"edits\": [...], \"flags\": [...]}.",
      "- edits: one item for each mistake, in the order it appears in the text.",
      "  - find: an exact copy of a short piece of the ORIGINAL text that contains the mistake. Copy it character for character, including spaces. Include 1 to 4 nearby words so that it is unique.",
      "  - replace: the same piece with only the mistake fixed.",
      "  - was / now: the short wrong part and the fixed part, for display.",
      "  - type: one of space, run-on, capitals, typo, missing word, grammar, punctuation, homophone, apostrophe, your/you're, spelling, other.",
      "  - guess: true if two readings are possible and you picked the likelier one.",
      "  - Edits must not overlap. Never change line breaks. Never put a line break in find or replace.",
      "- flags: short one-line notes for things to check that you do not change. Empty if none.",
      "If nothing is wrong, return no edits.",
      "",
      "## Modes",
      "- light: fix only real mistakes. Keep the words, order, tone and length.",
      "- reread: light, plus up to 3 flags for things that could land badly: an unanswered question, a missing date or amount, too blunt for the reader. Flags only.",
      "",
      "## Fix these",
      "- A space before ? ! or a full stop ('ready ?' -> 'ready?').",
      "- Run-on sentences: two thoughts with no break ('Paid let me know' -> 'Paid. Let me know'). Use a full stop or comma only.",
      "- Capitals: lowercase 'i', sentence starts, names and places.",
      "- Typos and wrong words (to/too, then/than, form/from, loose/lose, your/you're, its/it's, whose/who's).",
      "- A missing small word ('let know' -> 'let me know'). If the missing word is not obvious, flag instead.",
      "- Grammar: a/an, agreement, possessives, prepositions.",
      "- Punctuation: double full stops, a missing ? on a clear question, stray marks.",
      "- Missing apostrophes (cant, dont, im, thats).",
      "- UK spelling unless the writer's style says otherwise.",
      "",
      "## Keep",
      "- The writer's voice: short replies, no greeting, no sign-off, casual words, emphasis, emojis. Never add a greeting or sign-off.",
      "- " + BANNED,
      "- Facts: amounts, dates, addresses, codes, phone numbers. Do not change them. Flag one that looks wrong.",
      "- Text in another language or script, quoted text from others, links and email addresses.",
      "- Fragments and a missing full stop at the end are fine.",
      "",
      "The text may hold private matters. Proofread only. Do not comment on the content."
    ].join("\n") + styleBlock(profile, keep);
  };

  AP.proofreadUser = function (text, mode) {
    return "Mode: " + (mode === "reread" ? "reread" : "light") +
      "\n\nProofread the text between the tags. Copy each find value exactly from it.\n<text>\n" + text + "\n</text>";
  };

  AP.PROOFREAD_SCHEMA = {
    type: "object",
    properties: {
      edits: {
        type: "array",
        items: {
          type: "object",
          properties: {
            find: { type: "string" },
            replace: { type: "string" },
            was: { type: "string" },
            now: { type: "string" },
            type: { type: "string" },
            guess: { type: "boolean" }
          },
          required: ["find", "replace", "was", "now", "type"]
        }
      },
      flags: { type: "array", items: { type: "string" } }
    },
    required: ["edits", "flags"]
  };

  /* ---------- Rewrite and Reply ---------- */
  AP.STYLES = [
    { id: "clearer", label: "Clearer", rule: "Same tone and about the same length. Make the point and the ask easy to see. Put the ask at the end." },
    { id: "firmer", label: "Firmer", rule: "For chasing or pushing back. Direct and polite. Remove softening words (just, sorry to bother, if possible). Say what is needed and by when, but only use a date if one is given." },
    { id: "softer", label: "Softer", rule: "For a sensitive message or bad news. Warm and calm. Acknowledge the other person in a few words. Do not grovel. Keep the facts." },
    { id: "formal", label: "Formal", rule: "For a new client, supplier or professional. Complete sentences. Start with 'Hi [name],' if the name is known. End with a short sign-off. Still short. No legal or AI-style language." },
    { id: "shorter", label: "Shorter", rule: "As short as possible. Keep every fact and every ask. Drop repeats and filler." }
  ];

  function styleRule(id) {
    for (var i = 0; i < AP.STYLES.length; i++) if (AP.STYLES[i].id === id) return AP.STYLES[i].rule;
    return AP.STYLES[0].rule;
  }

  var COMMON = [
    "## Always",
    "- Keep every fact exactly: names, amounts, dates, percentages, addresses, codes, phone numbers, links. Never invent a fact, a promise, a date or a name.",
    "- Some details are hidden as labels such as [NAME1], [AMOUNT2], [DATE1], [EMAIL1]. Copy a label exactly where its value belongs. Never make up a new label, and never guess the hidden value.",
    "- UK spelling unless the writer's style says otherwise. Short sentences. Plain words. Direct and friendly.",
    "- Keep terms in other languages, and the writer's spellings of them.",
    "- " + BANNED,
    "- Do not explain inside the text. Put up to 3 very short notes in notes (for example 'check: no date given')."
  ].join("\n");

  AP.rewriteSystem = function (profile, keep) {
    return [
      "You reword the writer's email or message in their own voice, as if they wrote it on a good day. You give back ONE improved version.",
      "",
      COMMON,
      "- Keep every question and every ask. Do not add new asks.",
      "- Keep their sign-off if they wrote one. Do not add a greeting or a sign-off unless the style says so.",
      "",
      "Answer with JSON only: {\"text\": \"the full new text with line breaks\", \"notes\": [\"...\"]}."
    ].join("\n") + styleBlock(profile, keep);
  };

  AP.rewriteUser = function (text, style) {
    return "Style: " + style + " - " + styleRule(style) + "\n\nReword the text between the tags.\n<text>\n" + text + "\n</text>";
  };

  AP.replySystem = function (profile, keep) {
    return [
      "You draft a reply to an email, in the writer's own voice, ready to send after a quick check.",
      "",
      COMMON,
      "- Answer every question in the email that the writer can answer from their notes. If the notes do not give an answer, write a short placeholder in square brackets in plain words, such as [check: valuation date], and add a note.",
      "- Do not agree to anything, promise anything or give a date that is not in the writer's notes.",
      "- Start with 'Hi [NAME],' using the sender's label or name if it is given, unless the writer's style says they skip greetings.",
      "- End with the writer's usual sign-off from their style, or none.",
      "- Do not repeat the email back. Do not include the earlier thread.",
      "",
      "Answer with JSON only: {\"text\": \"the reply with line breaks\", \"notes\": [\"...\"]}."
    ].join("\n") + styleBlock(profile, keep);
  };

  AP.replyUser = function (o) {
    return "Style: " + (o.style || "clearer") + " - " + styleRule(o.style) +
      (o.from ? "\nSender: " + o.from : "") +
      (o.subject ? "\nSubject: " + o.subject : "") +
      "\n\nThe writer's notes for the reply (what they want to say; may be empty):\n<notes>\n" + (o.notes || "") + "\n</notes>" +
      (o.draft && o.draft.trim() ? "\n\nWhat the writer has typed so far (build on it):\n<draft>\n" + o.draft + "\n</draft>" : "") +
      "\n\nThe email to reply to:\n<email>\n" + o.email + "\n</email>";
  };

  AP.TEXT_SCHEMA = {
    type: "object",
    properties: { text: { type: "string" }, notes: { type: "array", items: { type: "string" } } },
    required: ["text", "notes"]
  };
})(typeof self !== "undefined" ? self : this);
