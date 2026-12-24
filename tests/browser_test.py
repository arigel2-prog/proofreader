"""Tests the built Chrome extension in a real Chromium, with a fake AI service.
Run: npm run build && python3 tests/browser_test.py [path to Chrome]
MIT licence. """
import json, threading, time, shutil, sys, os, tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP=tempfile.mkdtemp()
EXT=TMP+'/ext'
shutil.rmtree(EXT,ignore_errors=True); shutil.copytree(ROOT+'/dist/chrome-extension',EXT)
# test copy only: open shadow root so that the test can look inside the panel
mm=json.load(open(EXT+'/manifest.json')); mm['content_scripts'][0]['matches'].append('http://127.0.0.1/*'); json.dump(mm,open(EXT+'/manifest.json','w')); p=EXT+'/content.js'; s=open(p).read(); assert 'mode: "closed"' in s; open(p,'w').write(s.replace('mode: "closed"','mode: "open"'))
reqs=[]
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
        b=PAGE.encode(); self.send_response(200); self.send_header('content-type','text/html'); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        r=json.loads(self.rfile.read(int(self.headers['content-length']))); reqs.append(r); t=r['messages'][0]['content']+r['messages'][1]['content']
        if '"ok"' in t: a={'ok':True}
        elif 'You draft a reply' in t: a={'text':'Hi [NAME1],\nYes, [AMOUNT1] works by [DATE1].','notes':[]}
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
        args=['--headless=new','--no-sandbox',f'--disable-extensions-except={EXT}',f'--load-extension={EXT}','--disable-features=DisableLoadExtensionCommandLineSwitch','--no-proxy-server'])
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
    ok(not errs,'no page errors',errs); ctx.close()
print('RESULT:', 'ALL PASSED' if not fails else str(len(fails))+' FAILED: '+'; '.join(fails))
sys.exit(1 if fails else 0)
