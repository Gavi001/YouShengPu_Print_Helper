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
    page.evaluate("history.pushState({}, '', '/explore'); document.querySelector('main').remove()")
    button.wait_for(state='detached')
    browser.close()
