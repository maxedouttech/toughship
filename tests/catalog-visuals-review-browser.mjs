import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';

const verify = async page => {
  const checks = [], errors = [];
  const check = (value, label) => { if (!value) throw Error(label); checks.push(label); };
  const id = key => page.locator('#' + key);
  const picker = id('ri-visual-picker'), file = id('ri-item-photo-input');
  const status = id('ri-item-photo-status'), preview = picker.locator('.cv-preview-pic');
  const choose = async slow => file.evaluate(async (input, slow) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const pen = canvas.getContext('2d');
    pen.fillStyle = slow ? '#a42337' : '#16544e';
    pen.fillRect(0, 0, 100, 100);
    pen.fillStyle = '#fffaed';
    pen.font = 'bold 30px sans-serif';
    pen.fillText('TAPE', 10, 63);
    const list = new DataTransfer();
    list.items.add(new File([await new Promise(r => canvas.toBlob(r))], slow ? 'slow.png' : 'new.png', {type:'image/png'}));
    input.files = list.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
  }, slow);
  const release = () => page.evaluate(async () => {
    window.releasePhoto();
    await window.photoDone;
  });
  let writes = 0;
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/inventory/items')) writes++; });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(7000);
  try {
    await page.setViewportSize({width:1366,height:900});
    await id('staff-entry-person').selectOption({label:'Sample Alex'});
    await id('staff-entry-pin').fill('246810');
    await id('staff-entry-submit').click();
    await id('staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(async () => {
      const c = await import('/connected.mjs');
      await c.api('/api/unlock',{pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
      const decode = window.createImageBitmap.bind(window);
      window.createImageBitmap = async file => {
        if (file.name !== 'slow.png') return decode(file);
        let done;
        window.photoDone = new Promise(r => done = r);
        await new Promise(r => window.releasePhoto = r);
        const bitmap = await decode(file);
        setTimeout(done, 0);
        return bitmap;
      };
      document.getElementById('station-inventory').click();
    });
    await id('ri-add-item').click();
    await id('ri-item-name').fill('Packing tape');
    await id('ri-item-price').fill('3.95');
    await file.focus();
    check(await file.evaluate(n => getComputedStyle(n.parentElement).outlineStyle !== 'none'), 'Visible keyboard focus for photo selection');
    const color = picker.locator('.cv-color-chip'), icon = picker.locator('.cv-icon-chip');
    await file.press('Tab');
    check(await color.first().evaluate(n => document.activeElement === n), 'Hidden photo actions are skipped');
    await page.keyboard.press('ArrowRight');
    check(await color.nth(1).evaluate(n => document.activeElement === n && n.getAttribute('aria-pressed') === 'false'), 'Arrow keys browse without changing the preview');
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    check(await color.nth(1).getAttribute('aria-pressed') === 'true' && await icon.first().evaluate(n => n === document.activeElement), 'One tab stop per choice group');
    await page.keyboard.press('End');
    await page.keyboard.press('Space');
    check(await icon.last().getAttribute('aria-pressed') === 'true', 'End reaches the last icon');
    await choose(true);
    await id('ri-save-item').click();
    check(!writes && await file.evaluate(n => n.validity.customError) && await status.getAttribute('role') === 'status', 'Pending photo blocks a premature item save and explains why');
    await choose(false);
    await preview.locator('img').waitFor();
    const current = await preview.locator('img').getAttribute('src');
    await release();
    check(current && await preview.locator('img').getAttribute('src') === current && await file.evaluate(n => n.validity.valid), 'Latest image wins over delayed decoding and clears the save guard');
    await choose(true);
    await picker.getByRole('button', {name:'Cancel photo change'}).click();
    await release();
    check(await preview.locator('img').getAttribute('src') === current && await file.evaluate(n => n.validity.valid), 'Cancel retains the previous photo');
    await choose(true);
    await id('ri-item-photo-remove').click();
    await release();
    check(!await preview.locator('img').count() && await icon.last().getAttribute('aria-pressed') === 'true', 'Remove keeps the selected icon after a late result');
    await choose(true);
    await id('ri-item-visual-reset').click();
    await release();
    check(!await preview.locator('img').count() && !await picker.locator('[aria-pressed=true]').count(), 'Reset cancels unfinished photos and clears all overrides');
    await picker.locator('[data-color-id="blue"]').click();
    await picker.locator('[data-icon-id="tape"]').click();
    check(!(await status.innerText()).includes('defaults restored'), 'Updated preview does not announce an obsolete reset');
    await picker.evaluate(n => n.scrollIntoView({block:'center'}));
    await page.screenshot({path:'output/playwright/catalog-visuals-preview.png'});
    await page.setViewportSize({width:360,height:740});
    check(await picker.evaluate(n => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().right <= innerWidth), 'Choices fit a narrow screen');
    check(!errors.length, errors.join(' | ') || 'No browser errors');
    return checks;
  } catch (error) {
    await page.screenshot({path:'output/playwright/catalog-visuals-failure.png'});
    throw error;
  }
};

await checkCounterWorkflow(await createQaRunner(import.meta.url), 'catalog-visuals-review', verify);
