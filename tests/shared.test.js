const { JSDOM } = require('jsdom'); const fs=require('fs');
const w = new JSDOM('<!doctype html><body></body>',{runScripts:'outside-only'}).window;
for (const f of ['core','rules','redact','prompts','providers','tasks']) w.eval(fs.readFileSync(''+__dirname+'/../shared/'+f+'.js','utf8'));
const AP=w.Proofreader; let fails=0;
const eq=(a,b,n)=>{ if(JSON.stringify(a)!==JSON.stringify(b)){fails++;console.log('FAIL',n,'\n got:',JSON.stringify(a),'\n exp:',JSON.stringify(b))} else console.log('ok',n)};
const fix = t => AP.applyToString(t, AP.locateEdits(t, AP.localCheck(t)));
AP.prepare({});
eq(fix("hope your well . i will send it tommorow, are you ready ?"), "hope you're well. I will send it tomorrow, are you ready?", 'rules basic');
eq(fix("I cant do it.. dont worry"), "I can't do it. Don't worry", 'apostrophes + double stop + capital');
eq(fix("its a update for the the client"), "its an update for the client", 'a/an + doubled (its left alone)');
eq(fix("Thanks,see https://x.com/a?b ok . email me@x.co.uk ?"), "Thanks, see https://x.com/a?b ok. Email me@x.co.uk?", 'links protected');
eq(fix("i'm here. i've done it"), "I'm here. I've done it", "i'm");
eq(fix("e.g. this and no. 5 works... yes"), "e.g. this and no. 5 works... yes", 'no false fixes');
AP.prepare({typos:"Bakr Street -> Baker Street", keep:"organize"});
eq(fix("Bakr Street, organize it"), "Baker Street, organize it", 'user typos + keep');
// redaction
const r = AP.redact(["Hi Sarah,\nThe loan of £250,000 on 12 Elm Road SS0 8AQ completes 12/03/2027. Call 07123 456789 or sarah@x.com. Rate 5.5%. Kind regards Sam"], ["Tom Jones"]);
console.log('  redacted:', r.texts[0].replace(/\n/g,' | '));
eq(/Sarah|250,000|Elm Road|SS0 8AQ|12\/03\/2027|07123|sarah@|5\.5%|Sam/.test(r.texts[0]), false, 'all private details hidden');
eq(AP.restore(r.texts[0], r.map), "Hi Sarah,\nThe loan of £250,000 on 12 Elm Road SS0 8AQ completes 12/03/2027. Call 07123 456789 or sarah@x.com. Rate 5.5%. Kind regards Sam", 'restore');
eq(AP.unknownLabels("[NAME1] [NAME9]", r.map), ["[NAME9]"], 'unknown labels');
// thread
eq(AP.threadOf("my reply\n\nFrom: Bob\nSent: Mon\nSubject: x\nhello ?"), "From: Bob\nSent: Mon\nSubject: x\nhello ?", 'threadOf');
AP.setSignatureStarts(["Sam Smith"]);
eq(AP.plainForCheck("hi\nKind regards,\nSam Smith – Director\nTel 01"), "hi\nKind regards,", 'signature cut');
(async()=>{
  const S = AP.prepare({provider:'openai', keys:{openai:'sk-x'}, profile:'Short. No greetings.'});
  let seen;
  w.fetch = async(u,o)=>{ seen={u,b:JSON.parse(o.body),h:o.headers}; return {ok:true,json:async()=>({choices:[{message:{content:'```json\n{"edits":[{"find":"let know","replace":"let me know","was":"let know","now":"let me know","type":"missing word"}],"flags":["f1"]}\n```'}}]})}; };
  const p = await AP.proofread(S, "paid let know ?", "light");
  eq(seen.u, 'https://api.openai.com/v1/chat/completions', 'openai url');
  eq([!!seen.b.response_format, seen.b.temperature, seen.b.max_completion_tokens, seen.h.authorization], [true, undefined, 6000, 'Bearer sk-x'], 'openai body');
  eq(seen.b.messages[0].content.includes('Short. No greetings.'), true, 'profile in prompt');
  eq(AP.applyToString("paid let know ?", AP.locateEdits("paid let know ?", p.edits)), "paid let me know?", 'merge rules + ai');
  eq(p.flags, ["f1"], 'flags');
  // AI error falls back to rules
  w.fetch = async()=>({ok:false,status:401,json:async()=>({error:{message:'Incorrect API key'}})});
  const p2 = await AP.proofread(S, "ok ?", "light");
  eq([p2.edits.length, /not correct/.test(p2.aiError)], [1, true], 'ai error -> rules + message');
  // gemini schema + reply with redaction
  const G = AP.prepare({provider:'gemini', keys:{gemini:'AIza'}});
  w.fetch = async(u,o)=>{ seen={u,b:JSON.parse(o.body)}; const t=seen.b.contents[0].parts[0].text;
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({text:"Hi [NAME1],\nYes, [AMOUNT1] is fine for [DATE1].\nSam", notes:["check [NAME1]"]})}]}}]})}; };
  const d = await AP.draftReply(G, {email:"Hi Sam, can we do £300k on 5 May? Thanks, Sarah", notes:"yes", from:"Sarah Smith", style:"clearer"});
  const sent = seen.b.contents[0].parts[0].text;
  eq([/Sarah|300k|5 May/.test(sent), seen.b.generationConfig.responseSchema.type], [false, 'OBJECT'], 'gemini reply hides details');
  eq(d.text, "Hi Sarah,\nYes, £300k is fine for 5 May.\nSam", 'reply restored');
  // anthropic rewrite, local provider no redaction (ollama)
  const O = AP.prepare({provider:'ollama'});
  w.fetch = async(u,o)=>{ seen={u,b:JSON.parse(o.body)}; return {ok:true,json:async()=>({choices:[{message:{content:'{"text":"Paid. Let me know.","notes":[]}'}}]})}; };
  const rw = await AP.rewriteText(O, "paid let know Sarah £5", "clearer");
  eq([seen.u, seen.b.messages[1].content.includes('Sarah £5'), rw.text], ['http://localhost:11434/v1/chat/completions', true, 'Paid. Let me know.'], 'ollama local, no hiding');
  const A = AP.prepare({provider:'anthropic', keys:{anthropic:'sk-ant'}});
  w.fetch = async(u,o)=>{ seen={u,b:JSON.parse(o.body)}; return {ok:true,json:async()=>({content:[{type:'tool_use',input:{ok:true}}]})}; };
  await AP.testConfig(AP.activeConfig(A));
  eq([seen.b.model, seen.b.tool_choice.name], ['claude-sonnet-5-5','answer'], 'anthropic test');
  // rules provider for rewrite
  try { await AP.rewriteText(AP.prepare({}), "x", "clearer"); eq(1,0,'should fail'); } catch(e){ eq(/Choose an AI/.test(e.message), true, 'rules-only rewrite message'); }
  console.log(fails? fails+' FAILED':'ALL PASSED');
})();
