"""Tests the built Chrome extension in a real Chromium, with a fake AI service.
Run: npm run build && python3 tests/browser_test.py [path to Chrome]
MIT licence. """
import json, threading, time, shutil, sys, os, tempfile, mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP=tempfile.mkdtemp()
EXT=TMP+'/ext'
shutil.rmtree(EXT,ignore_errors=True); shutil.copytree(ROOT+'/dist/chrome-extension',EXT)
# test copy only: open shadow root so that the test can look inside the panel
mm=json.load(open(EXT+'/manifest.json')); mm['content_scripts'][0]['matches'].append('http://127.0.0.1/*'); json.dump(mm,open(EXT+'/manifest.json','w')); p=EXT+'/content.js'; s=open(p).read(); assert 'mode: "closed"' in s; open(p,'w').write(s.replace('mode: "closed"','mode: "open"'))
reqs=[]; speech=[]
PAGE='''<!doctype html><meta charset=utf-8><title>mail</title>
<span class="gD" name="Jo Bloggs">Jo</span>
<div class="a3s">Hi Sam, can you do £300,000 by 5 May 2027? Call 07123 456789. Thanks, Jo</div>
<div id=ed contenteditable=true style="border:1px solid;width:700px;height:200px"></div>
<textarea id=ta style="width:500px;height:120px"></textarea>'''
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def _cors(self):
        for k,v in {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}.items(): self.send_header(k,v)
    def do_OPTIONS(self): self.send_response(204); self._cors(); self.end_headers()
    def do_GET(self):
        if self.path.startswith('/addin/'):
            f=ROOT+'/dist/outlook-addin/'+self.path[7:].split('?')[0]
            if not os.path.isfile(f): self.send_response(404); self.end_headers(); return
            b=open(f,'rb').read(); self.send_response(200); self.send_header('content-type',mimetypes.guess_type(f)[0] or 'text/plain'); self.end_headers(); self.wfile.write(b); return
        b=PAGE.encode(); self.send_response(200); self.send_header('content-type','text/html'); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        raw=self.rfile.read(int(self.headers['content-length']))
        if self.path.endswith('/audio/transcriptions'):
            speech.append(raw); b=json.dumps({'text':'um thanks Sarah send it to uh the bank שלום'}).encode()
            self.send_response(200); self._cors(); self.send_header('content-type','application/json'); self.end_headers(); self.wfile.write(b); return
        r=json.loads(raw); reqs.append(r); t=r['messages'][0]['content']+r['messages'][1]['content']
        if '"ok"' in t: a={'ok':True}
        elif 'You draft a reply' in t: a={'text':'Hi [NAME1],\nYes, [AMOUNT1] works by [DATE1].','notes':[]}
        elif 'You translate' in t:
            he='into: Hebrew' in t; a={'text':'[AMOUNT1] עד [DATE1].\nתודה' if he else 'Hi [NAME1],\nPlease pay [AMOUNT1] by [DATE1].','notes':[]}
        elif 'You turn spoken words' in t: a={'text':'Thanks [NAME1], send it to the bank.\nשלום','notes':[]}
        elif 'You reword' in t: a={'text':'Paid. Let me know.\nThanks','notes':['clearer']}
        else: a={'edits':[{'find':'let know','replace':'let me know','was':'let know','now':'let me know','type':'missing word'}],'flags':[]}
        b=json.dumps({'choices':[{'message':{'content':json.dumps(a)}}]}).encode()
        self.send_response(200); self._cors(); self.send_header('content-type','application/json'); self.end_headers(); self.wfile.write(b)
