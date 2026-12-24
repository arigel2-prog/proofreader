/* UI smoke tests with a fake Chrome and a fake Outlook. Run: node tests/ui.test.js (after npm run build). */
const { JSDOM } = require("jsdom");
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const DIST = path.join(__dirname, "..", "dist");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const eq = (a, b, n) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log("FAIL", n, "\n got:", JSON.stringify(a), "\n exp:", JSON.stringify(b)); }
  else console.log("ok", n);
};

async function chromeTests() {
  const dom = new JSDOM('<!doctype html><body><div class="a3s">Hi Sam, can you do £300k by 5 May? Thanks, Jo</div><div id="ed" contenteditable="true">hope your well . let know</div></body>', { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  const orig = w.Element.prototype.attachShadow;
  let sh;
  w.Element.prototype.attachShadow = function () { sh = orig.call(this, { mode: "open" }); return sh; };
  Object.defineProperty(w.HTMLElement.prototype, "isContentEditable", { get() { return this.closest("[contenteditable=true]") != null; } });
  Object.defineProperty(w.HTMLElement.prototype, "offsetParent", { get() { return this.parentNode; } });
  Object.defineProperty(w.HTMLElement.prototype, "innerText", { get() { return this.textContent; } });
  let provider = "rules";
  const sent = [];
  w.chrome = {
    storage: { onChanged: { addListener() {} } },
    runtime: {
      lastError: null, onMessage: { addListener() {} },
      sendMessage: (msg, cb) => {
        sent.push(msg);
        if (msg.action === "settings") return cb({ ok: true, result: { provider, mode: "light", typos: "", keep: "", signatureStarts: "", quickReplies: ["Received, thanks."], providerLabel: provider, local: provider === "rules" } });
        if (msg.action === "check") return setTimeout(() => cb({ ok: true, result: { edits: [{ find: "Let know", replace: "Let me know", type: "missing word", source: "ai" }], flags: [], ai: true } }), 5);
        if (msg.action === "reply") return setTimeout(() => cb({ ok: true, result: { text: "Hi Jo,\nYes, £300k by 5 May works.", notes: [], hidden: 3 } }), 5);
      }
    }
  };
  for (const f of ["core", "rules"]) w.eval(fs.readFileSync(path.join(DIST, "chrome-extension/shared", f + ".js"), "utf8"));
  w.eval(fs.readFileSync(path.join(DIST, "chrome-extension/content.js"), "utf8"));
  const ed = w.document.getElementById("ed");
  ed.focus();
  ed.dispatchEvent(new w.FocusEvent("focusin", { bubbles: true }));
  await sleep(30);
  eq(sh.querySelector(".count").textContent, "3", "chrome: free count on the button");
  sh.querySelector(".btn").click();
  await sleep(30);
  eq(sh.querySelectorAll(".row").length, 3, "chrome: rules-only check list");
  sh.querySelector("[data-apply]").click();
  eq(ed.textContent, "hope you're well. Let know", "chrome: apply free fixes");
  provider = "openai";
  sh.querySelector('[data-tab="check"]').click();
  await sleep(40);
  eq(sh.querySelector(".tag.ai") !== null, true, "chrome: AI result merged");
  sh.querySelector('[data-tab="quick"]').click();
  await sleep(20);
  sh.querySelector(".qr").click();
  eq(ed.textContent.includes("Received, thanks."), true, "chrome: quick reply inserted");
  sh.querySelector('[data-tab="reply"]').click();
  await sleep(20);
  eq(sh.querySelector(".preview").textContent.includes("£300k"), true, "chrome: finds the Gmail email");
  sh.querySelector("[data-draft]").click();
  await sleep(30);
  const req = sent.filter((m) => m.action === "reply")[0];
  eq(req.data.email.includes("can you do"), true, "chrome: reply request has the email");
  eq(sh.querySelector("[data-out]").value, "Hi Jo,\nYes, £300k by 5 May works.", "chrome: reply shown");
  eq(sh.querySelector(".info").textContent.includes("3 private details"), true, "chrome: privacy note");
  sh.querySelector("[data-use]").click();
  eq(ed.textContent.startsWith("Hi Jo,"), true, "chrome: reply put in the email");
}

function fakeOffice(store, bodyRef, session, extra) {
  return Object.assign({
    AsyncResultStatus: { Succeeded: "s" }, CoercionType: { Html: "html", Text: "text" }, EventType: { ItemChanged: "ic", DialogMessageReceived: "dm" },
    onReady: (f) => setTimeout(f, 0),
    context: {
      requirements: { isSetSupported: () => true },
      roamingSettings: { get: (k) => store[k], set: (k, v) => { store[k] = v; }, saveAsync: (cb) => cb({ status: "s" }) },
      mailbox: {
        addHandlerAsync() {},
        item: {
          body: {
            getAsync: (t, cb) => cb({ status: "s", value: t === "text" ? bodyRef.text() : bodyRef.html }),
            setAsync: (h, o, cb) => { bodyRef.html = h; cb({ status: "s" }); },
            setSelectedDataAsync: (t, o, cb) => { bodyRef.html = bodyRef.html.replace("<body>", "<body>" + t); cb({ status: "s" }); }
          },
          to: { getAsync: (cb) => cb({ status: "s", value: [{ displayName: "Jo Bloggs", emailAddress: "jo@x.com" }] }) },
          subject: { getAsync: (cb) => cb({ status: "s", value: "RE: loan" }) },
          sessionData: {
            getAsync: (k, cb) => cb(k in session ? { status: "s", value: session[k] } : { status: "f" }),
            setAsync: (k, v, cb) => { session[k] = v; cb({ status: "s" }); },
            removeAsync: (k, cb) => { delete session[k]; cb({ status: "s" }); }
          }
        }
      }
    }
  }, extra || {});
}

async function outlookTests() {
  const html = fs.readFileSync(path.join(DIST, "outlook-addin/taskpane.html"), "utf8").replace(/<script[^>]*><\/script>/g, "");
  const w = new JSDOM(html, { runScripts: "outside-only", url: "https://addin.test/taskpane.html" }).window;
  const bodyRef = {
    html: "<html><body><p>hope your well . let know</p><div id=\"divRplyFwdMsg\"><p>From: Jo</p></div><p>Can you do £300k?</p></body></html>",
    text() { return "hope your well . let know\n\nFrom: Jo Bloggs\nSent: Monday\nSubject: loan\nCan you do £300k?"; }
  };
  /* Version 1 settings: the key must carry over. */
  const store = { provider: "gemini", geminiKey: "AIza-old" };
  const session = {};
  let fetches = [];
  w.fetch = async (u, o) => {
    fetches.push({ u, b: JSON.parse(o.body) });
    const t = JSON.stringify(JSON.parse(o.body));
    const ans = t.includes("draft a reply") ? { text: "Hi [NAME1],\nYes.", notes: [] } : t.includes("You translate") ? { text: "תודה", notes: [] } : t.includes("You turn spoken") ? { text: "Clean text.", notes: [] } : { edits: [], flags: [] };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(ans) }] } }] }) };
  };
  w.Office = fakeOffice(store, bodyRef, session);
  for (const f of ["core", "rules", "redact", "prompts", "providers", "tasks", "speech", "dictate"]) w.eval(fs.readFileSync(path.join(DIST, "outlook-addin/shared", f + ".js"), "utf8"));
  w.eval(fs.readFileSync(path.join(DIST, "outlook-addin/taskpane.js"), "utf8"));
  await sleep(1800);
  eq(w.document.getElementById("providerName").textContent, "Google Gemini", "outlook: old settings carried over");
  eq(w.document.getElementById("autoStatus").textContent.includes("3 possible mistakes"), true, "outlook: free check while writing");
  eq(fetches.length, 0, "outlook: free check used no AI");
  w.document.getElementById("applyBtn").click();
  await sleep(40);
  eq(bodyRef.html.includes("hope you're well. Let know"), true, "outlook: apply free fixes");
  eq(bodyRef.html.includes("Can you do £300k?"), true, "outlook: thread kept");
  w.document.querySelector('[data-tab="reply"]').click();
  await sleep(30);
  eq(w.document.getElementById("replyEmail").value.includes("Can you do £300k?"), true, "outlook: reply email filled from thread");
  w.document.getElementById("replyBtn").click();
  await sleep(60);
  const sentText = JSON.stringify(fetches[fetches.length - 1].b);
  eq(/Jo Bloggs|300k|jo@x.com/.test(sentText), false, "outlook: reply hides private details");
  eq(w.document.querySelector("#replyResult textarea").value, "Hi Jo Bloggs,\nYes.", "outlook: reply restored");
  w.document.querySelector("#replyResult [data-use]").click();
  await sleep(40);
  eq(bodyRef.html.includes("Hi Jo Bloggs,") && bodyRef.html.includes("Can you do £300k?"), true, "outlook: reply put in, thread kept");
  w.document.querySelector('[data-tab="quick"]').click();
  await sleep(10);
  w.document.querySelector(".qr").click();
  eq(bodyRef.html.includes("Received, thanks."), true, "outlook: quick reply inserted");

  w.document.querySelector('[data-tab="translate"]').click();
  await sleep(20);
  eq(w.document.getElementById("transEmail").value.includes("Can you do £300k?"), true, "outlook: received email filled for translation");
  w.document.getElementById("transMine").click();
  await sleep(60);
  w.document.querySelector("#transMineResult [data-both]").click();
  await sleep(40);
  eq([/dir="rtl"[^>]*>תודה/.test(bodyRef.html), bodyRef.html.includes("Hi Jo Bloggs,"), bodyRef.html.includes("Can you do £300k?")], [true, true, true], "outlook: both languages, thread kept");
  w.document.getElementById("transTheirs").click();
  await sleep(60);
  eq(w.document.querySelector("#transTheirsResult .read").textContent, "תודה", "outlook: received email translated");

  /* Dictation: off, then the microphone is blocked, then the separate window */
  w.document.querySelector('[data-tab="dictate"]').click();
  await sleep(10);
  eq(w.document.getElementById("dictateBox").textContent.includes("Dictation is off"), true, "outlook: dictation off for new users");
  w.document.getElementById("settingsBtn").click();
  const sp = w.document.getElementById("speechProvider");
  sp.value = "gemini"; sp.dispatchEvent(new w.Event("change"));
  eq([w.document.getElementById("speechWarn").hidden, w.document.getElementById("speechKey").value], [false, "AIza-old"], "outlook: warning and the same key");
  eq(w.eval("Proofreader.testConfig = async () => true"), w.Proofreader.testConfig, "outlook: (test stub)");
  w.document.getElementById("saveBtn").click();
  await sleep(1000);
  w.document.querySelector('[data-tab="dictate"]').click();
  eq(w.document.querySelector("#dictateBox [data-rec]"), null, "outlook: no microphone before the warning");
  w.document.querySelector("#dictateBox [data-agree]").click();
  await sleep(20);
  eq(JSON.parse(store.settings).speechConsent.startsWith("gemini"), true, "outlook: the yes is saved");
  let opened, toChild = [], onMsg, closed = false;
  w.Office.context.ui = { displayDialogAsync: (u, o, cb) => { opened = u; cb({ status: "s", value: { addEventHandler: (t, f) => { onMsg = f; }, messageChild: (m) => toChild.push(JSON.parse(m)), close: () => { closed = true; } } }); } };
  w.document.querySelector("#dictateBox [data-rec]").click();
  await sleep(20);
  w.document.querySelector("#dictateBox [data-win]").click();
  eq([opened.endsWith("dictate.html"), /AIza/.test(opened)], [true, false], "outlook: window opens, no key in its address");
  onMsg({ message: JSON.stringify({ type: "ready" }) });
  eq([toChild[0].type, toChild[0].settings.speechProvider], ["settings", "gemini"], "outlook: the window gets the settings");
  onMsg({ message: JSON.stringify({ type: "save", changes: { provider: "evil", keys: {}, speechLang: "he" } }) });
  await sleep(10);
  const saved = JSON.parse(store.settings);
  eq([saved.provider, saved.speechLang, saved.keys.gemini], ["gemini", "he", "AIza-old"], "outlook: the window can change only two small settings");
  onMsg({ message: JSON.stringify({ type: "text", text: "Dictated words." }) });
  await sleep(20);
  eq([bodyRef.html.includes("Dictated words."), closed], [true, true], "outlook: dictated text goes in the email and the window closes");
}

