import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = spawn(process.execPath, ['server.mjs', '0'], {
  env: { PATH: process.env.PATH, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit']
});
let browser;
try {
  const [line] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(15000) });
  const origin = String(line).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 }, colorScheme: 'dark',
    reducedMotion: 'reduce', timezoneId: 'Asia/Manila', locale: 'en-US'
  });
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin === origin && u.pathname === '/formline-logo.svg')
      return route.fulfill({ path: 'dist/formline-logo.svg', contentType: 'image/svg+xml' });
    if ([origin, 'https://a.espncdn.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'].includes(u.origin))
      return route.continue();
    return route.abort();
  });
  const match = page.locator('#match');
  const replay = process.env.REPLAY_ONLY === '1';
  if (!replay) await page.goto(origin + '/?league=EPL#forecasts', { waitUntil: 'domcontentloaded' });
  const live = !replay && await match.locator('.detail-nav').waitFor({ timeout: 45000 })
    .then(() => true, err => { if (err.name !== 'TimeoutError') throw err; return false });
  if (!live) await page.goto(origin + '/?openingReplay=psv-atletico#forecasts');
  const expected = live ? /Likeliest exact score/ : /Pregame replay/;
  await match.getByText(expected).first().waitFor();
  const shots = {};
  async function capture(name, scroll) {
    await page.evaluate(async scroll => {
      await document.fonts.ready;
      const y = scroll ? document.querySelector('#match').getBoundingClientRect().top + scrollY - 74 : 0;
      window.scrollTo({ top: y, behavior: 'instant' });
      await Promise.allSettled([...document.images].filter(i => i.getBoundingClientRect().top < innerHeight).map(i => i.decode()));
    }, scroll);
    await page.waitForTimeout(450);
    assert.equal(new URL(page.url()).origin, origin);
    assert.match(await match.innerText(), expected);
    assert.match(await match.innerText(), /\d+(\.\d+)?%/);
    assert.doesNotMatch(await page.locator('body').innerText(), /\S+@\S+\.\w+|Sign out|Bearer\s/i);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.brand-mark').naturalWidth > 0));
    if (name !== 'mobile') await match.getByText(expected).first().evaluate(el => {
      if (el.getBoundingClientRect().top >= innerHeight - 60) throw Error('Forecast outside screenshot');
    });
    shots[name] = await page.screenshot({ type: 'jpeg', quality: 94, animations: 'disabled' });
    assert(shots[name].length > 15000);
  }
  await capture('desktop', false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForSelector('html[data-theme="light"]', { state: 'attached' });
  await capture('mobile', false);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForSelector('html[data-theme="dark"]', { state: 'attached' });
  await capture('dark', true);
  // One ledger snapshot for both pages. No sign-in cookies or personal picks.
  const ledger = JSON.parse(await readFile(process.env.PREVIEW_LEDGER, 'utf8'));
  assert(ledger.games.length > 0);
  ledger.due = [];
  await page.route(origin + '/api/picks**', route => {
    const request = route.request();
    if (request.method() !== 'GET') return route.abort();
    return route.fulfill({ json: request.url() === origin + '/api/picks' ? ledger : null });
  });
  for (const view of ['home', 'results']) {
    await page.goto(origin + '/#' + view);
    const home = view === 'home';
    if (home) {
      await page.locator('ol.pk-list > li').first().waitFor();
      assert(await page.locator('[data-pk="five"][aria-pressed="true"]').count());
    } else {
      await page.locator('[data-filter="market"]').selectOption('top');
      await page.locator('.pk-summary + p').filter({hasText: /[1-9]\d* graded/}).first().waitFor();
    }
    for (const [size, width, height, colorScheme] of [
      ['desktop', 1440, 1040, 'dark'], ['mobile', 390, 920, 'light']
    ]) {
      await page.setViewportSize({width, height});
      await page.emulateMedia({colorScheme});
      await page.waitForSelector('html[data-theme="'+colorScheme+'"]', {state:'attached'});
      await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
      await page.waitForTimeout(650);
      assert.equal(await page.locator('.pk-save[aria-pressed="true"]').count(), 0);
      assert.doesNotMatch(await page.locator('body').innerText(), /\S+@\S+\.\w+|Sign out|Bearer\s/i);
      const box = await page.locator(home ? 'ol.pk-list > li' : '.pk-summary').first().boundingBox();
      assert(box && box.y < height - 115 && box.y >= 0);
      const bytes = await page.screenshot({type:'jpeg',quality:94,animations:'disabled'});
      assert(bytes.length > 15000);
      shots[view+'-'+size] = bytes;
    }
  }
  const file = 'README.md';
  const md = await readFile(file, 'utf8');
  const start = md.indexOf('<!-- previews -->'), end = md.indexOf('<!-- /previews -->');
  assert(start > 0 && end > start);
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', dateStyle: 'long', timeStyle: 'short' }).format(new Date());
  const source = live ? 'Upcoming soccer fixture from the public schedule' : 'Historical replay of PSV Eindhoven vs Atlético Madrid';
  const caption = source + ' · Captured ' + date + ' PHT in Chrome from a clean build.';
  for (const [name, bytes] of Object.entries(shots))
    await writeFile('docs/assets/dashboard-' + name + '.jpg', bytes);
  await writeFile(file, md.slice(0,start) + '<!-- previews -->\n' + caption + '\n' + md.slice(end));
  console.log(caption);
} finally {
  server.kill();
  await browser?.close();
}
