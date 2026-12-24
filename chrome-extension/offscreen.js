/* Proofreader: runs Chrome's on-device AI (Gemini Nano, Prompt API). The text never leaves the computer. MIT licence. */
var LANG = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

async function runPrompt(task) {
  if (typeof LanguageModel === "undefined") {
    throw new Error("This Chrome has no on-device AI. Update Chrome, or choose another AI in the settings.");
  }
  var avail = await LanguageModel.availability(LANG);
  if (avail === "unavailable") throw new Error("Chrome's on-device AI cannot run on this computer. Choose another AI in the settings.");
  if (avail !== "available") throw new Error("Chrome's on-device AI is not downloaded yet. Open the settings and click Download.");
  var session = await LanguageModel.create(Object.assign({
    initialPrompts: [{ role: "system", content: task.system }]
  }, LANG));
  try {
    var opts = {};
    if (task.schema) opts.responseConstraint = task.schema;
    return await session.prompt(task.user, opts);
  } finally {
    try { session.destroy(); } catch (e) {}
  }
}

/* Chrome's own translation. The text never leaves the computer. */
async function runTranslate(msg) {
  if (typeof Translator === "undefined") throw new Error("This Chrome has no private translation. Update Chrome, or choose the AI translation in the settings.");
  var pair = { sourceLanguage: msg.from, targetLanguage: msg.to };
  var a = await Translator.availability(pair);
  if (a === "unavailable") throw new Error("Chrome cannot translate this language on this computer. Choose the AI translation in the settings.");
  if (a !== "available") throw new Error("The private translation is not downloaded yet. Open the settings and click Download.");
  var t = await Translator.create(pair);
  try {
    var out = [];
    var lines = msg.text.split("\n");
    for (var i = 0; i < lines.length; i++) out.push(lines[i].trim() ? await t.translate(lines[i]) : "");
    return out.join("\n");
  } finally { try { t.destroy(); } catch (e) {} }
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.target !== "offscreen" || (msg.action !== "prompt" && msg.action !== "translate")) return;
  (msg.action === "translate" ? runTranslate(msg) : runPrompt(msg.task)).then(function (text) { sendResponse({ ok: true, text: text }); })
    .catch(function (e) { sendResponse({ ok: false, error: e && e.message ? e.message : String(e) }); });
  return true;
});
