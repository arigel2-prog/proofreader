/* Tests for Hebrew, translation and dictation. All names and details are made up. Run: node tests/language.test.js */
const { JSDOM } = require('jsdom'); const fs = require('fs');
const w = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' }).window;
for (const f of ['core','rules','redact','prompts','providers','tasks','speech']) w.eval(fs.readFileSync(__dirname + '/../shared/' + f + '.js', 'utf8'));
const AP = w.Proofreader; let fails = 0;
const eq = (a, b, n) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log('FAIL', n, '\n got:', JSON.stringify(a), '\n exp:', JSON.stringify(b)); } else console.log('ok', n); };
const rejects = async (p, re, n) => { try { await p; eq('no error', String(re), n); } catch (e) { eq(re.test(e.message), true, n + ' (' + e.message + ')'); } };

/* Direction */
eq(AP.dirOf('היי John, מה שלומך היום'), 'rtl', 'Hebrew line with an English name');
eq(AP.dirOf('See you after שבת then'), 'ltr', 'English line with a Hebrew word');
eq([AP.isHebrew('From: Dana Example <dana@example.com>\nSent: Monday 4 May 2027\nSubject: Documents\nשלום'), AP.isHebrew('From: דנה\nHello there')], [true, false], 'header lines do not count for the language');
eq(AP.dirOf('12345'), 'ltr', 'numbers only');

/* Hebrew privacy filter */
const he = 'היי שרה,\nקיבלתי מדוד כהן את המסמך. נא להעביר לשרה 300,000 ש"ח עד 5 במאי 2027.\nהכתובת: רחוב הרצל 12. טלפון 052-1234567.\nתודה,\nיוסי לוי';
let r = AP.redact([he], ['דוד כהן']);
console.log('  redacted:', r.texts[0].replace(/\n/g, ' | '));
eq(/שרה|דוד|כהן|300,000|במאי|הרצל|052|יוסי|לוי/.test(r.texts[0]), false, 'Hebrew details hidden');
eq(r.texts[0].includes('ל[NAME'), true, 'small joined word stays outside the label');
eq(AP.restore(r.texts[0], r.map), he, 'Hebrew restore gives the same text');
r = AP.redact(['תודה על העזרה. שלום לכולם, אני אגיע. תודה מראש.'], []);
eq(Object.keys(r.map).length, 0, 'ordinary Hebrew words are not hidden');
r = AP.redact(['לכבוד ד"ר גולן רציתי לעדכן'], []);
eq(/גולן/.test(r.texts[0]), false, 'name after a title hidden');
r = AP.redact(['Hi Sarah, tell דנה that it is ok'], ['דנה']);
eq(/Sarah|דנה/.test(r.texts[0]), false, 'mixed names hidden');

/* Hidden dates and amounts change language on the computer */
eq(AP.localize('[DATE1]', '5 במאי 2027', 'en'), '5 May 2027', 'date to English');
eq(AP.localize('[DATE1]', '5th May 2027', 'he'), '5 במאי 2027', 'date to Hebrew');
eq(AP.localize('[DATE1]', '12 Mar', 'he'), '12 במרץ', 'short month to Hebrew');
eq(AP.localize('[DATE1]', '12/03/2027', 'he'), '12/03/2027', 'number date unchanged');
eq(AP.localize('[AMOUNT1]', '300,000 ש"ח', 'en'), '300,000 ₪', 'shekels to English');
eq(AP.localize('[AMOUNT1]', '300 אלף', 'en'), '300 thousand', 'thousand to English');

/* Right-to-left email HTML */
const outlook = '<html><body><p class="MsoNormal">Please send it.</p><p><a name="_MailAutoSig">Kind regards</a></p><div id="divRplyFwdMsg"></div><p>old email</p></body></html>';
let d = new w.DOMParser().parseFromString(AP.replaceAllHtml(outlook, 'Please send it.\n\nנא לשלוח את זה.').html, 'text/html');
let ps = [...d.querySelectorAll('p.MsoNormal')];
eq(ps.map(p => p.getAttribute('dir') + ':' + p.textContent), ['ltr:Please send it.', 'ltr:', 'rtl:נא לשלוח את זה.'], 'both languages, each with its direction');
eq(ps[2].style.textAlign, 'right', 'Hebrew aligned right');
eq(d.body.textContent.includes('Kind regards') && d.body.textContent.includes('old email'), true, 'signature and thread kept');
const again = AP.replaceAllHtml('<body><p dir="rtl" style="text-align:right">שלום</p></body>', 'Hello').html;
d = new w.DOMParser().parseFromString(again, 'text/html');
eq([d.querySelector('p').getAttribute('dir'), d.querySelectorAll('p').length, d.querySelector('p').textContent], ['ltr', 1, 'Hello'], 'Hebrew back to English resets direction');
eq(AP.textToHtml('<b>שלום</b>').includes('<b>'), false, 'text is escaped');

