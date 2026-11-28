"""Drives index.html in Chrome with the network blocked and prints what it sees.

    pip install playwright
    python tests/browser_test.py

Screenshots go to tests/shots/, which git ignores.
"""
import json, pathlib, tempfile
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; shots = root / 'tests' / 'shots'; shots.mkdir(exist_ok=True)
url = (root / 'index.html').as_uri()
errors = []
net = []
# The page must work with no network at all, so anything that is not the file itself is refused and recorded.
def route(r):
    u = r.request.url
    if u.startswith('file:') or u.startswith('data:'): return r.continue_()
    net.append(u)
    return r.abort()
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, color_scheme='light')
    ctx.add_init_script("try { if (!sessionStorage.getItem('t')) { localStorage.setItem('ra-tour-seen', '1'); sessionStorage.setItem('t', '1'); } } catch (e) {}")
    page = ctx.new_page(); page.route('**/*', route)
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    page.goto(url); page.wait_for_selector('.step.sel')
    page.screenshot(path=str(shots / '01-default.png'))
    # lineage hover
    page.hover('table[data-t="out"] tbody tr:nth-child(2)')
    n_hl = page.locator('tr.hl').count(); print('hover highlights', n_hl)
    page.screenshot(path=str(shots / '02-hover.png'))
    # SQL tab and SQLite verdict
    page.click('[data-tab="sql"]'); page.wait_for_timeout(2500)
    print('badge:', page.locator('.status').inner_text())
    page.click('.step:last-child .step-head'); page.wait_for_timeout(300)
    print('badge last:', page.locator('.status').inner_text())
    page.screenshot(path=str(shots / '03-sql.png'))
    # every worked example: all steps valid and SQLite agrees on the last one
    ids = page.eval_on_selector_all('#ex-select option', 'els => els.map(e => e.value).filter(Boolean)')
    for i in ids:
        page.select_option('#ex-select', i); page.wait_for_timeout(250)
        bad = page.locator('.step.err').count(); badge = page.locator('.status').inner_text()
        print(' example', i, 'steps', page.locator('.step').count(), 'errors', bad, '|', badge[:60])
    # tree and expression for the division example, then rewrite
    page.select_option('#ex-select', 'division'); page.click('[data-tab="tree"]'); page.wait_for_timeout(200)
    page.screenshot(path=str(shots / '04-division-tree.png'))
    before = page.locator('table[data-t="out"] tbody tr').count()
    page.click('[data-expand]'); page.wait_for_timeout(300)
    print('expand: steps', page.locator('.step').count(), 'errors', page.locator('.step.err').count(), 'rows', before, '->', page.locator('table[data-t="out"] tbody tr').count())
    page.click('[data-tab="expr"]'); page.wait_for_timeout(200)
    page.screenshot(path=str(shots / '05-expanded-expr.png'))
    # build a query by hand: type an error, then fix it
    page.select_option('#db-select', 'forestry'); page.wait_for_timeout(200)
    page.click('[data-rel="Tree"]'); page.click('[data-add="select"]')
    page.fill('.step.sel input[data-arg="cond"]', 'yearPlanted > "2000"'); page.wait_for_timeout(1200)
    print('typed error:', page.locator('.step.sel .msg.bad').inner_text()[:120])
    page.screenshot(path=str(shots / '06-error.png'))
    page.fill('.step.sel input[data-arg="cond"]', 'yearPlanted > 2000'); page.wait_for_timeout(200)
    print('fixed rows:', page.locator('table[data-t="out"] tbody tr').count(), 'focus kept:', page.evaluate('document.activeElement.dataset.arg'))
    page.click('[data-add="natjoin"]'); page.select_option('.step.sel select[data-in="1"]', 'rel:Measurement'); page.wait_for_timeout(200)
    print('natjoin note:', page.locator('.step.sel .msg.warn').inner_text()[:90])
    page.click('[data-del]')
    page.click('[data-add="project"]'); page.click('[data-proj="sName"]'); page.wait_for_timeout(200)
    print('project rows:', page.locator('table[data-t="out"] tbody tr').count(), 'say:', page.locator('.say').inner_text()[:110])
    page.click('[data-tab="sql"]'); page.wait_for_timeout(300); print('badge:', page.locator('.status').inner_text()[:70])
    page.keyboard.press('Escape')
    # exercise flow: wrong answer, then solution, then check
    page.click('#btn-exercises'); page.wait_for_timeout(200); page.screenshot(path=str(shots / '07-exercises.png'))
    page.click('[data-start="x3"]'); page.wait_for_timeout(200)
    page.click('[data-add="project"]'); page.click('[data-proj="Salary"]'); page.click('[data-proj="Dno"]'); page.click('[data-ex="check"]')
    print('verdict wrong:', page.locator('.verdict').inner_text())
    page.click('[data-proj="Dno"]'); page.click('[data-ex="check"]')
    print('verdict right:', page.locator('.verdict').inner_text())
    page.screenshot(path=str(shots / '08-exercise.png'))
    for x in ids and page.evaluate('RA_CONTENT.exercises.map(e => e.id)'):
        page.click('#btn-exercises'); page.click('[data-start="%s"]' % x); page.click('[data-ex="solution"]'); page.click('[data-ex="check"]')
        v = page.locator('.verdict').inner_text(); assert v.startswith('Correct'), (x, v)
    print('all solutions accepted; solved', page.locator('#ex-count').inner_text())
    # schema and data dialog: edit data, apply
    page.click('#btn-data'); page.wait_for_timeout(200); page.screenshot(path=str(shots / '09-data.png'))
    print('db view cards:', page.locator('.relsec').count(), 'msg:', page.locator('#xml-msg').inner_text()[:60])
    page.click('[data-dtab="data"]'); page.wait_for_timeout(100); page.screenshot(path=str(shots / '09b-data-xml.png'))
    xml = page.input_value('#xml-data').replace('<value attribute="Salary">30000</value>', '<value attribute="Salary">99000</value>')
    page.fill('#xml-data', xml); page.click('#xml-apply'); print('apply:', page.locator('#xml-msg').inner_text()[:90])
    print('after apply: tab view visible', page.locator('#dpane-view').is_visible(), 'reset shown', page.locator('#xml-reset').is_visible())
    page.click('[data-dtab="schema"]'); page.fill('#xml-schema', '<database name="x"><relation name="R"><attribute name="a" type="Number"/></relation>'); page.click('#xml-apply'); print('bad xml:', page.locator('#xml-msg').inner_text()[:110])
    page.click('#dlg-data [data-close]')
    # resize the lower panel and the sidebar by dragging, pin a tuple, start over and undo
    page.select_option('#db-select', 'company'); page.select_option('#ex-select', 'join'); page.wait_for_timeout(200)
    h0 = page.evaluate("document.getElementById('lower').getBoundingClientRect().height"); w0 = page.evaluate("document.querySelector('.side').getBoundingClientRect().width")
    bb = page.locator('#hsplit').bounding_box(); page.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + 6); page.mouse.down(); page.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] - 180, steps=6); page.mouse.up()
    bb = page.locator('#vsplit').bounding_box(); page.mouse.move(bb['x'] + 4, bb['y'] + 200); page.mouse.down(); page.mouse.move(bb['x'] + 124, bb['y'] + 200, steps=6); page.mouse.up()
    h1 = page.evaluate("document.getElementById('lower').getBoundingClientRect().height"); w1 = page.evaluate("document.querySelector('.side').getBoundingClientRect().width")
    print('lower height', round(h0), '->', round(h1), '| side width', round(w0), '->', round(w1))
    page.screenshot(path=str(shots / '13-resized.png'))
    page.click('[data-grow]'); page.wait_for_timeout(100); h2 = page.evaluate("document.getElementById('lower').getBoundingClientRect().height"); page.click('[data-grow]'); page.wait_for_timeout(100)
    page.dblclick('#hsplit'); page.dblclick('#vsplit'); page.wait_for_timeout(100)
    print('taller', round(h2), 'reset to', round(page.evaluate("document.getElementById('lower').getBoundingClientRect().height")), round(page.evaluate("document.querySelector('.side').getBoundingClientRect().width")))
    page.click('.step:nth-child(2) .step-head'); page.click('table[data-t="out"] tbody tr:nth-child(3)'); print('pinned rows', page.locator('tr.pin').count())
    page.click('table[data-t="out"] tbody tr:nth-child(3)'); print('unpinned', page.locator('tr.pin').count())
    page.click('[data-clear]'); n0 = page.locator('.step').count(); page.click('#btn-undo'); page.wait_for_timeout(100); print('start over ->', n0, 'steps; undo ->', page.locator('.step').count())
    # undo keeps working
    page.click('#btn-undo'); page.wait_for_timeout(100)
    # reload restores
    page.reload(); page.wait_for_selector('#relations button'); print('after reload steps:', page.locator('.step').count(), 'db:', page.input_value('#db-select'))
    ctx.close()
    # dark theme, and phone width, fresh storage
    # walkthrough: appears on a first visit, every step has a target on screen, restores the page at the end
    c = b.new_context(viewport={'width': 1440, 'height': 900}); pg = c.new_page(); pg.route('**/*', route)
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    pg.goto(url); pg.wait_for_selector('#tour:not([hidden])', timeout=5000)
    n = pg.evaluate("document.getElementById('tour-n').textContent"); print('tour opens on first visit:', n)
    for i in range(9):
        pg.wait_for_timeout(260)
        box = pg.locator('#tour-card').bounding_box(); hole = pg.locator('#tour-hole').bounding_box()
        inside = box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= 1440 and box['y'] + box['height'] <= 900
        overlap = not (box['x'] >= hole['x'] + hole['width'] or box['x'] + box['width'] <= hole['x'] or box['y'] >= hole['y'] + hole['height'] or box['y'] + box['height'] <= hole['y']) if hole['width'] > 1 else False
        print('  ', pg.locator('#tour-n').inner_text(), '|', pg.locator('#tour-title').inner_text(), '| card on screen', inside, '| covers target', overlap)
        if i in (0, 3, 4, 6): pg.screenshot(path=str(shots / ('tour-%d.png' % i)))
        pg.click('#tour-next')
    print('tour closed:', pg.locator('#tour').is_hidden(), 'seen flag:', pg.evaluate("localStorage.getItem('ra-tour-seen')"))
    pg.select_option('#db-select', 'forestry'); pg.click('[data-rel="Tree"]'); pg.click('[data-add="select"]'); pg.fill('.step.sel input[data-arg="cond"]', 'treeNum > 5')
    pg.click('#btn-tour'); pg.wait_for_timeout(200); pg.keyboard.press('ArrowRight'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    print('replay then Escape restores:', pg.input_value('#db-select'), pg.locator('.step').count(), 'step,', pg.input_value('.step.sel input[data-arg="cond"]'))
    pg.reload(); pg.wait_for_selector('.step'); pg.wait_for_timeout(700); print('tour stays closed after reload:', pg.locator('#tour').is_hidden())
    c.close()
    for name, kw in [('10-dark', dict(viewport={'width': 1440, 'height': 900}, color_scheme='dark')), ('11-phone', dict(viewport={'width': 390, 'height': 844}, color_scheme='light')), ('12-tablet', dict(viewport={'width': 820, 'height': 1100}, color_scheme='light'))]:
        c = b.new_context(**kw); pg = c.new_page(); pg.route('**/*', route)
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
        pg.goto(url); pg.wait_for_selector('#tour:not([hidden])'); pg.wait_for_timeout(300)
        if name == '11-phone':
            pg.click('#tour-next'); pg.click('#tour-next'); pg.wait_for_timeout(300); pg.screenshot(path=str(shots / 'tour-phone.png'))
        pg.click('#tour-skip'); pg.wait_for_timeout(200)
        pg.screenshot(path=str(shots / (name + '.png')), full_page=name != '10-dark')
        print(name, 'scrollWidth', pg.evaluate('document.documentElement.scrollWidth'), 'innerWidth', pg.evaluate('innerWidth'))
        c.close()
    # Loading a database, saving and opening a query, grouped attributes and held errors.
    # The good files are in examples/. The bad ones are written to a temporary folder.
    eg = root / 'examples'; fix = pathlib.Path(tempfile.mkdtemp())
    (fix / 'library-data2.xml').write_text('<data><relation name="BOOK"><tuple><value attribute="Book_id">7</value><value attribute="Title">Beloved</value><value attribute="Year">1987</value></tuple></relation></data>')
    (fix / 'broken.xml').write_text('<database name="BROKEN"><relation name="R"><attribute name="a" type="Number"/></relation>')
    (fix / 'notjson.json').write_text('this is not json')
    (fix / 'otherformat.json').write_text('{"format":"something-else","steps":[]}')
    head = '{"format":"relational-algebra-query","version":1,"database":"COMPANY","sample":"company","steps":'
    (fix / 'badop.json').write_text(head + '[{"name":"A","op":"constructor","in":["EMPLOYEE"],"args":{}}]}')
    (fix / 'garbage.json').write_text(head + '[{"name":"A","op":"project","in":"EMPLOYEE","args":{"attrs":"Fname"}},{"name":"B","op":"agg","in":["EMPLOYEE"],"args":{"group":7,"fns":[{"fn":"__proto__"},null]}},{"name":"C","op":"rename","in":[null],"args":{"attrs":[1,{"from":"x"}]}},{"op":"join","args":null}]}')
    c = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg = c.new_page(); pg.route('**/*', route)
    pg.add_init_script("try { localStorage.setItem('ra-tour-seen', '1') } catch (e) {}")
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
    pg.goto(url); pg.wait_for_selector('.step.sel')
    count = lambda sel: pg.locator(sel).count()
    # attribute choices are grouped by relation
    print('join groups:', pg.locator('.step.sel .cg-n').all_inner_texts())
    pg.screenshot(path=str(shots / '20-grouped-join.png'))
    pg.click('[data-rel="EMPLOYEE"]'); pg.click('[data-add="join"]')
    # a new step is unfinished, which is not an error
    print('new step: red messages', count('.step.sel .msg.bad'), '| plain messages', count('.step.sel .msg.todo'), '| steps marked as errors', count('.step.err'), '|', pg.locator('.blocked').get_attribute('class'))
    pg.select_option('.step.sel select[data-in="1"]', 'rel:DEPARTMENT')
    print('groups:', pg.locator('.step.sel .cg-n').all_inner_texts())
    for w in ['Dno', '=', 'Dnumber']: pg.click('.step.sel .chip[data-ins="%s"]' % w)
    pg.wait_for_timeout(1100)
    print('condition from chips:', repr(pg.input_value('.step.sel input[data-arg="cond"]')), 'rows', count('table[data-t="out"] tbody tr'))
    # an error is held while the condition is being typed
    f = pg.locator('.step.sel input[data-arg="cond"]'); f.press('End'); f.type(' AND Sal', delay=40)
    print('while typing: red', count('.msg.bad'), '| error steps', count('.step.err'), '| result kept and dimmed', pg.locator('#stage').get_attribute('class'), count('table[data-t="out"] tbody tr'), '| count shows', repr(pg.locator('.step.sel .cnt').inner_text()))
    pg.screenshot(path=str(shots / '21-typing.png'))
    pg.wait_for_timeout(1100)
    print('after a pause: red', count('.msg.bad'), '|', pg.locator('.step.sel .msg.bad').inner_text()[:70], '| stage', pg.locator('#stage').get_attribute('class'))
    pg.screenshot(path=str(shots / '22-after-pause.png'))
    f.type('ary > 30000', delay=40); pg.wait_for_timeout(100)
    print('finished: red', count('.msg.bad'), 'rows', count('table[data-t="out"] tbody tr'), 'focus kept', pg.evaluate('document.activeElement.dataset.arg'))
    pg.click('[data-add="project"]'); print('project groups:', pg.locator('.step.sel .cg-n').all_inner_texts())
    pg.click('[data-proj="Dname"]'); pg.click('[data-proj="Lname"]'); print('project rows', count('table[data-t="out"] tbody tr'), 'cols', count('table[data-t="out"] thead th'))
    pg.click('[data-add="agg"]'); print('aggregate: group rows', pg.locator('.step.sel .cg-n').all_inner_texts(), '| optgroups', pg.locator('.step.sel select[data-fnattr] optgroup').evaluate_all('els => els.map(e => e.label)'))
    pg.click('.step.sel [data-del]')
    # save the query, change everything, open it again
    rows = count('table[data-t="out"] tbody tr')
    with pg.expect_download() as d: pg.click('[data-saveq]')
    saved = fix / 'saved-company.json'; d.value.save_as(str(saved)); q = json.loads(saved.read_text())
    print('saved', d.value.suggested_filename, '|', q['format'], q['version'], q['database'], q.get('sample'), '| steps', [(x['name'], x['op'], x['in']) for x in q['steps']], '| schema in file', 'schema' in q)
    pg.select_option('#db-select', 'forestry'); pg.wait_for_timeout(100)
    pg.set_input_files('#file-query', str(saved)); pg.wait_for_timeout(300)
    print('opened: db', pg.input_value('#db-select'), 'steps', count('.step'), 'errors', count('.step.err'), 'rows', count('table[data-t="out"] tbody tr'), '==', rows, '|', pg.locator('#toast').inner_text())
    # load a database from the top bar: schema and data together
    pg.set_input_files('#file-db', [str(eg / 'library-data.xml'), str(eg / 'library-schema.xml')]); pg.wait_for_timeout(300)
    print('loaded:', pg.locator('#toast').inner_text(), '| select', pg.locator('#db-select option:checked').inner_text(), '| relations', pg.locator('#relations .rels button').all_inner_texts(), '| old steps', count('.step'))
    pg.screenshot(path=str(shots / '23-loaded.png'))
    pg.click('[data-rel="LOAN"]'); pg.click('[data-add="natjoin"]'); pg.select_option('.step.sel select[data-in="1"]', 'rel:BOOK')
    pg.click('[data-add="select"]'); pg.fill('.step.sel input[data-arg="cond"]', 'Year < 1950'); pg.wait_for_timeout(200)
    print('query on it: rows', count('table[data-t="out"] tbody tr'), 'errors', count('.step.err'))
    pg.click('[data-tab="sql"]'); pg.wait_for_timeout(2500); print('sqlite on the loaded database:', pg.locator('.status').inner_text()[:60])
    with pg.expect_download() as d: pg.click('[data-saveq]')
    saved2 = fix / 'saved-library.json'; d.value.save_as(str(saved2)); q = json.loads(saved2.read_text())
    print('saved', d.value.suggested_filename, '| carries schema', 'LIBRARY' in q.get('schema', ''), '| carries data', 'Ulysses' in q.get('data', ''))
    # a data file alone goes with the open schema, and a query that still fits is kept
    pg.set_input_files('#file-db', str(fix / 'library-data2.xml')); pg.wait_for_timeout(300)
    print('data only:', pg.locator('#toast').inner_text(), '| steps kept', count('.step'))
    # a schema alone loads with no tuples
    pg.set_input_files('#file-db', str(eg / 'library-schema.xml')); pg.wait_for_timeout(300); print('schema only:', pg.locator('#toast').inner_text())
    # a file that cannot be read opens the dialog with the reason, and the database is unchanged
    pg.set_input_files('#file-db', str(fix / 'broken.xml')); pg.wait_for_timeout(300)
    print('broken file: dialog open', pg.locator('#dlg-data').evaluate('d => d.open'), '|', pg.locator('#xml-msg').inner_text()[:120], '| still', pg.locator('#db-select option:checked').inner_text())
    pg.click('#dlg-data [data-close]')
    # the saved query brings its database back
    pg.select_option('#db-select', 'company'); pg.set_input_files('#file-query', str(saved2)); pg.wait_for_timeout(300)
    print('opened with its database:', pg.locator('#db-select option:checked').inner_text(), 'steps', count('.step'), 'errors', count('.step.err'), 'rows', count('table[data-t="out"] tbody tr'))
    # files that are not saved queries, and one with nonsense in every field
    for name in ['notjson.json', 'otherformat.json', 'badop.json']:
        pg.set_input_files('#file-query', str(fix / name)); pg.wait_for_timeout(200); print(' ', name, '->', pg.locator('#toast').inner_text()[:90], '| steps', count('.step'))
    pg.set_input_files('#file-query', str(fix / 'garbage.json')); pg.wait_for_timeout(300)
    print('  garbage.json ->', pg.locator('#toast').inner_text()[:60], '| steps', count('.step'), '| page still works:', count('.step.sel .editor'))
    for i in range(count('.step')): pg.click('.step:nth-child(%d) .step-head' % (i + 1))
    pg.reload(); pg.wait_for_selector('#relations button'); print('  after reload: steps', count('.step'))
    print('feedback link:', pg.locator('#lnk-feedback').is_visible(), pg.locator('#lnk-feedback').get_attribute('href'))
    c.close()
    # narrow screens with the new controls
    for name, kw in [('24-phone-editor', dict(viewport={'width': 390, 'height': 844})), ('25-tablet-editor', dict(viewport={'width': 820, 'height': 1100})), ('26-dark-editor', dict(viewport={'width': 1440, 'height': 900}, color_scheme='dark'))]:
        c = b.new_context(**kw); pg = c.new_page(); pg.route('**/*', route)
        pg.add_init_script("try { localStorage.setItem('ra-tour-seen', '1') } catch (e) {}")
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
        pg.goto(url); pg.wait_for_selector('.step.sel'); pg.wait_for_timeout(200)
        pg.screenshot(path=str(shots / (name + '.png')), full_page=name != '26-dark-editor')
        print(name, 'scrollWidth', pg.evaluate('document.documentElement.scrollWidth'), 'innerWidth', pg.evaluate('innerWidth'))
        c.close()
    b.close()
print('console errors:', errors)
print('network requests refused:', net)