srv=ThreadingHTTPServer(('127.0.0.1',8765),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
fails=[]
def ok(c,n,extra=''):
    print(('PASS ' if c else 'FAIL ')+n+('' if c else '  -> '+repr(extra)));  fails.append(n) if not c else None
with sync_playwright() as pw:
    ud=TMP+'/profile'
    exe=sys.argv[1] if len(sys.argv)>1 else pw.chromium.executable_path
    ctx=pw.chromium.launch_persistent_context(ud,executable_path=exe,headless=False,ignore_default_args=['--disable-extensions'],
        args=['--headless=new','--no-sandbox',f'--disable-extensions-except={EXT}',f'--load-extension={EXT}','--disable-features=DisableLoadExtensionCommandLineSwitch','--no-proxy-server','--host-resolver-rules=MAP speech.test 127.0.0.1','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    t=time.time()
    while not ctx.service_workers and time.time()-t<12: time.sleep(.3); 
    if not ctx.service_workers: print('EXTENSION NOT LOADED'); sys.exit(3)
    sw=ctx.service_workers[0]; eid=sw.url.split('/')[2]; ok(True,'extension loads in real Chrome')
    opt=ctx.new_page(); errs=[]; opt.on('pageerror',lambda e:errs.append(str(e)))
    opt.goto(f'chrome-extension://{eid}/options.html'); opt.wait_for_timeout(500)
    ok(opt.locator('#provider option').count()==11,'settings page lists 11 AI choices',opt.locator('#provider option').count())
    ok(opt.locator('#provider').input_value()=='rules','a new user starts with the free check')
    ok(not opt.locator('#keyBox').is_visible(),'key box hidden for the free check')
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto('http://127.0.0.1:8765/')
    btn=pg.locator('proofreader-ui .btn'); panel=pg.locator('proofreader-ui .panel')
    pg.click('#ed'); pg.keyboard.type('hope your well . i will send it tommorow , let know ?'); pg.wait_for_timeout(1200)
    ok(btn.is_visible(),'Proofread button shows'); n=pg.locator('proofreader-ui .count').inner_text(); ok(n.isdigit() and int(n)>=4,'free count on button',n)
    btn.click(); pg.wait_for_timeout(500); ok(len(reqs)==0,'free check sends nothing to any AI')
    pg.locator('proofreader-ui [data-apply]').click(); pg.wait_for_timeout(300)
    txt=pg.locator('#ed').inner_text(); print('   text:',txt); ok("you're well. I will send it tomorrow" in txt,'free fixes applied',txt)
    pg.click('#ed'); 
    for _ in range(12): pg.keyboard.press('Control+z')
    u=pg.locator('#ed').inner_text(); ok('your well' in u or u.strip()=='' ,'Ctrl+Z undoes the changes',u)
    # settings: custom provider
    opt.bring_to_front(); opt.select_option('#provider','custom'); opt.fill('#baseUrl','http://127.0.0.1:8765/v1'); opt.fill('#model','test-model'); opt.fill('#profile','Short emails.'); opt.click('#test')
    opt.wait_for_timeout(1500); st=opt.locator('#status').inner_text(); ok('works' in st,'settings: save and test',st)
    pg.bring_to_front(); reqs.clear()
    pg.locator('#ed').evaluate("e=>e.innerHTML=''"); pg.click('#ed'); pg.keyboard.type('Paid, let know'); pg.wait_for_timeout(900)
    btn.click(); pg.wait_for_timeout(1200); ok(pg.locator('proofreader-ui .tag.ai').count()==1,'AI check result shows',panel.inner_text())
    ok('Short emails.' in reqs[0]['messages'][0]['content'],'my style reaches the AI')
    pg.locator('proofreader-ui [data-apply]').click(); pg.wait_for_timeout(300); ok(pg.locator('#ed').inner_text().strip()=='Paid, let me know','AI fix applied',pg.locator('#ed').inner_text())
    pg.locator('proofreader-ui [data-tab=rewrite]').click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-style=clearer]').click(); pg.wait_for_timeout(900)
    pg.locator('proofreader-ui [data-use]').click(); pg.wait_for_timeout(300); r=pg.locator('#ed').inner_text(); ok('Paid. Let me know.' in r and 'Thanks' in r,'Rewrite replaces the text',r)
    pg.locator('#ed').evaluate("e=>e.innerHTML=''"); pg.click('#ed'); reqs.clear()
    btn.click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-tab=reply]').click(); pg.wait_for_timeout(400)
    pg.locator('proofreader-ui [data-notes]').fill('yes'); ok(pg.locator('proofreader-ui [data-notes]').input_value()=='yes','can type notes in the panel')
    ok(btn.is_visible() or panel.is_visible(),'panel stays open while typing notes')
    pg.locator('proofreader-ui [data-draft]').click(); pg.wait_for_timeout(1000)
    sent=json.dumps(reqs,ensure_ascii=False); body=reqs[0]['messages'][1]['content'] if reqs else ''
    ok(reqs and not any(x in body for x in ['300,000','07123','5 May','Jo Bloggs']),'Reply hides name, amount, date and phone',body)
    print('   sent email:',body.split('<email>')[-1][:160].replace('\n',' '))
    out=pg.locator('proofreader-ui [data-out]').input_value(); print('   draft:',out.replace('\n',' | ')); ok('[' not in out and '£300,000' in out,'real details are put back',out)
    pg.locator('proofreader-ui [data-use]').click(); pg.wait_for_timeout(300); ok('£300,000 works' in pg.locator('#ed').inner_text(),'draft goes in the empty email box',pg.locator('#ed').inner_text())
    btn.click(); pg.wait_for_timeout(600); pg.locator('proofreader-ui [data-tab=quick]').click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui .qr').first.click(); pg.wait_for_timeout(200)
    ok('Received, thanks.' in pg.locator('#ed').inner_text(),'quick reply inserted',pg.locator('#ed').inner_text())
    ok(pg.locator('proofreader-ui .gear').is_visible(),'Settings button shows in the panel')
    pg2=ctx.new_page(); pg2.goto('http://localhost:8765/'); pg2.click('#ed'); pg2.keyboard.type('are you ready ?'); pg2.wait_for_timeout(1000)
    ok(pg2.locator('proofreader-ui').count()==0,'nothing runs on other sites by itself'); pg2.close(); pg.bring_to_front()
    pg.locator('proofreader-ui .x').click(); pg.click('#ta'); pg.keyboard.type('i cant come .'); pg.wait_for_timeout(900); btn.click(); pg.wait_for_timeout(1000); pg.locator('proofreader-ui [data-apply]').click(); pg.wait_for_timeout(200)
    ok(pg.locator('#ta').input_value()=="I can't come.",'works in a plain text box',pg.locator('#ta').input_value())
    # translate: what I wrote, with both languages and the right direction
    pg.locator('#ed').evaluate("e=>e.innerHTML=''"); pg.click('#ed'); pg.keyboard.type('£300,000 by 5 May. Thanks'); pg.wait_for_timeout(300); reqs.clear()
    btn.click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-tab=translate]').click(); pg.wait_for_timeout(300)
    pg.locator('proofreader-ui [data-mine]').click(); pg.wait_for_timeout(900)
    out=pg.locator('proofreader-ui [data-out]').input_value(); ok('£300,000' in out and '5 במאי' in out,'my text in Hebrew, with the date changed too',out)
    tr=[q for q in reqs if 'You translate' in q['messages'][0]['content']]; ok(len(tr)==1 and '300,000' not in json.dumps(tr),'translation hides the amount from the AI')
    pg.locator('proofreader-ui [data-both]').click(); pg.wait_for_timeout(300)
    dirs=pg.locator('#ed [dir]').evaluate_all("l=>l.filter(x=>x.textContent.trim()).map(x=>{const r=document.createRange();r.selectNodeContents(x);const t=r.getBoundingClientRect(),b=x.getBoundingClientRect();return x.dir+':'+(t.left-b.left<b.right-t.right?'left':'right')+':'+x.textContent})")
    ok(len(dirs)==3 and dirs[0].startswith('ltr:left:£300,000') and dirs[2]=='rtl:right:תודה','both languages in one email, each in its direction',dirs)
    pg.keyboard.press('Control+z'); ok(pg.locator('#ed').inner_text().strip()=='£300,000 by 5 May. Thanks','Ctrl+Z brings my text back',pg.locator('#ed').inner_text())
    # translate: an email I received
    pg.locator('.a3s').evaluate("e=>e.textContent='היי שרה,\\nנא לשלם 300 אלף עד 5 במאי.'"); pg.click('#ed'); reqs.clear()
    btn.click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-tab=translate]').click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-theirs]').click(); pg.wait_for_timeout(900)
    out=pg.locator('proofreader-ui .read').inner_text(); ok('300 thousand by 5 May' in out,'received Hebrew email in English',out); ok('שרה' not in json.dumps([q for q in reqs if 'You translate' in q['messages'][0]['content']],ensure_ascii=False),'Hebrew name hidden from the AI')
    # dictation: off by default, then a cloud service with a warning
    pg.locator('proofreader-ui [data-tab=dictate]').click(); pg.wait_for_timeout(300); ok('Dictation is off' in panel.inner_text(),'dictation is off for new users',panel.inner_text())
    opt.bring_to_front(); opt.select_option('#speechProvider','own'); ok(not opt.locator('#speechWarn').is_visible(),'no warning for my own computer')
    opt.fill('#speechBase','http://speech.test:8765/v1'); opt.select_option('#speechProvider','gemini'); ok(opt.locator('#speechWarn').is_visible(),'settings warn about cloud speech')
    opt.select_option('#speechProvider','own'); opt.click('#save'); opt.wait_for_timeout(500)
    pg.bring_to_front(); pg.locator('#ed').evaluate("e=>e.innerHTML=''"); pg.click('#ed'); pg.keyboard.type('Hi. '); pg.wait_for_timeout(200)
    btn.click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-tab=dictate]').click(); pg.wait_for_timeout(300)
    with ctx.expect_page() as pi: pg.locator('proofreader-ui [data-open]').click()
    dw=pi.value; dw.on('pageerror',lambda e:errs.append(str(e))); dw.wait_for_timeout(700)
    ok('cannot hide names' in dw.locator('#box').inner_text() and dw.locator('[data-rec]').count()==0,'clear warning before the microphone opens',dw.locator('#box').inner_text())
    dw.click('[data-agree]'); dw.wait_for_timeout(400); dw.click('[data-rec]'); dw.wait_for_timeout(2500); ok('Listening' in dw.locator('[data-status]').inner_text(),'dictation listens',dw.locator('[data-status]').inner_text())
    ok(len(speech)==0,'no sound is sent while I speak'); reqs.clear(); dw.click('[data-rec]'); dw.wait_for_timeout(2500)
    ok(len(speech)==1 and b'RIFF' in speech[0] and b'WAVEfmt' in speech[0],'one WAV recording sent',len(speech))
    ok('Sarah' not in json.dumps(reqs[0]['messages'][1]),'spoken name hidden from the writing AI',reqs[0]['messages'][1])
    t=dw.locator('[data-text]').input_value(); ok(t=='Thanks Sarah, send it to the bank.\nשלום','clean text shown',t)
    dw.click('[data-use]'); pg.wait_for_timeout(700); r=pg.locator('#ed').inner_text(); ok(r.startswith('Hi.') and 'send it to the bank.' in r and 'שלום' in r,'dictated text goes to the cursor in the email',r)
    store=sw.evaluate("async()=>JSON.stringify(await chrome.storage.local.get(null))"); ok('RIFF' not in store and len(store)<6000,'no recording is saved',len(store))
    pg.wait_for_timeout(900); btn.click(); pg.wait_for_timeout(300); pg.locator('proofreader-ui [data-tab=dictate]').click(); pg.wait_for_timeout(300)
    with ctx.expect_page() as pi: pg.locator('proofreader-ui [data-open]').click()
    dw=pi.value; dw.wait_for_timeout(700); ok(dw.locator('[data-rec]').count()==1,'the warning needs one yes for each service'); dw.close()
    # the Outlook dictation window, with a fake Outlook around it
    of=ctx.new_page(); of.on('pageerror',lambda e:errs.append(str(e)))
    of.route('**/office.js',lambda r:r.fulfill(content_type='text/javascript',body='''window.sent=[];window.Office={EventType:{DialogParentMessageReceived:1},AsyncResultStatus:{},onReady:f=>setTimeout(f),context:{ui:{messageParent:m=>{const x=JSON.parse(m);sent.push(x);if(x.type=='ready')h({message:JSON.stringify({type:'settings',settings:{provider:'custom',baseUrls:{custom:'http://speech.test:8765/v1'},models:{custom:'m'},speechProvider:'own',speechBase:'http://speech.test:8765/v1'}})})},addHandlerAsync:(t,f,cb)=>{window.h=f;cb({})}}}}'''))
    of.goto('http://127.0.0.1:8765/addin/dictate.html'); of.wait_for_timeout(600); of.click('[data-agree]'); of.wait_for_timeout(200); of.click('[data-rec]'); of.wait_for_timeout(1800); of.click('[data-rec]'); of.wait_for_timeout(2500)
    ok('send it to the bank' in of.locator('[data-text]').input_value(),'Outlook window: dictation works'); of.click('[data-use]'); of.wait_for_timeout(200)
    ok(of.evaluate("sent.some(x=>x.type=='text'&&x.text.includes('Thanks Sarah'))"),'Outlook window: sends the text back',of.evaluate('sent')); of.close(); pg.bring_to_front()
    # a page script must never see an API key
    ok('sk-' not in pg.content(),'no key in the page')
    ok(not errs,'no page errors',errs); ctx.close()
print('RESULT:', 'ALL PASSED' if not fails else str(len(fails))+' FAILED: '+'; '.join(fails))
sys.exit(1 if fails else 0)
