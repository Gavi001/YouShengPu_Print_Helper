import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page()
    page.set_default_timeout(3000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda route: route.fulfill(content_type='text/html', body='<body></body>'))
    page.goto('https://yopu.co/explore')
    page.add_script_tag(path=str(Path(__file__).with_name('youshengpu_print_helper.user.js')))
    button = page.locator('#ysp-print-button')
    assert button.count() == 0
    page.evaluate("history.pushState({}, '', '/view/test'); document.body.append(document.createElement('main'))")
    button.wait_for()
    page.evaluate("""() => {
        document.querySelector('main').innerHTML = '<aside class="side"><section class="control"></section></aside><article><div class="at-surface"><div><svg width="300" height="80"><svg/></svg><svg style="display:none"></svg></div></div></article>';
        window.print = () => {
            window.rows = document.querySelectorAll('#temp-print-container .measure > svg').length;
            dispatchEvent(new Event('afterprint'));
        };
    }""")
    page.locator('.control #ysp-print-button').click()
    page.get_by_text('查看页面结构', exact=True).click()
    report = page.locator('#print-settings-overlay textarea').input_value()
    assert '1 × 300x80' in report and 'div.at-surface > div > svg' in report
    assert 'section.control' in report and 'https:' not in report
    page.get_by_text('确认打印', exact=True).click()
    page.wait_for_timeout(700)
    assert not errors, errors
    assert page.evaluate('window.rows') == 1
    assert not page.locator('#temp-print-container').count()
    page.evaluate("""() => {
        window.rows = null;
        document.querySelector('main').innerHTML = `
            <div class="side"><section class="toolbar"><button>Test</button></section></div>
            <div class="sheet-container"><div class="nier-area"><div class="nier-sheet">
              <div class="sheet nier"><div class="nier-pc"><svg/></div>
              <div class="nier-ss"><svg width="320" height="50"></svg><svg width="320" height="80"></svg></div>
              </div></div></div><div class="trailer-wall no-print">Preview</div></div>`;
    }""")
    toolbar_button = page.locator('.side section.toolbar #ysp-print-button')
    toolbar_button.click()
    page.get_by_text('确认打印', exact=True).click()
    page.get_by_text('当前为受限预览', exact=True).wait_for()
    assert not page.locator('#temp-print-container').count()
    assert page.evaluate('window.rows') is None
    page.locator('.trailer-wall').evaluate('el => el.remove()')
    toolbar_button.click()
    page.get_by_text('确认打印', exact=True).click()
    page.wait_for_function('window.rows === 2')
    assert not errors, errors
    page.evaluate("""() => {
        window.print = () => {window.chordReady = true};
        document.querySelector('.sheet-container').innerHTML = `
          <div class="xhe-sheet"><div class="sheet-meter">Meter</div><div class="xhe-body">
          <xhe-headline style="display:block">Section</xhe-headline>
          <xhe-tab style="display:flex"><hexi-tab><svg width="80" height="40"><circle cx="20" cy="20" r="8"/></svg></hexi-tab></xhe-tab>
          ${Array.from({length:80}, (_,i) => `
            <xhe-chord-anchor style="display:inline-block;position:relative">
              <div class="chord chord-name" style="position:absolute;top:-18px">Mark</div>
              <div class="text">Row${100+i}</div>
            </xhe-chord-anchor><xhe-text> Label</xhe-text><xhe-line-break></xhe-line-break>`).join('')}
          </div></div>`;
    }""")
    toolbar_button.click()
    page.get_by_text('确认打印', exact=True).click()
    page.wait_for_function('window.chordReady')
    page.emulate_media(media='print')
    assert page.locator('#ysp-chord-print hexi-tab svg').is_visible()
    pdf = page.pdf(prefer_css_page_size=True)
    content = subprocess.check_output(['pdftotext', '-layout', '-', '-'], input=pdf).decode()
    pages = [part for part in content.split('\f') if part.strip()]
    assert len(pages) > 1
    assert all(part.count('Mark') == part.count('Row') for part in pages)
    assert all(content.count(f'Row{i}') == 1 for i in range(100, 180))
    assert content.count('Mark') == 80 and content.count('Label') == 80
    print(len(pages), 'pages, 80 rows')
    page.emulate_media(media='screen')
    assert not page.locator('#ysp-chord-print').count()
    assert not errors, errors
    page.evaluate("history.pushState({}, '', '/explore'); document.querySelector('main').remove()")
    button.wait_for(state='detached')
    browser.close()