async function sendTests() {
  async function runSend(store, session, fetchImpl, text) {
    let assoc;
    const bodyRef = { html: "", text: () => text };
    const ctx = { console, Promise, JSON, setTimeout, Set, Object, fetch: fetchImpl };
    ctx.Office = fakeOffice(store, bodyRef, session, { actions: { associate: (n, f) => { assoc = f; } } });
    ctx.globalThis = ctx; ctx.self = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(DIST, "outlook-addin/launchevent.js"), "utf8"), ctx);
    return new Promise((res) => assoc({ completed: (o) => res(o) }));
  }
  const noFetch = async () => { throw new Error("no AI expected"); };
  let o = await runSend({ settings: JSON.stringify({ provider: "rules" }) }, {}, noFetch, "hope your well .");
  eq([o.allowEvent, /possible mistake/.test(o.errorMessage), o.cancelLabel], [false, true, "Fix"], "send: free rules stop the email");
  o = await runSend({ settings: JSON.stringify({ provider: "rules" }) }, {}, noFetch, "All good, thanks.\n\nKind regards");
  eq(o.allowEvent, true, "send: clean email goes");
  const sess = {};
  o = await runSend({ settings: JSON.stringify({ provider: "openai", keys: { openai: "sk" } }) }, sess,
    async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '{"edits":[],"flags":[]}' } }] }) }), "All good, thanks.");
  eq([o.allowEvent, sess.prOk], [true, "All good, thanks."], "send: AI clean, remembered");
  o = await runSend({ settings: JSON.stringify({ provider: "openai", keys: { openai: "sk" } }) }, {}, async () => { throw new Error("down"); }, "All good, thanks.");
  eq(o.allowEvent, true, "send: AI down never blocks");
  o = await runSend({ apiKey: "sk-ant-old" }, { prOk: "hi there" }, noFetch, "hi there");
  eq(o.allowEvent, true, "send: old settings + already checked");
}

(async () => {
  await chromeTests();
  await outlookTests();
  await sendTests();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})();
