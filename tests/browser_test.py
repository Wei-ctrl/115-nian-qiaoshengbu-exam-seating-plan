import json, subprocess, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
from playwright.sync_api import sync_playwright
srv = subprocess.Popen(['node', str(HERE / 'server.js')], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
calls = []
def lookup(id, name, meta):
    calls.append((id, name, meta))
    srv.stdin.write(json.dumps({'id': id, 'name': name, 'meta': meta}) + '\n'); srv.stdin.flush()
    return json.loads(srv.stdout.readline())
FAKE = """
window.google = { script: { run: (function make(ok, fail){ return {
  withSuccessHandler: f => make(f, fail), withFailureHandler: f => make(ok, f),
  lookup: (id, name, meta) => setTimeout(() => window.__lookup(id, name, meta).then(ok, fail), 300)
}; })() } };
"""
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.expose_function('__lookup', lookup)
    pg.add_init_script(FAKE)
    pg.goto((HERE.parent / 'apps-script' / 'index.html').as_uri())
    pg.screenshot(path=str(HERE / 'g_gate.png'))
    pg.click('.agree'); pg.click('#g-go')
    pg.fill('#id', '915100855'); pg.fill('#name', '黃張美如'); pg.click('#t-go')
    pg.wait_for_timeout(80); print('button while waiting:', pg.inner_text('#t-go'), pg.is_disabled('#t-go'))
    pg.screenshot(path=str(HERE / 'g_busy.png'))
    pg.wait_for_selector('.loc'); print('result:', pg.inner_text('.room'), '|', pg.inner_text('.seat'), '|', pg.inner_text('.loc'))
    pg.screenshot(path=str(HERE / 'g_result.png'), full_page=True)
    for sid, nm in [('914100602', '黃某盛'), ('914100649', '王繼賢'), ('12', '王'), ('915100746', '陳某耀')]:
        pg.fill('#id', sid); pg.fill('#name', nm); pg.click('#t-go'); pg.wait_for_timeout(700)
        print(sid, nm, '=>', pg.inner_text('#out').replace('\n', ' / '))
    pg.click('#lang'); print('EN:', pg.inner_text('#out').replace('\n', ' / '), '| button:', pg.inner_text('#t-go'))
    pg.fill('#id', '914100649'); pg.fill('#name', '熊繼賢'); pg.click('#t-go'); pg.wait_for_selector('.loc')
    print('EN result:', pg.inner_text('.loc'))
    print('calls to server:', [(c[0], c[2]) for c in calls])
    print('page errors:', errs)
    b.close()
srv.kill()
