from playwright.sync_api import sync_playwright
from uuid import uuid4
import os, json
base = os.getenv('BASE','http://127.0.0.1:4174') + '/?room=' + uuid4().hex
with sync_playwright() as p:
    browser=p.chromium.launch(proxy={'server':os.environ['HTTPS_PROXY'],'bypass':'localhost,127.0.0.1'} if os.getenv('HTTPS_PROXY') else None,executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
    a,b,h=[browser.new_page(viewport={'width':w,'height':v}) for w,v in [(390,844),(375,812),(1366,768)]]
    events=[]
    def capture(frame):
        if 'postgres_changes' not in str(frame):return
        msg=json.loads(frame)
        payload=msg[-1] if isinstance(msg,list) else msg.get('payload',{})
        data=payload.get('data',{}) if isinstance(payload,dict) else {}
        if isinstance(data,dict) and data.get('record'):
            events.append(data['record'])
    for page in (a,b,h):
        page.on('websocket',lambda ws:ws.on('framereceived',capture))
        page.set_default_timeout(45000)
        page.on('pageerror',lambda e: print(e))
        page.on('requestfailed',lambda r: print('failed',r.url.split('?')[0],r.failure))
        page.goto(base)
    h.screenshot(path='/tmp/host.png')
    for page in (a,b):
        page.wait_for_selector('.card:enabled')
        assert page.locator('.card').count()==2
    a.screenshot(path='/tmp/mobile.png')
    for win in (True,False):
        if os.getenv('CHECK_WS'):
            for page in (a,b,h): page.locator('#network.on').wait_for()
        for page in (a,b): page.wait_for_selector('.card:enabled')
        u,v=[[x.get_attribute('class') for x in page.locator('.card').all()] for page in (a,b)]
        i,j=next((i,j) for i,x in enumerate(u) for j,y in enumerate(v) if (x==y)==win)
        a.locator('.card').nth(i).click()
        b.get_by_text('TU PAREJA YA ELIGIÓ').wait_for()
        assert b.locator('.card:enabled').count()==2
        b.locator('.card').nth(j).click()
        headline='¡Victoria!' if win else 'KORA resistió'
        for page in (a,b,h):
            page.get_by_text(headline).wait_for()
        for page in (a,b,h):
            page.reload()
            page.get_by_text(headline).wait_for()
        print('Passed',headline)
        if win:
            for page in (a,b): page.locator('.again').click()
    print('Realtime frames',len(events))
    if os.getenv('CHECK_WS'):
        assert any(x['paired'] and not x['ready_a'] and not x['ready_b'] for x in events)
        assert any(x['ready_a'] != x['ready_b'] for x in events)
        assert any(x['won'] is True for x in events)
        assert any(x['won'] is False for x in events)
        assert all((x['won'] is not None or x['reveal'] is None) and not set(x).intersection({'a','b','ha','hb','ca','cb'}) for x in events)
    browser.close()