(async () => {
  let sent; const answer = (o) => { w.fetch = async (u, i) => { sent = { u, i, b: typeof i.body === 'string' ? JSON.parse(i.body) : i.body }; return { ok: true, status: 200, json: async () => o }; }; };
  const gem = (o) => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });

  /* Translate */
  const G = AP.prepare({ provider: 'gemini', keys: { gemini: 'k' } });
  answer(gem({ text: 'Hi [NAME1],\nPlease pay [AMOUNT1] by [DATE1].', notes: [] }));
  let t = await AP.translateText(G, 'היי שרה,\nנא לשלם 300 אלף עד 5 במאי.', 'en');
  eq(/שרה|300|במאי/.test(JSON.stringify(sent.b.contents)), false, 'translation hides details from the AI');
  eq(t.text, 'Hi שרה,\nPlease pay 300 thousand by 5 May.', 'translation with real details');
  eq(t.notes.length, 1, 'warns that a name stays in Hebrew letters');
  await rejects(AP.translateText(AP.prepare({}), 'hi', 'he'), /needs|Choose an AI/i, 'no AI chosen');
  await rejects(AP.translateText(AP.prepare({ provider: 'gemini', keys: { gemini: 'k' }, translateWith: 'chrome' }), 'hi', 'he'), /only in the Chrome extension/, 'private translation never falls back to a cloud AI');
  AP.chromeTranslate = async (x, from, to) => from + '>' + to;
  eq((await AP.translateText(AP.prepare({ translateWith: 'chrome' }), 'hi', 'he')).text, 'en>he', 'private translation direction');
  eq(AP.bothLanguages('Hello\n', 'שלום'), 'Hello\n\nשלום', 'both languages text');

  /* Reply in the sender's language */
  answer(gem({ text: 'היי [NAME1],\nכן, עד [DATE1].', notes: [] }));
  t = await AP.draftReply(G, { email: 'Hi Aviv, can you do 5 May 2027? Thanks, Dana', notes: 'yes', lang: 'he' });
  eq(JSON.stringify(sent.b.contents).includes('Write the reply in: Hebrew'), true, 'reply language sent');
  eq(t.text.includes('5 במאי 2027'), true, 'hidden date in the reply language');

  /* Speech services */
  const wav = AP.encodeWav(new Float32Array(1600).fill(0.2), 16000);
  eq(wav.size, 44 + 3200, 'WAV size');
  answer(gem('um hello שלום'));
  let S = AP.prepare({ speechProvider: 'gemini', keys: { gemini: 'k' }, keep: 'Chazak, Secret Client', hideWords: 'Secret Client' });
  eq(await AP.transcribe(S, wav, 'auto'), 'um hello שלום', 'Gemini transcript');
  eq(sent.b.generationConfig.audioTranscriptionConfig, { languageCodes: ['en-GB', 'he-IL'], customVocabulary: ['Chazak'] }, 'Gemini languages and terms, hidden words left out');
  eq(sent.b.contents[0].parts[0].inlineData.data.startsWith('UklGR'), true, 'Gemini gets a WAV');
  answer({ text: 'hello' });
  S = AP.prepare({ speechProvider: 'openai', keys: { openai: 'o', groq: 'g' }, keep: 'Chazak' });
  await AP.transcribe(S, wav, 'auto');
  eq([sent.u, sent.b.get('model'), sent.b.getAll('languages[]'), sent.i.headers.authorization], ['https://api.openai.com/v1/audio/transcriptions', 'gpt-transcribe', ['en', 'he'], 'Bearer o'], 'OpenAI request');
  S.speechProvider = 'groq'; await AP.transcribe(S, wav, 'he');
  eq([sent.b.get('model'), sent.b.get('language'), sent.i.headers.authorization], ['whisper-large-v3', 'he', 'Bearer g'], 'Groq request');
  await rejects(AP.transcribe(AP.prepare({}), wav, 'en'), /off/, 'dictation is off for new users');
  await rejects(AP.transcribe(AP.prepare({ speechProvider: 'openai' }), wav, 'en'), /No API key/, 'missing key');
  w.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'bad' } }) });
  await rejects(AP.transcribe(S, wav, 'en'), /not correct/, 'wrong key');
  eq([AP.speechConfig(AP.prepare({ speechProvider: 'own' })).local, AP.speechConfig(AP.prepare({ speechProvider: 'own', speechBase: 'https://x.com/v1' })).local, AP.speechConfig(AP.prepare({ speechProvider: 'own', speechBase: 'https://localhost.evil.com/v1' })).local], [true, false, false], 'only this computer counts as private');
  const OLD = ['whisper-1', 'gpt-4o-transcribe', 'gpt-4o-mini-transcribe'];
  eq(AP.SPEECH.some(p => (p.models || []).some(m => OLD.includes(m))), false, 'no models that will shut down');

  /* Clean up */
  answer(gem({ text: 'Can you send it to [NAME1] on Tuesday?', notes: [] }));
  t = await AP.cleanDictation(G, 'um can you send it to uh on Monday no Tuesday, thanks Sarah');
  eq(/Sarah/.test(JSON.stringify(sent.b.contents)), false, 'clean-up hides names');
  eq((await AP.cleanDictation(AP.prepare({}), 'um i cant come uh tommorow')).text, "I can't come tomorrow", 'basic clean-up with no AI');
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
