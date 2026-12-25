import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { chromium } from 'playwright';

async function portfolioOnPhone(t, hasTouch = false) {
  const dir = await mkdtemp(join(tmpdir(), 'squirrel-browser-'));
  const config = join(dir, 'config.yaml');
  await writeFile(config, 'listen: 127.0.0.1:0\ndatabase: demo.db\n');
  const app = spawn(fileURLToPath(new URL('../bin/squirrel', import.meta.url)), ['-config', config], { cwd: dir });
  const exit = once(app, 'exit');
  let browser, page;
  t.after(async () => {
    if (page && !page.isClosed() && !t.passed) {
      const output = fileURLToPath(new URL('../tmp/browser-failures/', import.meta.url));
      const prefix = join(output, t.name.replace(/[^a-z0-9]+/gi,'-'));
      await mkdir(output,{recursive:true});
      await Promise.allSettled([
        page.screenshot({path:prefix+'.png',timeout:3000}),
        page.context().tracing.stop({path:prefix+'.zip'}),
      ]);
      t.diagnostic('Browser failure artifacts: '+prefix);
    }
    await browser?.close();
    app.kill();
    await exit;
    await rm(dir, { recursive: true, force: true });
  });
  const logs = createInterface({input: app.stderr});
  const [line] = await once(logs, 'line', { signal: AbortSignal.timeout(10000) });
  const origin = line.match(/url=(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
  assert.ok(origin, line);
  const missing = await fetch(origin + '/assets/missing-build.js');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('cache-control')?.includes('immutable') ?? false, false);
  browser = await chromium.launch();
  page = await browser.newPage({ hasTouch, viewport: { width: 390, height: 844 } });
  await page.context().tracing.start({ screenshots:true, snapshots:true });
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const open = async (path, text) => {
    await page.goto(origin + path, {waitUntil:'domcontentloaded'});
    await page.getByText(text, {exact: true}).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, path);
  };
  return {page, origin, errors, open, database:join(dir,'demo.db')};
}

test('disposable portfolio on a phone', { timeout: 60000 }, async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  await open('/holdings', 'Investments');
  await page.getByRole('button', {name:'Open navigation'}).click();
  await page.getByTitle('Local agent offline').waitFor();
  assert.equal(await page.getByRole('button',{name:'Snapshot',exact:true}).count(),0);
  const enable = page.getByTitle('Enable auto-refresh');
  const disable = page.getByTitle('Disable auto-refresh');
  await enable.click();
  await disable.waitFor();
  let resumeWatch;
  const waiting = new Promise(resolve => { resumeWatch = resolve; });
  await page.route('**/v1.InstrumentService/WatchContinuousRefresh', async route => {
    await waiting;
    await route.continue();
  }, {times: 1});
  await page.reload();
  await page.getByRole('button', {name:'Open navigation'}).click();
  await page.getByText('ETF Refresh', {exact:true}).waitFor();
  assert.equal(await enable.count(), 0, 'pending refresh status must not appear paused');
  resumeWatch();
  await disable.click();
  await enable.waitFor();
  await page.getByRole('button', {name:'Tools', exact:true}).click();
  await page.getByRole('link', {name:'Market Context', exact:true}).waitFor();
  assert.equal(await page.getByRole('link', {name:'Geo & FX Radar'}).count(), 0);
  assert.equal(await page.getByRole('link', {name:'BTP Rank', exact:true}).count(), 0);
  await page.getByRole('link', {name:'Backtest', exact:true}).click();
  await page.getByText('Portfolio backtest', {exact: true}).waitFor();
  assert.equal(new URL(page.url()).pathname, '/backtest');
  await open('/radar', 'Portfolio Analysis');
  await page.getByRole('heading', {name:'Portfolio Analysis'}).waitFor();
  await page.getByRole('tab', {name:'Holdings & PAC'}).click();
  assert.equal(new URL(page.url()).pathname, '/investments');
  await page.getByRole('tab', {name:'Portfolio Analysis'}).click();
  await page.getByRole('heading', {name:'Portfolio Analysis'}).waitFor();
  assert.equal(new URL(page.url()).pathname, '/investments/analysis');
  await open('/drafts', 'Model holdings and allocation');
  await open('/?tab=diagnostics', 'Portfolio Diagnostics');
  await page.route('**/v1.RateService/GetMarketContext', route => route.fulfill({ json: {
    metrics: [
      {code: 'VOLATILITY_VIX', category: 'volatility', value: 17, label: 'Test volatility'},
      {code: 'EQUITY_SP500', category: 'equity_market', value: 100, label: 'Test index', change1y: 7.3, distance52wHigh: -4.5},
    ],
  } }));
  await open('/market', 'Market Context');
  await page.getByText('Recession score unavailable').waitFor();
  await page.getByText('Risk sentiment unavailable').waitFor();
  await page.getByText('+7.3% 1Y').waitFor();
  await page.getByText('-4.5%', { exact: true }).waitFor();
  await open('/advisor', 'Agent');
  await page.getByText('No model loaded', {exact:true}).waitFor();
  assert.ok(await page.getByLabel('Search the web and justETF').isHidden());
  await page.getByText('Options', {exact:true}).click();
  await page.getByLabel('Search the web and justETF').waitFor();
  await page.getByText('Options', {exact:true}).click();
  await page.getByText('Offline', {exact:true}).waitFor();
  await page.getByLabel('Ask the model').fill('Draft');
  assert.ok(await page.getByRole('button', {name:'Send Message'}).isDisabled());
  await page.getByRole('button', {name:'choose a local model'}).click();
  await page.getByRole('dialog').getByRole('button', {name:'Download model',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await open('/consultant', 'Agent');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Search actions/).fill('portfolio advisor');
  await page.getByRole('dialog').getByText('Agent', {exact:true}).click();
  assert.equal(new URL(page.url()).pathname, '/agent');
  const chat = {id: 'chat-test', title:'Demo', messages:[{role:'user', content:'Sample question', timestamp:'10:00'}]};
  const seeded = await page.request.post(origin + '/v1.SystemService/SaveChatSession', {data:chat});
  assert.equal(seeded.status(), 200);
  await page.route('**/v1.SystemService/GetChatSession', route => route.abort(), {times:1});
  await page.goto(origin + '/agent?session=chat-test');
  const retry = page.getByRole('button', {name:'Retry opening chat'});
  await retry.waitFor();
  assert.ok(await page.getByRole('button', {name:'Send Message'}).isDisabled());
  await retry.click();
  await page.getByText('Sample question', {exact:true}).waitFor();
  await page.getByRole('button', {name:'History',exact:true}).click();
  await page.getByRole('button', {name:'Rename chat'}).click();
  await page.getByLabel('Chat title', {exact:true}).fill('Renamed');
  await page.getByRole('button', {name:'Save chat title'}).click();
  await page.getByRole('dialog').getByText('Renamed', {exact:true}).waitFor();
  const saved = await page.request.post(origin + '/v1.SystemService/GetChatSession', {data:{id:chat.id}});
  const {session} = await saved.json();
  assert.equal(session.title, 'Renamed');
  assert.equal(session.messages[0].content, chat.messages[0].content);
  await page.goto(origin + '/agent?session=chat-test');
  await page.getByText('Sample question', {exact:true}).waitFor();
  await page.route('**/v1.SystemService/StreamChat', route => route.abort());
  await page.route('**/api/config/ai', async route => {
    const cfg = await (await route.fetch()).json();
    await route.fulfill({ json: { ...cfg, local_ready: true, local_model: 'loaded-model', local_context_size: 8192, local_endpoint: cfg.endpoint } });
  });
  await page.reload();
  await page.getByText('Ready', {exact:true}).waitFor();
  await page.getByText('loaded-model',{exact:true}).waitFor();
  await page.getByRole('button', {name:'Open navigation'}).click();
  await page.locator('button[title="Local agent ready · loaded-model"]').waitFor();
  await page.keyboard.press('Escape');
  const promptBox = page.getByLabel('Ask the model');
  await promptBox.fill('Follow-up question');
  await page.getByRole('button', {name:'Send Message'}).click();
  await retry.waitFor();
  assert.ok(await promptBox.isDisabled());
  await retry.click();
  await page.getByText('Follow-up question', {exact:true}).waitFor();
  assert.ok(await promptBox.isEnabled());
  await open('/settings', 'Restore Database');
  const description = page.getByLabel('Investor Description & Profile');
  await page.route('**/v1.ProfileService/UpdateProfile', route => route.abort(), {times: 1});
  await description.fill('Demo preferences');
  await page.getByRole('button', {name: /Sync error/}).click();
  await page.getByText('Synced to your profile').waitFor();
  await page.reload();
  assert.equal(await description.inputValue(), 'Demo preferences');
  const backup = { version: 1, app: 'squirrel', snapshots: [], accounts: ['EUR', 'USD'].map(currency =>
    ({
      name: currency + ' test', currency, account_type: 'bank', balance_minor: 12000,
      annual_fee_minor: 100, tax_bps: 2000, interest_tiers: [{position:0, fixed_rate_bps:500}], pac_amount_minor: currency === 'EUR' ? 10000 : 0,
      holdings: [{
        instrument_isin: 'IE00BK5BQT80', instrument_name: 'Example Zero ETF', instrument_type: 'etf',
        updated_at: '2020-01-02T00:00:00Z', invested_minor: 0, value_minor: 0, pac_frequency: 'monthly',
        is_pac: currency === 'USD', pac_bps: currency === 'USD' ? 10000 : 0,
      }],
    })) };
  await page.locator('input[type=file]').setInputFiles({
    name: 'fixture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  });
  const restore = page.getByRole('button', { name: 'Restore', exact: true });
  await restore.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(/2 accounts/).waitFor();
  await dialog.getByRole('button', {name: 'Cancel'}).press('Enter');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await description.inputValue(), 'Demo preferences');
  await restore.click();
  await dialog.getByRole('button', {name: 'Restore backup'}).click();
  await page.getByText('Backup restored successfully').waitFor();
  await open('/investments', 'Investments');
  const zeroRows = page.getByText('Example Zero ETF', {exact: true});
  assert.equal(await zeroRows.count(), 2, 'show both zero positions, including the one with no PAC');
  await open('/investments/pac', 'Investments');
  assert.equal(await zeroRows.count(), 2, 'the old allocation route includes holdings with no PAC');
  await page.getByText('No shares assigned', {exact: true}).waitFor();
  await page.getByText('No budget set', {exact: true}).waitFor();
  await page.goto(origin + '/overview');
  await page.getByRole('button',{name:'Update values'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Save snapshot'}).count(),0);
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Search actions/).fill('cash');
  await page.getByText('Update cash', {exact:true}).click();
  await dialog.getByLabel('New cash for EUR test').fill('151');
  assert.equal(await dialog.getByLabel('Value for Example Zero ETF').count(),0);
  await dialog.getByRole('button',{name:'Save cash'}).click();
  await dialog.waitFor({state:'hidden'});
  const remove = page.getByRole('button', {name:'Delete snapshot'});
  await remove.first().waitFor();
  await page.getByRole('group', {name:'Chart series'}).getByText('Net worth €151.00').waitFor();
  assert.equal(await remove.count(), 2);
  await page.getByRole('button',{name:'Edit snapshot'}).first().click();
  await dialog.getByText(/replaces the breakdown/).waitFor();
  const correctionCash = dialog.getByLabel(/^Cash/);
  await correctionCash.fill('');
  await dialog.getByRole('button',{name:'Save correction'}).click();
  assert.ok(await correctionCash.evaluate(el=>el === document.activeElement));
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await dialog.waitFor({state:'hidden'});
  await remove.first().click();
  assert.match(await dialog.innerText(), /EUR/);
  assert.match(await dialog.innerText(), /USD/);
  const deleting = '**/v1.SnapshotService/DeleteSnapshot';
  let releaseDelete;
  const delayed = new Promise(resolve => { releaseDelete = resolve; });
  await page.route(deleting, async route => {
    await delayed;
    await route.fulfill({status:503, json:{code:'unavailable',message:'Snapshot unavailable'}});
  }, {times:1});
  await Promise.all([page.waitForRequest(deleting), dialog.getByRole('button', {name:'Delete snapshot'}).click()]);
  await page.keyboard.press('Escape');
  releaseDelete();
  await dialog.getByRole('alert').getByText('Snapshot unavailable', {exact:true}).waitFor();
  await dialog.getByRole('button', {name: 'Cancel'}).click();
  await page.reload();
  await remove.first().waitFor();
  assert.equal(await remove.count(), 2);
  const response = await page.request.post(origin + '/v1.SnapshotService/ListSnapshots', { data: {} });
  assert.equal(response.status(), 200);
  const { snapshots } = await response.json();
  assert.equal(Number(snapshots.find(s => s.currency === 'EUR').cashMinor), 15100);
  assert.equal(Number(snapshots.find(s => s.currency === 'USD').cashMinor), 12000);
  await open('/holdings', 'Investments');
  assert.equal(await zeroRows.count(), 2, 'saving a snapshot must preserve zero positions');
  await page.getByText('Update balances on another day to see the trend.').waitFor();
  await page.getByRole('button', {name: 'Update values'}).click();
  await dialog.getByLabel('Cash balance for EUR test').waitFor();
  assert.equal(await dialog.getByRole('checkbox', {name: /Choose a different history date/}).isChecked(), false);
  assert.equal(await dialog.getByText(/ · Review$/).count(), 3, 'only EUR cash was changed');
  const earlier = await page.request.post(origin + '/v1.SnapshotService/CreateSnapshot', {data:{observedOn:'2020-01-02'}});
  assert.equal(earlier.status(), 200);
  await dialog.getByLabel('Value for Example Zero ETF in USD test').fill('125');
  await dialog.getByLabel('Return for Example Zero ETF in USD test').fill('25');
  await dialog.getByText('1 entry changed').waitFor();
  await dialog.getByText('USD total · $120.00 → $245.00').waitFor();
  await dialog.getByText('EUR total · €151.00').waitFor();
  assert.ok(await dialog.evaluate(el => [...el.querySelectorAll('input')].every(input => {
    const rect = input.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth;
  })), 'all fields fit the phone without horizontal scrolling');
  await dialog.getByRole('button', {name: 'Update values'}).click();
  await dialog.waitFor({state: 'hidden'});
  await open('/accounts', 'Accounts');
  await page.getByRole('button', {name: 'Update cash'}).click();
  await dialog.getByRole('button', {name: 'Full review'}).click();
  await dialog.getByLabel('Cash balance for EUR test').waitFor();
  assert.equal(await dialog.getByText(/ · Review$/).count(), 2);
  await dialog.getByText('Unchecked · Review').first().waitFor();
  const gain = dialog.getByLabel('Return for Example Zero ETF in USD test');
  assert.match(await gain.inputValue(), /^25/);
  const value = dialog.getByLabel('Value for Example Zero ETF in USD test');
  await value.fill('110');
  assert.match(await gain.inputValue(), /^10/);
  await value.clear();
  assert.ok(await dialog.getByRole('button', {name: 'Update values'}).isDisabled());
  await dialog.getByRole('button', {name: 'Cancel'}).click();
  const after = await page.request.post(origin + '/v1.SnapshotService/ListSnapshots', { data: {} });
  const days = (await after.json()).snapshots;
  assert.equal(days.length,4);
  const updated = days.find(s => s.id === snapshots[0].id && s.currency === 'USD');
  assert.equal(updated.portfolioMinor,'12500');
  assert.equal(days.find(s => s.id === updated.id && s.currency === 'EUR').cashMinor,'15100');
  assert.equal(Number(days.find(s => s.observedOn === '2020-01-02' && s.currency === 'USD').portfolioMinor ?? 0),0);
  await open('/investments', 'Investments');
  await page.getByRole('button', {name:'Needs review (1)'}).click();
  assert.equal(await zeroRows.count(), 1);
  await page.getByText('1 position hidden by filters').click();
  await page.getByText('Recently checked · USD test · Example Zero ETF').waitFor();
  await page.getByRole('button', {name:'Update selection'}).click();
  await dialog.getByLabel('Value for Example Zero ETF in EUR test').waitFor();
  assert.equal(await dialog.getByLabel('Cash balance for USD test').count(), 0);
  await dialog.getByRole('button', {name:'Needs review (2)'}).click();
  await dialog.getByLabel('Cash balance for USD test').fill('140');
  assert.equal(await dialog.getByLabel('Cash balance for EUR test').count(), 0);
  await dialog.getByRole('button', {name:'Selection', exact:true}).click();
  await dialog.getByText(/Pending changes outside this filter/).waitFor();
  assert.match(await dialog.getByLabel('Cash balance for USD test').inputValue(), /^140/);
  await dialog.getByRole('button', {name:'Cancel'}).click();
  await dialog.waitFor({state:'hidden'});
  await page.getByRole('button', {name:'Clear filters'}).click();
  assert.equal(await zeroRows.count(), 2);
  await open('/overview', 'Overview');
  const wealth = page.getByRole('img', {name:/Wealth history/});
  await wealth.waitFor();
  const checkChart = async (width, height) => {
    await page.setViewportSize({width, height});
    await page.waitForFunction(([w, h]) => {
      const chart = document.querySelector('svg[aria-label^="Wealth history"]');
      const box = chart?.getBoundingClientRect();
      return window.scrollY === 0 && document.documentElement.scrollWidth === w &&
        box && box.top >= 0 && box.bottom <= h && box.height >= 150 && box.right <= w;
    }, [width, height]);
  };
  await checkChart(360, 640);
  await checkChart(1366, 768);
  const series = page.getByRole('group', {name:'Chart series'});
  assert.equal(await series.getByRole('button', {pressed:true}).count(), 4);
  const income = page.getByRole('heading', {name:'Annual cash income'}).locator('..');
  assert.match(await income.innerText(), /€5.04/);
  assert.match(await income.innerText(), /-€1.51/);
  assert.match(await income.innerText(), /-€1.00/);
  assert.match(await wealth.getAttribute('aria-label'), /EUR.*Net worth €151.00/);
  await page.getByLabel('Overview currency').selectOption('USD');
  await page.getByText('+$125.00',{exact:true}).first().waitFor();
  const tip = page.getByRole('tooltip');
  const bounds = await wealth.boundingBox();
  await wealth.hover({position:{x:bounds.width - 18, y:95}});
  await tip.waitFor();
  assert.doesNotMatch(await tip.innerText(), /2020-01-02/);
  for (const amount of ['$245.00', '$125.00', '$100.00', '$120.00']) {
    assert.ok((await tip.innerText()).includes(amount), 'tooltip missing ' + amount);
  }
  await wealth.hover({position:{x:80, y:95}});
  await tip.getByText('$0.00', {exact:true}).first().waitFor();
  const box = await tip.boundingBox();
  assert.ok(box.x >= bounds.x && box.x + box.width <= bounds.x + bounds.width + 1);
  await page.keyboard.press('Control+h');
  await tip.getByText('••••••', {exact:true}).first().waitFor();
  assert.doesNotMatch(await tip.innerText(), /[$€]/);
  assert.doesNotMatch(await wealth.getAttribute('aria-label'), /[$€]/);
  assert.doesNotMatch(await page.locator('#snapshots').innerText(), /[+−-]••••••/);
  await page.keyboard.press('Control+h');
  await tip.getByText('$120.00', {exact:true}).first().waitFor();
  await page.mouse.move(1,1);
  await tip.waitFor({state:'hidden'});
  await checkChart(390, 844);
  await wealth.press('ArrowLeft');
  assert.match(await wealth.getAttribute('aria-label'), /USD, 2020-01-02.*Net worth \$120.00/);
  await tip.getByText('$120.00', {exact:true}).first().waitFor();
  await wealth.press('Escape');
  await tip.waitFor({state:'hidden'});
  await series.getByRole('button', {name:'Cash', exact:true}).click();
  assert.doesNotMatch(await wealth.getAttribute('aria-label'), /Cash/);
  await page.getByRole('button', {name:'Update values', exact:true}).click();
  await dialog.getByLabel('Cash balance for EUR test').waitFor();
  await dialog.getByRole('button', {name:'Cancel'}).click();
  await dialog.waitFor({state:'hidden'});
  await open('/investments', 'Investments');
  const chart = page.getByRole('img', {name:/Investment history/});
  await chart.waitFor();
  assert.match(await chart.getAttribute('aria-label'), /EUR.*Investment value €0.00/);
  assert.equal(await chart.locator('text').filter({hasText:/^€0$/}).count(), 1);
  await page.getByLabel('History currency').selectOption('USD');
  await chart.press('ArrowLeft');
  assert.match(await chart.getAttribute('aria-label'), /USD, 2020-01-02.*Investment value \$0.00/);
  await chart.press('ArrowRight');
  assert.match(await chart.getAttribute('aria-label'), /Investment value \$125.00, Invested \$100.00/);
  await page.getByLabel('History range').selectOption('1m');
  await page.getByText('Only one snapshot in this range.').waitFor();
  await page.getByLabel('History range').selectOption('max');
  await page.getByRole('button', {name:/Compare snapshots/}).click();
  await page.getByText('Largest changes in value').waitFor();
  await page.getByText('$0.00 → $125.00', {exact:true}).waitFor();
  await page.getByRole('button', {name:/Compare snapshots/}).click();
  await page.getByText('Gain / loss', {exact:true}).first().click();
  assert.match(await chart.getAttribute('aria-label'), /Unrealized gain/);
  await page.getByText('Weight', {exact:true}).click();
  await chart.press('ArrowRight');
  assert.match(await chart.getAttribute('aria-label'), /IE00BK5BQT80 100.0%/);
  await page.getByRole('combobox', {name:'History instrument'}).fill('Example');
  await page.getByRole('option', {name:/Example Zero ETF/}).click();
  await chart.press('ArrowRight');
  assert.match(await chart.getAttribute('aria-label'), /Portfolio weight 100.0%/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.getByRole('button', {name:'Edit Example Zero ETF in EUR test', exact:true}).click();
  const pacInput = dialog.getByLabel(/^PAC share/);
  await pacInput.fill('');
  await dialog.getByRole('button',{name:'Save investment'}).click();
  assert.ok(await pacInput.evaluate(el=>el === document.activeElement));
  await dialog.getByRole('button',{name:/Use max/}).click();
  assert.equal(await pacInput.inputValue(),'100');
  assert.ok(await dialog.evaluate(el=>el.scrollWidth === el.clientWidth));
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await dialog.waitFor({state:'hidden'});
  const editShare = page.getByRole('button', {name:'Edit PAC share for Example Zero ETF in EUR test'});
  await editShare.click();
  const share = page.getByLabel('PAC share for Example Zero ETF in EUR test', {exact:true});
  await share.fill('40');
  await share.press('Enter');
  await page.getByText('€40.00/mo', {exact:true}).waitFor();
  await page.reload();
  await page.getByText('€60.00 unallocated', {exact:true}).waitFor();
  await editShare.click();
  await page.keyboard.press('0');
  assert.equal(await share.inputValue(), '0', 'the first key replaces the saved share');
  await share.press('Escape');
  await editShare.click();
  assert.equal(await share.inputValue(), '40');
  await share.fill('0');
  assert.equal(await share.inputValue(), '0', 'replacing the share must not append to the saved percentage');
  await share.press('Enter');
  await page.getByText('No shares assigned', {exact:true}).waitFor();
  assert.equal(await zeroRows.count(), 2, 'setting PAC to zero keeps the holding visible');
  await page.setViewportSize({width:1366, height:900});
  await page.getByRole('button',{name:'Edit monthly budget for USD test'}).click();
  const budget = page.getByLabel('Monthly budget for USD test', {exact:true});
  await budget.fill('80');
  await budget.press('Enter');
  await page.getByText('$80.00/mo', {exact:true}).waitFor();
  await page.getByRole('button', {name:'Edit Example Zero ETF in EUR test', exact:true}).click();
  await dialog.getByLabel('Private notes').fill('Keep this row');
  await dialog.getByRole('button', {name:'Save investment'}).click();
  await dialog.waitFor({state:'hidden'});
  await page.reload();
  await page.getByText('Keep this row').waitFor();
  await page.getByRole('button', {name:'Needs review (1)'}).waitFor();
  await page.getByRole('button', {name:'Update values'}).click();
  await dialog.getByRole('checkbox', {name:'Confirm unchanged cash in USD test'}).check();
  await dialog.getByRole('checkbox', {name:'Confirm unchanged Example Zero ETF in EUR test'}).check();
  await dialog.getByText('0 entries changed · 2 unchanged to confirm').waitFor();
  await dialog.getByRole('button', {name:'Update values'}).click();
  await dialog.waitFor({state:'hidden'});
  await page.reload();
  await page.getByText('Keep this row').waitFor();
  assert.equal(await page.getByRole('button', {name:/Needs review/}).count(), 0);
  assert.equal(await zeroRows.count(), 2);
  await page.getByRole('button', {name:'Show details'}).click();
  await page.getByText('All USD %', {exact:true}).waitFor();
  await page.reload();
  await page.getByRole('button',{name:'Hide details'}).waitFor();
  await page.getByRole('searchbox', {name:'Search holdings'}).fill('missing');
  await page.getByText('No matching investments', {exact:true}).waitFor();
  const usdSummary = page.getByRole('region',{name:'Investment summary in USD'});
  await usdSummary.getByText('Monthly PAC · Fully assigned').waitFor();
  await usdSummary.getByText('$80.00', {exact:true}).first().waitFor();
  await page.getByRole('button', {name:'Clear filters'}).click();
  assert.equal(await zeroRows.count(), 2);
  const readPositions = async () => {
    const rows = await page.request.post(origin + '/v1.HoldingService/ListHoldings', {data:{}});
    assert.equal(rows.status(), 200);
    return (await rows.json()).holdings;
  };
  const positions = await readPositions();
  assert.equal(positions.length, 2);
  assert.equal(Number(positions.find(h => h.currency === 'USD').investedMinor), 10000);
  assert.equal(Number(positions.find(h => h.currency === 'EUR').pacBps ?? 0), 0);
  await page.goto(origin + '/settings');
  await page.getByLabel('Show BTP Rank in Tools').check({ force: true });
  await page.getByRole('button', {name:'Tools', exact:true}).click();
  await page.getByRole('link', {name:'BTP Rank', exact:true}).waitFor();
  await page.getByRole('button', {name:'Collapse sidebar'}).click();
  await page.getByRole('button', {name:'Tools', exact:true}).click();
  await page.getByRole('menuitem', {name:'Sandbox'}).click();
  await page.getByText('Model holdings and allocation').waitFor();
  assert.equal(new URL(page.url()).pathname, '/sandbox');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Search actions/).fill('allocation strategy');
  await dialog.getByText('Investments', {exact:true}).click();
  await page.getByText('Keep this row').waitFor();
  assert.equal(new URL(page.url()).pathname, '/investments');

  await page.setViewportSize({width:390, height:844});
  const editValues = () => page.getByRole('button', {name:'Update values', exact:true}).click();
  const manage = async (currency, action) => {
    await dialog.getByRole('button', {name:`Manage Example Zero ETF in ${currency} test`}).click();
    await page.getByRole('menuitem', {name:action}).click();
  };
  const reviewAndSave = async (button = 'Update values') => {
    const submit = dialog.getByRole('button', {name:button, exact:true});
    assert.ok(await submit.isDisabled(), 'structural changes require review');
    await dialog.getByRole('checkbox', {name:/I reviewed/}).check();
    await submit.click();
    await dialog.waitFor({state:'hidden'});
  };
  const eur = positions.find(h => h.currency === 'EUR');
  const usd = positions.find(h => h.currency === 'USD');
  const eurValue = dialog.getByLabel('Value for Example Zero ETF in EUR test');
  const eurInvested = dialog.getByLabel('Invested for Example Zero ETF in EUR test');
  const amounts = row => [Number(row.valueMinor ?? 0), Number(row.investedMinor ?? 0), Number(row.pacBps ?? 0)];
  assert.deepEqual(amounts(usd), [12500, 10000, 10000]);

  await editValues();
  await manage('EUR', 'Remove entry');
  await dialog.getByRole('button', {name:'Undo Example Zero ETF in EUR test'}).click();
  await eurInvested.fill('40');
  await manage('USD', 'Close position');
  await dialog.getByRole('button', {name:'Cancel'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(await readPositions(), positions, 'cancel leaves both accounts unchanged');

  await editValues();
  await manage('USD', 'Stop PAC');
  await eurValue.fill('48.75');
  await eurInvested.fill('40.25');
  await reviewAndSave();
  const stopped = await readPositions();
  assert.deepEqual(amounts(stopped.find(h => h.id === usd.id)), [12500, 10000, 0]);
  assert.deepEqual(amounts(stopped.find(h => h.id === eur.id)), [4875, 4025, 0]);

  await editValues();
  await manage('USD', 'Close position');
  await manage('EUR', 'Remove entry');
  await reviewAndSave();
  const closed = await readPositions();
  assert.equal(closed.length, 1);
  assert.equal(closed[0].id, usd.id);
  assert.deepEqual(amounts(closed[0]), [0, 0, 0]);
  assert.equal(await zeroRows.count(), 1, 'closed positions remain visible');

  await editValues();
  await dialog.getByRole('button', {name:'Add position to EUR test'}).click();
  await dialog.getByLabel('Instrument for EUR test').fill(eur.instrumentIsin);
  await page.getByRole('option', {name:/Example Zero ETF/}).click();
  assert.equal(await eurValue.inputValue(), '');
  assert.equal(await eurInvested.inputValue(), '');
  await eurValue.fill('61.23');
  await eurInvested.fill('50');
  await dialog.getByRole('checkbox', {name:/Choose a different history date/}).check();
  await dialog.getByLabel('Snapshot date').fill('2021-01-02');
  await reviewAndSave('Save snapshot');
  const restored = await readPositions();
  assert.equal(restored.length, 2);
  const added = restored.find(h => h.accountId === eur.accountId);
  assert.equal(added.instrumentId, eur.instrumentId);
  assert.deepEqual(amounts(added), [6123, 5000, 0]);
  const history = await page.request.post(origin + '/v1.SnapshotService/ListSnapshots', {data:{}});
  assert.equal(history.status(), 200);
  const ledger = (await history.json()).snapshots;
  const recorded = (date, currency) => ledger.find(s => s.observedOn === date && s.currency === currency);
  const current = recorded('2021-01-02', 'EUR');
  assert.equal(Number(current.portfolioMinor), 6123);
  assert.equal(Number(current.investedMinor), 5000);
  assert.equal(Number(recorded('2021-01-02', 'USD').portfolioMinor ?? 0), 0);
  assert.equal(Number(recorded('2020-01-02', 'USD').portfolioMinor ?? 0), 0, 'closing preserves history');

  await editValues();
  await eurInvested.fill('75');
  const concurrent = await page.request.post(origin + '/v1.SnapshotService/UpdateSituation', {
    data: {holdingUpdates: [{holdingId: added.id, valueMinor: '7000'}]},
  });
  assert.equal(concurrent.status(), 200);
  await dialog.getByRole('button', {name:'Update values', exact:true}).click();
  await dialog.getByText(/holding changed or unavailable/).waitFor();
  assert.deepEqual(amounts((await readPositions()).find(h => h.id === added.id)), [7000, 5000, 0]);

  // One incomplete row must never turn its entire value into profit.
  await page.route('**/v1.HoldingService/ListHoldings', async route => {
    const response = await route.fetch();
    const data = await response.json();
    const eurHolding = data.holdings.find(h => h.currency === 'EUR');
    data.holdings.push({...eurHolding, id:'9999', instrumentId:'9999', instrumentName:'Missing basis fund', pacBps:'5000', pacFrequency:'monthly',
      instrumentIsin:'IE00B4L5Y983', valueMinor:'5000', investedMinor:'0'});
    await route.fulfill({response, json:data});
  });
  await open('/investments', 'Investments');
  await page.getByRole('button', {name:'Review missing cost basis in EUR'}).click();
  // A rejected save must survive navigation until the user discards it.
  await dialog.getByRole('button', {name:'Discard draft'}).click();
  await dialog.getByLabel('Invested for Missing basis fund in EUR test').waitFor();
  assert.equal(await eurInvested.count(), 0);
  await dialog.getByRole('button', {name:'Show all'}).click();
  await eurInvested.waitFor();
  await dialog.getByRole('button', {name:'Cancel'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await page.getByText(/140.0%/).count(), 0);
  await open('/overview', 'Overview');
  await page.getByText(/Missing cost basis. Review the invested amounts/).waitFor();
  // Synthetic published lists and an assigned PAC. No live provider requests.
  let refreshed = false;
  await page.route('**/v1.InstrumentService/ImportInstruments', route => {
    assert.deepEqual(route.request().postDataJSON().isins, [added.instrumentIsin]);
    refreshed = true;
    return route.fulfill({json:{}});
  });
  const stock = {name:'Example stock', isin:'US0378331005', weightBps:'2500'};
  await page.route('**/v1.SummaryService/ListFundCompositions', route => route.fulfill({ json:{ funds:[
    {instrumentId:added.instrumentId, holdingsAsOf:'2025-03-31', holdings:[stock],
      asOf:refreshed ? '2025-05-31' : '2025-02-28', countries:[{name:'Example country',weightBps:'6000'}]},
    {instrumentId:'9999', holdingsAsOf:'2025-04-30', holdings:[{...stock, weightBps:'1000'}]},
  ]}}));
  let radarLoads = 0;
  await page.route('**/v1.SummaryService/GetGeoRadar', route => {
    radarLoads++;
    const cash = route.request().postDataJSON().includeCash;
    return route.fulfill({json:{currencies:[{currency:cash?'EUR':'USD',valueMinor:'12000',percentage:100}]}});
  });
  await open('/investments/analysis', 'Portfolio Analysis');
  await page.getByText('10.00% shared').waitFor();
  await page.getByText('Example stock', {exact:true}).waitFor();
  const coverage = page.getByRole('region',{name:'Exposure coverage'});
  await coverage.getByText('Identified · 18.8%', {exact:true}).waitFor();
  await page.getByRole('button', {name:/Compare IE00B4L5Y983 with/}).click();
  await page.getByText('After next PAC', {exact:true}).click();
  await page.getByText('Projected value').waitFor();
  await coverage.getByText('Identified · 16.2%', {exact:true}).waitFor();
  await page.getByText('Countries', {exact:true}).click();
  await page.getByText('Example country').waitFor();
  // Only the €70 fund reports countries. Its 60% weight covers €42 of the projected €170.
  await coverage.getByText('Identified · 24.7%', {exact:true}).waitFor();
  await page.getByText(/2025-02-28/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.getByRole('button', {name:'Refresh justETF for ' + added.instrumentIsin}).click();
  await page.getByText(/Reported 2025-05-31/).waitFor();
  await coverage.getByText('Identified · 24.7%', {exact:true}).waitFor();
  await coverage.getByText('Securities',{exact:true}).click();
  await coverage.getByText('Identified · 16.2%', {exact:true}).waitFor();
  const geo = page.getByRole('region',{name:'Geography and currencies'});
  await geo.getByText('USD',{exact:true}).waitFor();
  const previousLoads = radarLoads;
  await geo.getByLabel('Include cash').check();
  await geo.getByText('EUR',{exact:true}).waitFor();
  assert.equal(radarLoads, previousLoads + 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
});

test('investment workspace and local calculations', {timeout: 45000}, async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = (path, data = {}) => page.request.post(origin + '/v1.' + path, {data});
  const first = 'IE00BK5BQT80', second = 'IE00B4L5Y983';
  const account = (currency, positions) => ({
    name: currency + ' test', account_type:'broker', currency, pac_amount_minor: 10000,
    holdings: positions.map((instrument_isin, i) => ({
      instrument_isin, instrument_name: i ? 'Fund Two' : 'Fund One', instrument_type: 'etf',
      invested_minor: 10000, value_minor: 10500, pac_frequency: 'monthly', is_pac:true, pac_bps:5000,
    })),
  });
  const seed = {version:1, app:'squirrel', snapshots:[], accounts:[account('EUR',[first,second]),account('USD',[first])]};
  const restored = await post('SystemService/RestoreBackup', {backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  assert.equal(restored.status(),200);
  const holdings = async () => (await (await post('HoldingService/ListHoldings')).json()).holdings;
  const before = await holdings();
  const button = name => page.getByRole('button',{name, exact:true});
  const tab = name => page.getByRole('tab',{name,exact:true}).click();
  const mobile = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);

  await open('/investments','Investments');
  await button('Columns').click();
  await page.getByRole('checkbox',{name:'Invested',exact:true}).uncheck();
  await button('Reset columns').click();
  await page.keyboard.press('Escape');
  await button('Expand Fund One in EUR test').click();
  await page.getByText(/Position history · All EUR/).waitFor();
  await mobile();
  await page.getByLabel('Filter by currency').selectOption('EUR');
  await tab('Targets');
  const target = page.getByLabel('Target for Fund One');
  await target.fill('70');
  const help = page.getByRole('dialog',{name:'Resources'});
  const openHelp = async (label, text) => {
    const trigger = button(label);
    const original = page.url();
    await trigger.press('Enter');
    await help.getByText(text).first().waitFor();
    await page.keyboard.press('Escape');
    await help.waitFor({state:'hidden'});
    assert.equal(page.url(), original);
    assert.ok(await trigger.evaluate(el => document.activeElement === el), 'return focus to ' + label);
  };
  await openHelp('Explain drift', '+5 percentage points');
  assert.equal(await target.inputValue(), '70%');
  assert.equal(await page.getByLabel('Filter by currency').inputValue(), 'EUR');
  await page.getByLabel('Target for Fund Two').fill('30');
  await page.getByText('100.00% allocated').waitFor();
  await button('Save targets').click();
  await page.getByText(/Targets saved for EUR test/).waitFor();
  await page.reload();
  await target.waitFor();
  assert.equal(await target.inputValue(), '70%');
  assert.equal(await page.getByLabel('Filter by currency').inputValue(), 'EUR');
  await mobile();

  await button('Compare the next 12 months').click();
  const projection = page.getByRole('img',{name:/Projected position weight/});
  await projection.press('ArrowLeft');
  assert.match(await projection.getAttribute('aria-label'), /Month 11.*Saved PAC 50.0%.*Target gaps 70.0%/);
  await page.getByLabel('Skip next month').check();
  await page.getByText('Monthly weights and contributions').click();
  await mobile();
  await tab('Performance');
  const record = async (date, kind, amount) => {
    await page.getByLabel('Activity date').fill(date);
    await page.getByLabel('Activity kind').selectOption(kind);
    await page.getByLabel('Amount in EUR').fill(amount);
    await button('Record activity').click();
    await page.getByText(date + ' · ', {exact:false}).first().waitFor();
    await page.getByLabel('Amount in EUR').waitFor();
  };
  await record('2024-01-31','valuation','100');
  await record('2024-02-14','contribution','20');
  await record('2024-02-29','valuation','125');
  await page.getByLabel('Performance position').selectOption(first);
  await page.getByText('Monthly',{exact:true}).click();
  await page.getByLabel(/I checked the cash flows/).check();
  const gain = button('Net investment result · Show entries');
  const date = page.getByLabel('Date in period');
  const selectedDate = await date.inputValue();
  await page.keyboard.press('Control+h');
  const waterfall = page.getByRole('region',{name:'Performance waterfall'});
  assert.equal(await waterfall.count(),0,'Hidden balances conceal the waterfall');
  await openHelp('Explain net gain', '€65');
  assert.equal(await date.inputValue(), selectedDate);
  assert.equal(await page.getByLabel('Performance position').inputValue(), first);
  assert.equal(await gain.innerText(), '••••••');
  await page.keyboard.press('Control+h');
  await gain.filter({hasText:'€5.00'}).waitFor();
  assert.equal(await gain.innerText(), '€5.00');
  await gain.click();
  await page.getByRole('dialog').getByText('2024-02-14 · Contribution / purchase').waitFor();
  await page.keyboard.press('Escape');
  await waterfall.getByRole('button',{name:/^Contributions -€20.00/}).press('Enter');
  await page.getByRole('dialog').getByText('2024-02-14 · Contribution / purchase').waitFor();
  await page.keyboard.press('Escape');
  await button('Show calculation').click();
  assert.equal(await button('Total after External fees · Show entries').innerText(), '€5.00');
  await mobile();
  await page.route('**/v1.InstrumentService/GetInstrumentPerformance', route => route.fulfill({ json:{
    series:[{date:'2024-01-31'},{date:'2024-02-14'},{date:'2024-02-29',changeBps:'1000'}],fetchedAt:'2024-03-04',
  }}));
  await page.getByRole('combobox',{name:'ETF benchmark'}).fill('Fund Two');
  await page.getByRole('option',{name:/Fund Two · IE00B4L5Y983/}).click();
  await button('Compare returns').click();
  await page.getByText(/Benchmark gain €12.00/).waitFor();
  await page.keyboard.press('Control+h');
  await page.getByText(/Benchmark gain ••••••/).waitFor();
  await page.keyboard.press('Control+h');
  await mobile();

  await page.getByLabel('Performance position').selectOption('');
  await button('Enter 2024-02-29 close for Fund Two').click();
  assert.equal(await page.getByLabel('Activity date').inputValue(), '2024-02-29');
  assert.equal(await page.getByLabel('Amount in EUR').inputValue(), '');
  await page.getByRole('combobox',{name:'Activity position'}).and(page.locator('input[value^="Fund Two"]')).waitFor();

  const contributors = page.getByRole('region',{name:'Contributors'});
  assert.equal(await contributors.count(), 0);
  for (const [day, kind, value] of [['2024-01-31','valuation','200'], ['2024-02-29','valuation','100'],
    ['2024-02-17','dividend','3'], ['2024-02-20','fee','2']]) {
    const count = await button('Remove').count();
    await record(day, kind, value);
    await button('Remove').nth(count).waitFor();
  }
  assert.equal(await contributors.count(), 0);
  await page.getByLabel(/I checked the cash flows/).check();
  await contributors.getByText('-€94.00', {exact:true}).waitFor();
  await waterfall.getByRole('button',{name:/^Net result -€94.00/}).waitFor();
  const fundTwo = contributors.getByRole('button',{name:/Fund Two/});
  await fundTwo.press('Enter');
  const panel = contributors.getByRole('region',{name:/Fund Two/});
  await panel.getByText('Change after flows').waitFor();
  for (const amount of ['-€100.00', '€3.00', '-€2.00', '-€99.00'])
    await panel.getByText(amount, {exact:true}).waitFor();
  assert.equal(await page.getByLabel('Performance position').inputValue(), '');
  await mobile();
  await page.keyboard.press('Control+h');
  assert.doesNotMatch(await contributors.innerText(), /€/);
  await page.keyboard.press('Control+h');
  await panel.getByRole('button',{name:'View position'}).click();
  assert.equal(await page.getByLabel('Performance position').inputValue(), second);
  assert.equal(await page.getByLabel(/I checked the cash flows/).isChecked(), false);

  const requests = [];
  await page.route('**/v1.InstrumentService/LookupInstrument', route => {
    const {query} = route.request().postDataJSON();
    requests.push(query);
    if (query === second && requests.filter(q => q === second).length === 1)
      return route.fulfill({status:404,json:{code:'not_found',message:'Missing'}});
    return route.fulfill({json:{}});
  });
  const funds = before.filter(h => h.currency === 'EUR').map(h => ({instrumentId:h.instrumentId,
    asOf:'2025-02-28', sectors:[{name:'Software', weightBps:h.instrumentIsin === first ? '6000' : '2000'}],
    holdingsAsOf:'2025-01-31', holdings:[{name:'Example stock', isin:'US0378331005', weightBps:'1000'}]}));
  await page.route('**/v1.SummaryService/ListFundCompositions', route => route.fulfill({json:{funds}}));
  await tab('Portfolio Analysis');
  await button('Refresh ETF profiles').click();
  await button('Retry remaining (1)').click();
  await page.getByText(/1 of 1 refreshed/).waitFor();
  assert.equal(requests.length, 3);
  assert.equal(requests[2], second);
  await openHelp('Explain overlap', /3 percentage points.*€80/);
  assert.equal(requests.length, 3);
  await page.getByText('Sectors', {exact:true}).click();
  const sectorTotal = page.getByText('€84.00 · 40.0%', {exact:true});
  await sectorTotal.waitFor();
  await page.getByText('By fund', {exact:true}).click();
  await page.getByText(/^Fund One · €63.00 .*30.00% of portfolio/).waitFor();
  const segment = page.getByRole('button', {name:/^Software · Fund One · €63.00/});
  await segment.hover();
  await page.getByRole('tooltip').getByText(/30.00% of portfolio.*60.00% of position.*2025-02-28/).waitFor();
  await segment.press('Enter');
  assert.equal(await segment.getAttribute('aria-pressed'), 'true');
  await sectorTotal.waitFor();
  await mobile();
  const highlight = page.getByLabel('Highlight a position');
  await highlight.selectOption(funds.find(f => f.sectors[0].weightBps === '2000').instrumentId);
  await page.getByText(/^Fund Two · €21.00 .*10.00% of portfolio/).first().waitFor();
  await page.keyboard.press('Control+h');
  await page.getByRole('button', {name:/^Software · Fund Two · ••••••/}).waitFor();
  assert.equal(await page.getByText(/€21.00/).count(), 0);
  await page.keyboard.press('Control+h');
  await page.getByText('After next PAC', {exact:true}).click();
  await page.getByText('€124.00 · 40.0%', {exact:true}).waitFor();
  await page.getByText('Securities', {exact:true}).click();
  await page.getByText(/^Fund Two · €15.50 .*2025-01-31/).first().waitFor();
  await page.getByRole('button', {name:/^Unknown · Fund Two · €139.50/}).click();
  assert.equal(await highlight.inputValue(), '');
  await button('Trace US0378331005').click();
  await page.getByRole('region',{name:'Exposure to US0378331005'}).getByText('Identified today').waitFor();
  await mobile();
  await tab('Holdings & PAC');
  assert.equal(new URL(page.url()).searchParams.get('isin'), null);
  await page.getByText('Target 70.00%',{exact:true}).first().waitFor();
  await page.getByText('Drift -20.00 pp',{exact:true}).first().waitFor();
  await button('Expand Fund One in EUR test').click();
  await page.getByText('Fund weights · 2025-01-31').first().waitFor();
  await page.getByRole('link',{name:'Performance',exact:true}).first().click();
  await page.getByLabel('Performance position').waitFor();
  assert.equal(await page.getByLabel('Performance position').inputValue(), first);
  assert.deepEqual(await holdings(),before);
  await open('/agent','Agent');
  assert.ok(await button('Most overlap').isHidden());
  await button('Quick checks').click();
  await button('Most overlap').click();
  await page.getByText(/10.00% shared · 2 of 2 ETFs comparable/).waitFor();
  await button('PAC preview').click();
  await page.getByLabel('Preview monthly budget').fill('50');
  await mobile();
  assert.deepEqual(errors,[]);
});

test('ETF Explorer shares Finder actions and keeps the category through detail navigation', async t => {
  const {page, open, errors} = await portfolioOnPhone(t);
  await open('/instruments?finder=discover', 'No ETFs to explore yet');
  const first = 'IE0000000001', second = 'IE0000000002';
  const instruments = [first, second, 'IE0000000003'].map((isin, i) => ({
    id: String(i + 1), isin, name: ['Atlas World', 'Atlas Global', 'Atlas Bonds'][i],
    instrumentType: 'etf', assetClass: i === 2 ? 'bond' : 'equity', ucits: true, dataStatus: 'enriched',
    indexName: ['World Index', 'Global Index', 'Aggregate Index'][i], terBps: '15', trackingErrorBps: '0',
  }));
  await page.route('**/v1.InstrumentService/ListInstruments', route => route.fulfill({json: {instruments}}));
  let releaseStar;
  const waitStar = new Promise(resolve => { releaseStar = resolve; });
  const updates = [];
  await page.route('**/v1.InstrumentService/StarInstrument', async route => {
    const {isin, starred} = route.request().postDataJSON();
    updates.push([isin,!!starred]);
    if (updates.length === 1) await waitStar;
    if (updates.length === 2) return route.fulfill({status:503,json:{code:'unavailable',message:'Star failed'}});
    return route.fulfill({json: {}});
  });
  await page.route('**/v1.InstrumentService/GetInstrument*', route => route.fulfill({json: {}}));
  await open('/instruments', 'Instrument finder');
  await page.getByLabel('Search catalog',{exact:true}).fill('Bonds');
  await page.getByRole('tab', {name: 'Discover'}).click();
  await page.getByText('Atlas World', {exact: true}).waitFor();
  await page.getByText('Tracking difference — · Error 0.00%').first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.getByRole('button', {name: 'Star ' + first, exact: true}).click();
  const unstar = page.getByRole('button', {name: 'Unstar ' + first});
  await unstar.waitFor();
  assert.ok(await unstar.isDisabled(),'prevent overlapping writes to one favorite');
  releaseStar();
  await page.getByRole('button',{name:'Details for Atlas World'}).click();
  const removeStar = page.getByRole('button',{name:'Remove from starred'});
  let catalogReads = 0;
  page.on('request', r=>{ if (r.url().endsWith('/ListInstruments')) catalogReads++; });
  await removeStar.click();
  await page.getByText('Star failed',{exact:true}).waitFor();
  await removeStar.click();
  await page.getByRole('button',{name:'Star this instrument'}).waitFor();
  await page.getByRole('button',{name:'Back to finder'}).click();
  await page.getByRole('button',{name:'Star '+first,exact:true}).waitFor();
  assert.deepEqual(updates,[[first,true],[first,false],[first,false]]);
  assert.equal(catalogReads,0);
  for (const isin of [first, second]) await page.getByRole('checkbox', {name: 'Select ' + isin + ' for comparison'}).check();
  await page.getByRole('button', {name: 'Compare 2 Selected Side-by-Side'}).click();
  await page.getByRole('dialog').getByText('Atlas Global').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', {name: 'All instruments'}).click();
  assert.equal(await page.getByLabel('Search catalog',{exact:true}).inputValue(), 'Bonds');
  await page.getByRole('tab', {name: 'Discover'}).click();
  await page.getByRole('button', {name: /Fixed income/}).click();
  const failComparison = () => page.route('**/v1.InstrumentService/GetInstrumentAlternatives', r => r.fulfill({
    status:503, json:{code:'unavailable',message:'Comparison offline'},
  }), {times:1});
  await failComparison();
  await page.clock.setFixedTime(new Date('2024-03-31T12:00:00Z'));
  await page.route('**/v1.InstrumentService/GetInstrumentPerformance', route => route.fulfill({ json:{
    series:[{date:'2024-01-31'},{date:'2024-02-14',changeBps:'1000'},{date:'2024-02-29',changeBps:'1500'},{date:'2024-03-01',changeBps:'2100'}],
  }}));
  await page.route('**/v1.InstrumentService/GetInstrumentRiskMetrics',route=>route.fulfill({json:{
    metrics:{volatility:0.1234,sharpe:0,sortino:-0.125},pointCount:3,currency:'EUR',
  }}));
  await page.getByRole('button', {name: 'Details for Atlas Bonds'}).click();
  const metric = label => page.locator('.metric-card').filter({has:page.getByText(label,{exact:true})});
  await metric('Volatility').getByText('12.34%').waitFor();
  await metric('Sharpe ratio').getByText('0.00',{exact:true}).waitFor();
  await metric('Sortino ratio').getByText('-0.13',{exact:true}).waitFor();
  await metric('CAGR').getByText('Needs at least one year of history').waitFor();
  await metric('CAGR').getByText('—',{exact:true}).waitFor();
  const periodRequest = page.waitForRequest('**/v1.InstrumentService/GetInstrumentRiskMetrics');
  await page.getByRole('button',{name:'1M',exact:true}).click();
  assert.equal((await periodRequest).postDataJSON().startDate,'2024-02-29');
  const chartDate = page.getByLabel('Chart start date', {exact:true});
  await chartDate.fill('2024-02-15');
  await page.getByText('+10.0%', {exact:true}).first().waitFor();
  await chartDate.fill('2024-03-01');
  await page.getByText('0.0%', {exact:true}).first().waitFor();
  await page.getByRole('button',{name:'Clear chart start date'}).click();
  assert.equal(await chartDate.inputValue(), '');
  const comparisonError = page.getByRole('alert').filter({hasText:'Comparison offline'});
  await comparisonError.waitFor();
  const toggle = page.getByRole('button',{name:'Toggle alternatives table'});
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await page.getByText(/top composite score|No higher-scoring|0 higher-scoring/).count(),0);
  await comparisonError.getByRole('button',{name:'Retry'}).click();
  await page.getByText(/No higher-scoring similar ETFs/).waitFor();
  await page.getByRole('button', {name: 'Back to finder'}).click();
  await page.getByRole('button', {name: 'Details for Atlas Bonds'}).waitFor();
  await page.setViewportSize({width: 1366, height: 900});
  await page.reload();
  await page.getByRole('button', {name: 'Details for Atlas Bonds'}).waitFor();
  await failComparison();
  await page.goto(new URL('/instruments?similarity='+first,page.url()).href);
  await comparisonError.waitFor();
  assert.equal(await page.getByText(/No comparable instruments|0 comparable instruments/).count(),0);
  await comparisonError.getByRole('button',{name:'Retry'}).click();
  await page.getByText('No comparable instruments',{exact:true}).waitFor();
  assert.deepEqual(errors, []);
});

test('first paint reserves the same content width as the loaded workspace', async t => {
  const {page, origin} = await portfolioOnPhone(t);
  for (const [width, collapsed, left] of [[1366,false,256],[1366,true,70],[390,false,0]]) {
    await page.setViewportSize({width,height:900});
    if (page.url().startsWith(origin)) await page.evaluate(flag => localStorage.setItem('squirrel.sidebarCollapsed', String(flag)), collapsed);
    const gate = Promise.withResolvers();
    const hold = async route => { await gate.promise; await route.continue(); };
    await page.route('**/v1.SummaryService/GetSummary', hold, {times: 1});
    try {
      await page.goto(origin+'/investments');
      const skeleton = page.getByRole('status',{name:'Loading portfolio'});
      await skeleton.waitFor();
      const bounds = await skeleton.boundingBox();
      const cards = await skeleton.locator('.metric').evaluateAll(nodes=>nodes.slice(0,4).map(n=>n.getBoundingClientRect().top));
      assert.equal(new Set(cards).size,width===390 ? 4 : 1,'Skeleton card rows');
      assert.equal(bounds.x, left + (width === 390 ? 12 : 24));
      assert.equal(bounds.width, width - left - (width === 390 ? 24 : 48));
    } finally {
      gate.resolve();
    }
    await page.getByText('Investments',{exact:true}).first().waitFor();
    const main = page.getByRole('main');
    assert.equal((await main.boundingBox()).x,left);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.equal(await main.getByRole('button',{name:'',exact:true}).count(),0,'Unlabelled action');
    assert.equal(await main.getByRole('combobox',{name:'',exact:true}).count(),0,'Unlabelled filter');
  }
});

test('review activity, holdings and snapshot together without implicit cash or PAC changes', {timeout: 30000}, async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin + '/v1.' + path, {data});
    assert.equal(response.status(), 200, path);
    return response.json();
  };
  const isin = 'IE00BK5BQT80';
  const seed = {version:1, app:'squirrel', snapshots:[], accounts:[{
    name:'Demo', account_type:'broker', currency:'EUR', balance_minor:777, pac_amount_minor:2000,
    holdings:[{instrument_isin:isin, instrument_name:'Fund', instrument_type:'etf', invested_minor:9000,
      value_minor:10000, pac_frequency:'monthly', is_pac:true, pac_bps:10000}],
  }]};
  await post('SystemService/RestoreBackup', {backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const holding = async () => (await post('HoldingService/ListHoldings')).holdings[0];
  const before = await holding();
  const account = {accountId:before.accountId, currency:'EUR'};
  const ledger = async () => (await post('HoldingService/ListInvestmentRecords',account)).activity;
  await post('HoldingService/AddInvestmentActivity',{...account, entry:{isin, observedOn:'2024-01-31',kind:'valuation',amountMinor:'10000'}});

  await open('/investments','Investments');
  const dialog = page.getByRole('dialog');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const edit = async () => {
    await page.getByRole('button',{name:'Update values',exact:true}).click();
    await button('Activity for Fund in Demo').click();
    await dialog.getByText('Prior close · 2024-01-31 · €100.00').waitFor();
  };
  await edit();
  await button('Record closing value').click();
  await dialog.getByLabel('Activity date 1 for Fund in Demo').fill('2024-01-31');
  await dialog.getByText(/Already recorded/).waitFor();
  assert.ok(await button('Update values').isDisabled());
  await button('Cancel').click();
  await dialog.waitFor({state:'hidden'});
  assert.equal((await ledger()).length,1);
  assert.deepEqual(await holding(),before);

  await edit();
  await dialog.getByLabel('Value for Fund in Demo').fill('125');
  await dialog.getByLabel('Invested for Fund in Demo').fill('110');
  await dialog.getByLabel(/Choose a different history date/).check();
  await dialog.getByLabel('Snapshot date').fill('2024-02-29');
  await button('Add movement').click();
  await dialog.getByLabel('Activity date 1 for Fund in Demo').fill('2024-02-14');
  await dialog.getByLabel('Activity amount 1 for Fund in Demo').fill('20');
  await button('Record closing value').click();
  assert.equal(await dialog.getByLabel('Activity date 2 for Fund in Demo').inputValue(), '2024-02-29');
  const reviewed = dialog.getByLabel(/I reviewed/);
  assert.ok(await button('Save snapshot').isDisabled());
  await reviewed.check();
  await dialog.getByText(/Net result €5.00/).waitFor();
  await button('Add movement').click();
  assert.ok(!await reviewed.isChecked());
  await dialog.getByLabel('Activity type 3 for Fund in Demo').selectOption('dividend');
  await dialog.getByLabel('Activity amount 3 for Fund in Demo').fill('2');
  await reviewed.check();
  await dialog.getByText(/Net result €7.00/).waitFor();
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  await button('Save snapshot').click();
  await dialog.waitFor({state:'hidden'});
  const after = await holding();
  assert.deepEqual([after.valueMinor, after.investedMinor, after.pacBps], ['12500','11000',before.pacBps]);
  assert.deepEqual((await ledger()).map(e => [e.kind,e.amountMinor]),
    [['valuation','10000'],['contribution','2000'],['dividend','200'],['valuation','12500']]);
  const [snapshot] = (await post('SnapshotService/ListSnapshots')).snapshots;
  assert.deepEqual([snapshot.cashMinor,snapshot.portfolioMinor,snapshot.observedOn],['777','12500','2024-02-29']);
  assert.deepEqual(errors,[]);
});

test('quick entry reconciles one statement, skips duplicate activity and checks only supplied fields', {timeout:30000}, async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin + '/v1.' + path, {data});
    assert.equal(response.status(),200,path);
    return response.json();
  };
  const first = 'IE00BK5BQT80', second = 'IE00B4L5Y983';
  const account = name => ({name,account_type:'broker',currency:'EUR',balance_minor:800,
    holdings:[first,second].map((instrument_isin,i) => ({
      instrument_isin, instrument_name:i ? 'Fund Two' : 'Fund One', instrument_type:'etf',
      invested_minor:i ? 0 : 10000, value_minor:i ? 0 : 10100, pac_frequency:'monthly',
    }))});
  const seed = {version:1, app:'squirrel', snapshots:[], accounts:[account('Broker A'),account('Broker B')]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const holdings = async () => (await post('HoldingService/ListHoldings')).holdings;
  const before = await holdings();
  const id = before.find(h => h.accountName === 'Broker A').accountId;
  const scope = {accountId:id,currency:'EUR'};
  const date = '2024-01-31';
  await post('HoldingService/AddInvestmentActivity',{...scope,entry:{isin:first, observedOn:date,kind:'contribution',amountMinor:'500'}});
  await open('/investments','Investments');
  const dialog = page.getByRole('dialog');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const begin = async () => {
    await page.getByRole('button',{name:'Update values',exact:true}).click();
    await button('Quick entry').click();
    await dialog.getByLabel('Statement account').selectOption(id);
  };
  await page.getByRole('button',{name:'Quick entry for Broker A'}).click();
  assert.equal(await dialog.getByLabel('Statement account').inputValue(),id);
  assert.equal(await dialog.getByLabel('New value for cash').count(),0);
  const value = dialog.getByLabel('New value for Fund One');
  const total = dialog.getByLabel('Bank total (optional)');
  await button('Use saved value for Fund One').click();
  assert.equal(await value.inputValue(),'101.00');
  await value.fill('2000');
  await value.press('Enter');
  assert.ok(await dialog.getByLabel('New value for Fund Two').evaluate(el => el === document.activeElement));
  await total.fill('200');
  await dialog.getByText(/misplaced zero in Fund One/).waitFor();
  assert.ok(await button('Review (1)').isDisabled());
  await value.fill('200,00');
  await dialog.getByLabel('Include gain / loss in EUR').check();
  await dialog.getByLabel('Gain or loss for Fund One',{exact:true}).fill('12,45');
  await button('Switch gain or loss for Fund One').click();
  await dialog.getByText(/Matches the bank total/).waitFor();
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  await button('Review (1)').click();
  await dialog.getByText('Investments match bank total · €200.00').waitFor();
  assert.ok(await button('Quick entry').getByText('Quick entry',{exact:true}).evaluate(el => el.scrollWidth <= el.clientWidth));
  await dialog.getByText('Invested €100.00 → €212.45').waitFor();
  await button('Edit pending Fund One in Broker A').click();
  assert.match(await dialog.getByLabel('Invested for Fund One in Broker A').inputValue(),/212.45/);
  await dialog.getByLabel('Value for Fund One in Broker A').fill('201');
  await dialog.getByText(/Check investments €201.00/).waitFor();
  assert.ok(await button('Update values').isDisabled());
  await button('Cancel').click();
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(await holdings(),before);

  await begin();
  await dialog.getByText('Paste values',{exact:true}).click();
  const paste = dialog.getByLabel('ISIN · Value',{exact:true});
  await paste.fill(first+';1.234,56\nUNKNOWN;0');
  await dialog.getByText(/No matching active holding/).waitFor();
  assert.ok(await button('Review (1)').isDisabled());
  await button('Clear inputs').click();
  const file = page.waitForEvent('filechooser');
  await button('Choose CSV').click();
  await (await file).setFiles({name:'values.csv',mimeType:'text/csv',
    buffer:Buffer.from('ISIN;Value\n'+first+';1.234,56\n'+second+';0')});
  await dialog.getByText('Confirm',{exact:true}).waitFor();
  await total.fill('1.234,56');
  await dialog.getByLabel(/Also record entered/).check();
  await dialog.getByLabel('Closing date').fill(date);
  await button('Review (2)').click();
  await button('Quick entry').click();
  await dialog.getByText('Activity',{exact:true}).click();
  const movements = dialog.getByLabel('ISIN · Date · Type · Amount');
  await movements.fill(first+';'+date+';buy;6');
  await dialog.getByText(/Different daily total/).waitFor();
  await movements.fill(first+';'+date+';buy;5\n'+first+';'+date+';dividend;2,25');
  await dialog.getByText('Already recorded',{exact:true}).waitFor();
  await button('Review (1)').click();
  await dialog.getByLabel(/I reviewed/).check();
  await button('Update values').click();
  await dialog.waitFor({state:'hidden'});
  const saved = await holdings();
  // Currency-wide weights change when the other account's market value changes.
  const untouched = rows => rows.filter(h => h.accountId !== id).map(({actualBps,...fields}) => fields);
  assert.deepEqual(untouched(saved),untouched(before));
  const own = saved.filter(h => h.accountId === id);
  assert.equal(own.length,2);
  assert.ok(own.every(h => h.valueConfirmedAt && !h.investedConfirmedAt));
  assert.equal(own.find(h => h.instrumentIsin === first).valueMinor,'123456');
  const {activity} = await post('HoldingService/ListInvestmentRecords',scope);
  assert.equal(activity.length,4);
  assert.equal(activity.find(e => e.kind === 'dividend').amountMinor,'225');
  assert.deepEqual(errors,[]);
});

test('switching models only saves a verified live model and context', async t => {
  const {page, open} = await portfolioOnPhone(t);
  let live = 'first';
  await page.route('**/api/config/ai', async route => {
    const cfg = await (await route.fetch()).json();
    await route.fulfill({ json: { ...cfg, local_ready: true, local_model: live, local_context_size: 8192, local_endpoint: cfg.endpoint } });
  });
  await page.route('**/v1.SystemService/ListAIModels', route => route.fulfill({json:{
    models:['first','second'].map(id => ({id, name:id, filename:id+'.gguf', isDownloaded:true})),
  }}));
  let attempts = 0;
  await page.route('**/v1.SystemService/RestartLocalServer', async route => {
    assert.equal(route.request().postDataJSON().modelFilename, 'second.gguf');
    if (++attempts === 2) live = 'second';
    await route.fulfill({json:{success:true, actualNCtx:8192}});
  });
  await open('/agent','Agent');
  await page.getByText('first',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Settings',exact:true}).last().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Model',{exact:true}).click();
  await page.getByRole('option',{name:'second'}).click();
  const change = dialog.getByRole('button',{name:'Switch model'});
  await change.click();
  await dialog.getByText(/Could not confirm/).waitFor();
  await dialog.getByText(/Running · first/).waitFor();
  await change.click();
  await dialog.waitFor({state:'hidden'});
  await page.getByText('second',{exact:true}).waitFor();
  await page.getByText('local · 8K',{exact:true}).waitFor();
});

test('agent typesets saved formulas, preserving literal code and dollar prices', async t => {
  const {page, origin} = await portfolioOnPhone(t);
  const formula = String.raw`$$

\frac{\text{Annual interest}}{365} = \frac{€365 \times 0.02}{365} ≈ €0.02

$$`;
  const content = [formula, String.raw`Inline \(x^2\)`, 'Prices $12 and $15.', '`$$raw$$`', '\u0060\u0060\u0060txt\n$$example$$\n\u0060\u0060\u0060'].join('\n');
  const chat = {id:'math', title:'Math', messages:[{role:'assistant', content}]};
  const saved = await page.request.post(origin + '/v1.SystemService/SaveChatSession', {data:chat});
  assert.equal(saved.status(), 200);
  await page.goto(origin+'/agent?session=math');
  await page.getByText('Prices $12 and $15.', {exact:true}).waitFor();
  await page.locator('math msup').waitFor();
  assert.equal(await page.locator('math mfrac').count(), 2);
  await page.getByText('$$raw$$',{exact:true}).waitFor();
  await page.getByText('$$example$$',{exact:true}).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
});

test('backtest heatmap explains balance changes and links the same dates on both charts', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const seed = {version:1, app:'squirrel', snapshots:[], accounts:[{
    name:'Test PAC', account_type:'broker', currency:'EUR', pac_amount_minor:50000,
    holdings:[{instrument_isin:'IE00BK5BQT80', instrument_name:'Test fund', instrument_type:'etf',
      pac_frequency:'monthly', is_pac:true, pac_bps:10000}],
  }]};
  const restored = await page.request.post(origin + '/v1.SystemService/RestoreBackup',
    {data:{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')}});
  assert.equal(restored.status(), 200);
  const series = [
    {date:'2024-03-31', value:10000, contributed:10000, index:1},
    {date:'2024-04-01', value:10500, contributed:10500, index:1},
    {date:'2024-04-30', value:10400, contributed:10500, index:104/105},
    {date:'2024-05-01', value:10900, contributed:11000, index:104/105},
  ];
  await page.route('**/v1.InstrumentService/GetInstrumentPerformance', route => route.fulfill({json:{series:[]}}));
  await page.route('**/v1.BacktestService/RunBacktest', route => route.fulfill({json:{
    startDate:series[0].date, endDate:series.at(-1).date, currency:'EUR',
    portfolios:[{id:'one',name:'First plan',series},{id:'two',name:'Second plan',series}],
    combined:{id:'combined', name:'Simulation', series, metrics:{volatility:0.1234,sharpe:0}, maxDrawdown:0.05, years:[{year:2024, partial:true, returnValue:-1/105}],
      months:[{year:2024,month:3,partial:true},{year:2024,month:4,returnValue:-1/105},{year:2024,month:5,partial:true}]},
  }}));
  await open('/backtest', 'Portfolio backtest');
  const run = page.getByRole('button',{name:'Run backtest'});
  await run.click();
  const volatility = page.locator('.metric-card').filter({hasText:'Volatility'});
  await volatility.getByText('12.34%').waitFor();
  await page.mouse.move(1,1);
  await page.locator('.metric-card').filter({hasText:'CAGR'}).press('Tab');
  await page.getByRole('tooltip').filter({hasText:/Sample standard deviation/}).waitFor();
  await page.locator('.metric-card').filter({hasText:'Max drawdown'}).getByText('5.00%').waitFor();
  await page.keyboard.press('Escape');
  const april = page.getByRole('button',{name:/Apr 2024 · -0.95% · Complete/});
  await april.click();
  const panel = page.getByRole('region',{name:'Breakdown for Apr 2024'});
  await panel.getByText('Balance change €400.00').waitFor();
  await page.getByRole('combobox',{name:'Portfolio analysis'}).click();
  await page.getByRole('option',{name:'Simulation'}).click();
  assert.ok(await panel.isVisible(), 'reselecting the same portfolio keeps the inspected month');
  await panel.getByText('Strategy return -0.95%').waitFor();
  await panel.getByText('-€100.00', {exact:true}).waitFor();
  await panel.getByText('€500.00', {exact:true}).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await panel.getByRole('link',{name:'View performance'}).click();
  await page.locator('#backtest-performance').getByRole('link',{name:/2024-03-31 → 2024-04-30/}).click();
  assert.equal(await page.locator('#backtest-drawdown svg rect, #backtest-performance svg rect').count(), 2);
  await april.press('ArrowLeft');
  await page.getByText(/first value already includes/).waitFor();
  await page.keyboard.press('ArrowRight');
  await panel.waitFor();
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  await april.press('Enter');
  await page.keyboard.press('Control+h');
  await panel.getByText(/Balance change ••••••/).waitFor();
  assert.doesNotMatch(await panel.innerText(), /€/);
  await panel.getByRole('button',{name:'Next →'}).click();
  await page.getByText('May 2024 · Partial month').waitFor();
  await run.click();
  await page.getByText('May 2024 · Partial month').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
});

test('Resources opens every guide link locally, by search and from the sidebar', {timeout: 45000}, async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const external = [];
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  const reader = page.getByRole('dialog',{name:'Resources'});
  const search = reader.getByLabel('Search resources');
  await page.route('**/api/config/ai', route => route.fulfill({json:{provider:'local',endpoint:'http://127.0.0.1:7342/v1',model:'offline',local_ready:false}}));
  await open('/overview?resource=missing', 'Overview');
  await search.fill('drift');
  await reader.getByRole('button',{name:'Allocation',exact:true}).click();
  await reader.getByText('+5 percentage points').waitFor();
  await reader.getByText(/connect a model/).waitFor();
  assert.equal(await reader.getByRole('button',{name:'Send question'}).count(), 0);
  await reader.getByRole('button',{name:'All topics'}).click();
  assert.equal(await search.inputValue(), 'drift');
  await search.clear();
  const guide = await readFile(new URL('../docs/investing-guide.md', import.meta.url), 'utf8');
  const topics = [...guide.matchAll(/\[([^\]]+)\]\(#([a-z0-9-]+)\)/g)];
  assert.equal(topics.length, 15);
  assert.deepEqual(await reader.locator('.resource-item').allTextContents(), topics.map(m => m[1]));
  for (const [, title, id] of topics) {
    await page.goto(origin + '/overview?resource=' + id);
    await reader.getByRole('heading',{name:title,exact:true}).waitFor();
    await reader.getByRole('link').first().waitFor();
  }
  await reader.getByRole('button',{name:'Close resources'}).click();
  await reader.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('button',{name:'Resources',exact:true}).click();
  await search.waitFor();
  await page.keyboard.press('Escape');
  await reader.waitFor({state:'hidden'});
  await page.setViewportSize({width:1400,height:910});
  await page.keyboard.press('Control+k');
  const palette = page.getByPlaceholder(/Search actions/);
  await palette.fill('XIRR');
  await palette.press('Enter');
  await reader.getByRole('heading',{name:'Return measures'}).waitFor();
  await reader.getByText(/annualized investor return/).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('resource'), 'return-measures');
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
});

test('topic explanation sends only the reviewed excerpt and question from a private account', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin + '/v1.' + path, {data});
    assert.equal(response.status(), 200, path);
    return response.json();
  };
  const isin = 'IE00BK5BQT80';
  const seed = {version:1, app:'squirrel', snapshots:[], accounts:[{
    name:'Private broker', account_type:'broker', currency:'EUR', pac_amount_minor:50000,
    holdings:[isin,'IE00B4L5Y983'].map((instrument_isin,i) => ({
      instrument_isin, instrument_name:'Private fund '+i, instrument_type:'etf',
      invested_minor:9000, value_minor:12345678, pac_frequency:'monthly', is_pac:true, pac_bps:5000,
    })),
  }]};
  await post('SystemService/RestoreBackup', {backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const {holdings} = await post('HoldingService/ListHoldings');
  const scope = {accountId:holdings[0].accountId, currency:'EUR'};
  await post('HoldingService/SaveAllocationTargets', {...scope, targets:holdings.map((h,i) => ({
    holdingId:h.id, instrumentId:h.instrumentId, weightBps:i ? 3769 : 6231,
  }))});
  await post('HoldingService/AddInvestmentActivity', {...scope, entry:{isin, observedOn:'2024-01-31',kind:'contribution',amountMinor:'784321'}});
  await post('SystemService/SaveChatSession', {id:'private', title:'Old chat', messages:[{role:'user', content:'Earlier secret', timestamp:'10:00'}]});
  const sessions = await post('SystemService/ListChatSessions');

  const calls = [];
  const model = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push({url:req.url, body});
    if (calls.length === 1) return res.writeHead(503).end('Private provider error');
    res.end(JSON.stringify({choices:[{message:{content:'Example answer.'}}]}));
  });
  model.listen(0,'127.0.0.1');
  await once(model,'listening');
  t.after(() => model.close());
  const endpoint = 'http://127.0.0.1:' + model.address().port + '/v1';
  await page.route('**/api/config/ai', route => route.fulfill({json:{provider:'custom',endpoint,model:'Guide model'}}));
  const requests = [];
  page.on('request', req => {
    if (req.url().endsWith('/ExplainTopic')) requests.push(req.postDataJSON());
  });
  await open('/investments/targets', 'Allocation targets');
  await page.getByText('Private broker · EUR',{exact:true}).first().waitFor();
  const target = page.getByLabel('Target for Private fund 0');
  await target.fill('61');
  await page.getByRole('button',{name:'Explain drift'}).click();
  const reader = page.getByRole('dialog',{name:'Resources'});
  const click = name => reader.getByRole('button',{name, exact:true}).click();
  await click('Monthly PAC');
  const excerpt = 'Monthly PAC\n' + await reader.getByText(/Where will the next contribution go/).evaluate(el => el.parentElement.textContent);
  await click('Explain this topic');
  const source = reader.getByRole('link',{name:'Source · Monthly PAC'});
  assert.equal(await source.getAttribute('href'), '?resource=monthly-pac');
  await reader.getByText('Guide model',{exact:true}).waitFor();
  await reader.getByText(excerpt,{exact:true}).waitFor();
  await click('Cancel');
  await click('Explain this topic');
  const input = reader.getByLabel('Your question');
  await input.fill('  ');
  assert.ok(await reader.getByRole('button',{name:'Send question'}).isDisabled());
  const question = 'What does a PAC share mean?';
  await input.fill(question);
  assert.equal(requests.length, 0);
  assert.equal(calls.length, 0);
  await click('Send question');
  await reader.getByText(/No explanation received/).waitFor();
  assert.equal(await input.inputValue(), question);
  assert.doesNotMatch(await reader.innerText(), /Private provider error/);
  await click('Send question');
  await reader.getByText('Example answer.').waitFor();
  assert.equal(calls.length, 2);
  assert.equal(requests.length, 2);
  for (const request of requests) assert.deepEqual(request,{provider:'custom',endpoint,model:'Guide model',excerpt,question});
  for (const {url,body} of calls) {
    assert.equal(url,'/v1/chat/completions');
    assert.doesNotMatch(body,/Private broker|Private fund|IE00BK5BQT80|12345678|6231|3769|784321|Earlier secret|Old chat/);
    const payload = JSON.parse(body);
    assert.deepEqual(Object.keys(payload).sort(), ['max_tokens','messages','model','stream']);
    assert.equal(payload.messages.length, 2);
    assert.deepEqual(payload.messages[1], {role:'user',content:'Guide excerpt:\n'+excerpt+'\n\nQuestion:\n'+question});
  }
  assert.ok(await reader.evaluate(el => el.scrollWidth <= el.clientWidth));
  await source.click();
  await reader.getByRole('link',{name:/Investor.gov/}).waitFor();
  await click('Close resources');
  assert.equal(await target.inputValue(),'61%');
  assert.deepEqual(await post('SystemService/ListChatSessions'), sessions);
  assert.deepEqual(errors,[]);
});

test('exposure coverage explains partial and missing reports across dimensions and PAC scenarios', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const isins = ['IE00BK5BQT80','IE00B4L5Y983','IE00B3XXRP09'];
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[{
    name:'Broker',account_type:'broker',currency:'EUR',pac_amount_minor:50000,
    holdings:isins.map((instrument_isin,i) => ({
      instrument_isin, instrument_name:['World fund','Regional fund','New fund'][i],instrument_type:'etf',
      value_minor:[1000000,200000,0][i],invested_minor:[900000,200000,0][i],
      pac_frequency:'monthly',is_pac:i !== 1,pac_bps:[8000,0,2000][i],
    })),
  }]};
  const restore = await page.request.post(origin+'/v1.SystemService/RestoreBackup',
    {data:{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')}});
  assert.equal(restore.status(),200);
  const holdings = async () => (await (await page.request.post(origin+'/v1.HoldingService/ListHoldings',{data:{}})).json()).holdings;
  const before = await holdings();
  const id = i => before.find(h => h.instrumentIsin === isins[i]).instrumentId;
  await page.route('**/v1.SummaryService/ListFundCompositions', route => route.fulfill({json:{funds:[
    {instrumentId:id(0), holdingsAsOf:'2025-02-28', holdings:[{name:'Example stock',isin:'US0378331005',weightBps:'6000'}],
      asOf:'2025-01-31', countries:[{name:'Italy',weightBps:'10000'}]},
    {instrumentId:id(2), countries:[{name:'Italy',weightBps:'5000'}]},
  ]}}));
  await page.route('**/v1.SummaryService/ListFundCompositions', route => route.fulfill({
    status:503, json:{code:'unavailable',message:'Offline'},
  }), {times:1});
  await open('/investments/analysis','Portfolio Analysis');
  const coverage = page.getByRole('region',{name:'Exposure coverage'});
  const show = text => page.getByText(text,{exact:true}).first().waitFor();
  await show('Could not load fund breakdowns');
  assert.equal(await page.getByText(/ETF profile missing/).count(),0);
  assert.doesNotMatch(await coverage.innerText(), /Unknown/);
  let portfolioReads = 0;
  page.on('request', r => { if (r.url().endsWith('/GetSummary')) portfolioReads++; });
  await page.getByRole('button',{name:'Retry',exact:true}).click();
  await show('Partial report · €4,000.00 unknown (40.00%)');
  assert.equal(portfolioReads,0,'retry only the failed breakdown request');
  await show('ETF profile missing · €2,000.00 unknown (100.00%)');
  await show('No security breakdown · €0.00 unknown (100.00%)');
  await coverage.getByText('Identified · 50.0%').waitFor();
  assert.equal(await coverage.getByText('€6,000.00').count(),2);
  await page.getByText('After next PAC',{exact:true}).click();
  await show('Partial report · €4,160.00 unknown (40.00%)');
  await show('No security breakdown · €100.00 unknown (100.00%)');
  await coverage.getByText('€6,240.00').waitFor();
  await coverage.getByText('€6,260.00').waitFor();
  await coverage.getByText('Countries',{exact:true}).click();
  await coverage.getByText('Identified · 83.6%').waitFor();
  await coverage.getByText('€2,050.00').waitFor();
  await show('Partial report · €50.00 unknown (50.00%)');
  await page.getByRole('button',{name:'Show Italy contributions'}).click();
  const italy = page.getByRole('dialog',{name:'Italy contributions'});
  for (const amount of ['€10,450.00','€10,400.00','€50.00']) await italy.getByText(amount,{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await italy.waitFor({state:'hidden'});
  await page.keyboard.press('Control+h');
  await show('Partial report · •••••• unknown (50.00%)');
  assert.doesNotMatch(await coverage.innerText(), /€/);
  await page.keyboard.press('Control+h');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  await page.getByRole('tab',{name:'Holdings & PAC'}).click();
  await page.route('**/v1.SummaryService/ListFundCompositions', route => route.fulfill({
    status:503, json:{code:'unavailable',message:'Weights offline'},
  }), {times:1});
  await page.getByRole('button',{name:'Expand World fund in Broker'}).click();
  const weightsError = page.getByRole('alert').filter({hasText:'Could not load fund weights'});
  await weightsError.getByText('Weights offline',{exact:true}).waitFor();
  await weightsError.getByRole('button',{name:'Retry'}).click();
  await weightsError.waitFor({state:'hidden'});
  await show('Partial report · €4,000.00 unknown (40.00%)');
  assert.deepEqual(await holdings(),before);
  assert.deepEqual(errors,[]);
});

test('profile refresh separates report changes from personal edits and skips failed funds', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin + '/v1.' + path, {data});
    assert.equal(response.status(),200,path);
    return response.json();
  };
  const first = 'IE00BK5BQT80', second = 'IE00B4L5Y983';
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[{
    name:'Broker',account_type:'broker',currency:'EUR',pac_amount_minor:50000,
    holdings:[first,second].map((instrument_isin,i) => ({
      instrument_isin,instrument_name:i ? 'Failed fund' : 'World fund',instrument_type:'etf',
      value_minor:i ? 200000 : 1000000, invested_minor:200000, pac_frequency:'monthly',is_pac:!i,pac_bps:i ? 0 : 10000,
    })),
  }]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const read = async () => (await post('HoldingService/ListHoldings')).holdings;
  const before = await read();
  const fund = before.find(h => h.instrumentIsin === first);
  let version = 0;
  await page.route('**/v1.SummaryService/ListFundCompositions', route => route.fulfill({ json:{funds:[{
    instrumentId:fund.instrumentId, asOf:['2025-01-31','2025-02-28','2025-03-31','2025-04-30'][version],
    countries:[{name:version > 1 ? 'Germany' : 'Italy',weightBps:version ? '5800' : '5000'}],
    holdingsAsOf:'2025-01-01',holdings:[{name:'Example stock',isin:'US0378331005',weightBps:'1000'}],
  }]}}));
  await page.route('**/v1.InstrumentService/LookupInstrument', route => {
    if (route.request().postDataJSON().query === second)
      return route.fulfill({status:404,json:{code:'not_found',message:'Missing'}});
    version++;
    return route.fulfill({json:{}});
  });
  await page.route('**/v1.InstrumentService/ImportInstruments', async route => {
    assert.deepEqual(route.request().postDataJSON().isins,[first]);
    if (++version === 3) await post('SnapshotService/UpdateSituation',{holdingUpdates:[{holdingId:fund.id,valueMinor:'999900'}]});
    await route.fulfill({json:{}});
  });
  await open('/investments/analysis','Portfolio Analysis');
  const coverage = page.getByRole('region',{name:'Exposure coverage'});
  const changes = page.getByRole('region',{name:'Profile comparison'});
  const click = name => page.getByRole('button',{name,exact:true}).click();
  await coverage.getByText('Countries').click();
  await page.route('**/v1.SummaryService/ListFundCompositions', r=>r.fulfill({
    status:503,json:{code:'unavailable',message:'Breakdowns offline'},
  }),{times:1});
  await click('Refresh ETF profiles');
  await page.getByRole('alert').filter({hasText:'Breakdowns offline'}).getByRole('button',{name:'Retry'}).click();
  assert.equal(version,1,'rereading breakdowns must not repeat the ETF refresh');
  await changes.getByText('After refresh · €800.00 more identified').press('Enter');
  await changes.getByText('Report dates · 2025-01-31 → 2025-02-28').waitFor();
  await changes.getByText('Identified · €5,000.00 → €5,800.00').waitFor();
  assert.doesNotMatch(await changes.innerText(),/Failed fund/);
  await page.keyboard.press('Control+h');
  await changes.getByText(/•••••• more identified/).waitFor();
  assert.doesNotMatch(await changes.innerText(),/€/);
  await page.keyboard.press('Control+h');
  await page.getByText('After next PAC',{exact:true}).click();
  await changes.getByText(/€840.00 more identified/).waitFor();
  await coverage.getByText('Securities').click();
  await changes.getByText(/Weights unchanged/).waitFor();
  await coverage.getByText('Countries').click();
  await click('Dismiss profile comparison');
  await changes.waitFor({state:'hidden'});
  const refresh = 'Refresh justETF for ' + first;
  await click(refresh);
  await changes.getByText(/Weights changed · Same identified total/).click();
  await changes.getByText('Report dates · 2025-02-28 → 2025-03-31').waitFor();
  await changes.getByText('Germany',{exact:true}).waitFor();
  await changes.getByText('Italy',{exact:true}).waitFor();
  await changes.getByText('€6,090.00 → —',{exact:true}).waitFor();
  await changes.getByText('— → €6,090.00',{exact:true}).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  assert.deepEqual(await read(),before);
  await click(refresh);
  await changes.getByText(/Comparison discarded/).waitFor();
  assert.doesNotMatch(await changes.innerText(),/€|Report dates/);
  await page.getByText(/Reported 2025-04-30/).waitFor();
  assert.deepEqual(errors,[]);
});

test('quick entry reviews saved movement conflicts in place and refuses a stale correction', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin + '/v1.' + path, {data});
    assert.equal(response.status(),200,path);
    return response.json();
  };
  const isin = 'IE00BK5BQT80', date = '2024-01-31';
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[{
    name:'Broker',account_type:'broker',currency:'EUR',balance_minor:800,
    holdings:[{instrument_isin:isin,instrument_name:'Fund',instrument_type:'etf',
      value_minor:10100,invested_minor:9000,pac_frequency:'monthly'}],
  }]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const positions = () => post('HoldingService/ListHoldings');
  const before = await positions();
  const fund = before.holdings[0];
  const scope = {accountId:fund.accountId,currency:'EUR'};
  const ledger = async () => (await post('HoldingService/ListInvestmentRecords',scope)).activity;
  for (const [kind,amountMinor] of [['contribution','500'],['fee','150'],['withdrawal','750']])
    await post('HoldingService/AddInvestmentActivity',{...scope,entry:{isin,observedOn:date,kind,amountMinor}});
  const original = await ledger();
  await open('/investments','Investments');
  const dialog = page.getByRole('dialog');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const input = dialog.getByLabel('ISIN · Date · Type · Amount');
  const start = async text => {
    await page.getByRole('button',{name:'Quick entry for Broker'}).click();
    await dialog.getByText('Activity',{exact:true}).click();
    await input.fill(text);
    await dialog.getByText(/Different daily total/).first().waitFor();
  };
  const text = ['buy;6','fee;0,90','sell;7','dividend;2'].map(row => isin+';'+date+';'+row).join('\n');
  await start(text);
  assert.ok(await button('Review (1)').isDisabled());
  const choose = (row, name) => dialog.getByRole('radiogroup',{name:'Daily total for row '+row}).getByRole('radio',{name}).check();
  await choose(1,/Combine to €11.00/);
  await choose(2,/Use statement/);
  await choose(3,/Keep saved/);
  assert.equal(await input.inputValue(), text);
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  await button('Review (3)').click();
  await dialog.getByText(/Combine €5.00 \+ €6.00 = €11.00/).waitFor();
  await dialog.getByText(/Replace €1.50 → €0.90/).waitFor();
  assert.ok(await button('Update values').isDisabled());
  assert.deepEqual(await ledger(),original);
  await dialog.getByLabel(/I reviewed/).check();
  await button('Update values').click();
  await dialog.waitFor({state:'hidden'});
  const saved = await ledger();
  assert.deepEqual(saved.map(e => [e.kind,e.amountMinor]),
    [['contribution','1100'],['dividend','200'],['fee','90'],['withdrawal','750']]);
  assert.equal(saved[0].id,original[0].id);
  assert.deepEqual(await positions(),before);

  await start(isin+';'+date+';buy;4');
  await choose(1,/Combine to €15.00/);
  await button('Review (1)').click();
  await dialog.getByLabel(/I reviewed/).check();
  await post('SnapshotService/UpdateSituation',{activity:[{...scope,holdingId:fund.id,instrumentId:fund.instrumentId,
    expectedAmountMinor:'1100',entry:{...saved[0],amountMinor:'1300'}}]});
  await button('Update values').click();
  await dialog.getByText(/saved daily total changed/).waitFor();
  await dialog.getByText(/Combine €11.00 \+ €4.00 = €15.00/).waitFor();
  assert.equal((await ledger())[0].amountMinor,'1300');
  await button('Compare latest').click();
  await dialog.getByRole('radio',{name:'Combine to €17.00'}).check();
  await button('Refresh preview').click();
  await dialog.getByText(/Combine €13.00 \+ €4.00 = €17.00/).waitFor();
  assert.ok(await button('Update values').isDisabled());
  assert.equal((await ledger())[0].amountMinor,'1300');
  await dialog.getByLabel(/I reviewed/).check();
  await button('Update values').click();
  await dialog.waitFor({state:'hidden'});
  assert.equal((await ledger())[0].amountMinor,'1700');
  assert.deepEqual(errors,[]);
});

test('BTP Rank filters and drags locally, refreshes details and preserves the previous list on failure', async t => {
  const { page, open, errors } = await portfolioOnPhone(t, true);
  const stamp = new Date(Date.now() - 60000).toISOString();
  const bond = { name: 'BTP Example 3%', isin: 'IT0000000001', bondType: 'Fixed', coupon: 3, price: 99.915,
    snapshotAt: stamp, scrapedAt: stamp, expiryDate: `01/01/${new Date().getFullYear()+6}`, maturityYears: 6, durationMod: 5, ytmNet: 3,
    analyticsAvailable: true, isTraded: true, tierRank: 'A', score: 75 };
  await page.route('**/v1.ProfileService/GetProfile', route => route.fulfill({ json: { profile: { hideBalances: true } } }));
  let lists = 0;
  await page.route('**/v1.BtpService/ListBtps', route => {
    lists++;
    return route.fulfill({ json: { lastUpdated: stamp, btps: [bond,
      { ...bond, name: 'BTP Longer', isin: 'IT0000000002', durationMod: 10, ytmNet: 4, isStarred: true,
        bondType: 'Valore Insieme', coupon: 0, analyticsNote: 'One coupon at maturity. Estimated settlement 12 May 2028.' },
      { ...bond, name: 'BTP Short', isin: 'IT0000000004', maturityYears: 2, durationMod: 1.9,
        expiryDate: `01/01/${new Date().getFullYear()+2}` },
      { ...bond, name: 'BTP Italia', isin: 'IT0000000003', analyticsAvailable: false, expiryDate: '01/01/2055', maturityYears: 28 },
    ] } });
  });
  await page.route('**/v1.BtpService/RefreshBtps', route => route.fulfill({ json: {} }));
  await open('/btp', 'Bond catalog · 1');
  const limit = page.getByLabel('Hide bonds above target');
  assert.ok(await limit.isChecked());
  const years = page.getByRole('slider', { name: 'Target years to maturity' });
  await years.press('Home');
  for (let i = 0; i < 20; i++) await years.press('ArrowRight');
  assert.equal(await years.getAttribute('aria-valuenow'), '2');
  await page.getByRole('button', { name: /1 BTP Short/ }).waitFor();
  assert.equal(await page.getByText('BTP Italia', {exact: true}).count(), 0);
  const capped = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const subset = await readFile(await (await capped).path(), 'utf8');
  assert.match(subset, /BTP Short/);
  assert.doesNotMatch(subset, /BTP Longer|BTP Example|2055/);
  const plot = page.getByRole('img', {name: /Net yield by years to maturity/});
  const longer = plot.locator('span[title^="BTP Longer"]');
  assert.equal(await plot.locator('span[title]').count(), 3, 'keep later maturities on the chart');
  assert.equal(await page.getByText('BTP Longer', {exact:true}).count(), 0);
  const point = () => longer.evaluate(el => [el.style.left, el.style.bottom, getComputedStyle(el).backgroundColor]);
  const [x, y, muted] = await point();
  assert.match(await longer.getAttribute('title'), /Above target/);
  await plot.tap();
  assert.equal(await years.getAttribute('aria-valuenow'), '15');
  const [nextX, nextY, active] = await point();
  assert.deepEqual([nextX, nextY], [x, y], 'target changes keep the yield scale stable');
  assert.notEqual(active, muted);
  await limit.tap();
  await page.getByText('Bond catalog · 4').waitFor();
  await page.getByText('Duration', { exact: true }).first().click();
  const slider = page.getByRole('slider', { name: 'Target modified duration' });
  await slider.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuenow'), '5.1');
  await page.getByRole('button', { name: /1 BTP Example/ }).click();
  await page.getByRole('dialog').getByText('99.915', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  const rect = await slider.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(380, rect.y + rect.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: /1 BTP Longer/ }).click();
  await page.getByRole('dialog').getByText(/One coupon at maturity/).waitFor();
  await page.getByRole('dialog').getByText('At maturity', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  const chart = page.getByRole('img', {name: /Net yield by modified duration/});
  await chart.click();
  assert.equal(await slider.getAttribute('aria-valuenow'), '5');
  await page.getByText('Maturity year', { exact: true }).click();
  const maturity = page.getByRole('slider', { name: 'Target maturity year' });
  await limit.check();
  await page.getByText('Bond catalog · 1').waitFor();
  await maturity.press('ArrowRight');
  await page.getByText('Bond catalog · 3').waitFor();
  await page.getByText('2 matches', { exact: true }).waitFor();
  await page.getByText('Starred (1)', { exact: true }).click();
  assert.equal(await page.getByRole('img', {name: /Net yield by maturity year/}).locator('span[title]').count(), 1);
  await page.getByText('Bond catalog · 1').waitFor();
  await page.getByRole('button', { name: 'Remove from starred' }).click();
  await page.getByText('No bonds match these filters.').waitFor();
  await page.getByText('All BTPs (4)').click();
  await page.setViewportSize({width:1366, height:900});
  const toggle = await page.getByText('Hide bonds above target', {exact:true}).boundingBox();
  assert.ok(toggle.width > 0 && toggle.x >= 0 && toggle.x + toggle.width <= 1366);
  await limit.uncheck();
  await page.getByText('Bond catalog · 4').waitFor();
  await limit.check();
  await page.getByText('Bond catalog · 3').waitFor();
  await page.getByLabel('Search bonds').fill('Example');
  await page.getByText('Bond catalog · 1').waitFor();
  assert.equal(lists, 1);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  assert.match(csv, /99\.915/);
  assert.match(csv, /Rank for maturity/);
  assert.doesNotMatch(csv, /BTP Longer/);
  bond.price = 98.125;
  await page.getByRole('button', { name: 'Refresh BTPs' }).click();
  await page.getByText('98.125', {exact:true}).waitFor();
  await page.route('**/v1.BtpService/RefreshBtps', route => route.fulfill({status: 503, json:{code:'unavailable',message:'Incomplete snapshot'}}));
  await page.getByRole('button', { name: 'Refresh BTPs' }).click();
  await page.getByText(/Incomplete snapshot/).waitFor();
  await page.getByText('98.125', {exact:true}).waitFor();
  assert.deepEqual(errors, []);
});

test('Accounts updates cash across currencies, with explicit zeros and checks only on supplied rows', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin + '/v1.' + path, {data});
    assert.equal(response.status(),200,path);
    return response.json();
  };
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:
    ['Bank','Broker','Reserve','Savings','Archived'].map((name,i) => ({
      name,account_type:i === 1 ? 'broker' : 'bank',archived:i === 4,currency:i === 1 ? 'USD' : 'EUR',
      balance_minor:[900,0,500,700,400][i],holdings:i === 1 ? [{instrument_isin:'IE00BK5BQT80',
        instrument_name:'Fund',instrument_type:'etf',value_minor:10100,invested_minor:9000,pac_frequency:'monthly'}] : [],
    }))};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const accounts = async () => Object.fromEntries((await post('AccountService/ListAccounts')).accounts.map(a => [a.name,a]));
  const before = await accounts();
  const positions = await post('HoldingService/ListHoldings');
  await open('/accounts','Accounts');
  const dialog = page.getByRole('dialog');
  const start = () => page.getByRole('button',{name:'Update cash',exact:true}).click();
  const field = name => dialog.getByLabel('New cash for '+name);
  const save = dialog.getByRole('button',{name:'Save cash'});
  await start();
  await field('Bank').waitFor();
  assert.equal(await dialog.getByRole('textbox').count(),4);
  assert.equal(await field('Archived').count(),0);
  assert.ok(await save.isDisabled());
  await field('Bank').fill('0');
  const fields = dialog.getByRole('textbox');
  await fields.first().press('Enter');
  assert.ok(await fields.nth(1).evaluate(el => el === document.activeElement));
  await field('Broker').fill('€2');
  assert.ok(await save.isDisabled());
  await field('Broker').fill('1.234,56');
  await dialog.getByRole('button',{name:'Confirm saved cash for Reserve'}).click();
  await dialog.getByText('EUR cash · €21.00 → €12.00').waitFor();
  await dialog.getByText('USD cash · $0.00 → $1,234.56').waitFor();
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(await accounts(),before);
  await save.click();
  await dialog.waitFor({state:'hidden'});
  const after = await accounts();
  assert.equal(Number(after.Bank.balanceMinor ?? 0),0);
  assert.equal(after.Broker.balanceMinor,'123456');
  assert.equal(after.Reserve.balanceMinor,'500');
  for (const name of ['Bank','Broker','Reserve']) assert.ok(after[name].balanceConfirmedAt);
  assert.deepEqual(after.Savings,before.Savings);
  assert.deepEqual(after.Archived,before.Archived);
  assert.deepEqual(await post('HoldingService/ListHoldings'),positions);
  const history = (await post('SnapshotService/ListSnapshots')).snapshots;
  assert.equal(history.length,2);
  assert.equal(history.find(s => s.currency === 'USD').totalMinor,'133556');

  await start();
  await field('Bank').fill('45');
  await field('Savings').fill('32,75');
  const changeBank = balanceMinor => post('SnapshotService/UpdateSituation',{accountUpdates:[{accountId:before.Bank.id,balanceMinor}]});
  await changeBank('1200');
  await save.click();
  const button = name => dialog.getByRole('button',{name,exact:true});
  await button('Compare latest').click();
  await dialog.getByText('€12.00',{exact:true}).waitFor();
  assert.ok(await button('Refresh preview').isDisabled());
  await dialog.getByRole('radio',{name:'Use my draft'}).check();
  await button('Refresh preview').click();
  assert.equal(await field('Savings').inputValue(),'32.75');
  assert.equal((await accounts()).Savings.balanceMinor,'700');
  await changeBank('1600');
  await save.click();
  await button('Compare latest').click();
  await dialog.getByRole('radio',{name:'Keep saved amount'}).check();
  await button('Refresh preview').click();
  assert.equal(await field('Bank').inputValue(),'');
  await save.click();
  await dialog.waitFor({state:'hidden'});
  const final = await accounts();
  assert.equal(final.Bank.balanceMinor,'1600');
  assert.equal(final.Savings.balanceMinor,'3275');
  const days = (await post('SnapshotService/ListSnapshots')).snapshots;
  assert.equal(days.length,2);
  assert.equal(days[0].id,history[0].id);
  assert.equal(days.find(s => s.currency === 'EUR').cashMinor,'5375');
  await open('/investments','Investments');
  await page.getByRole('button',{name:'Edit Current value for Fund in Broker'}).click();
  const price = page.getByLabel('Current value for Fund in Broker',{exact:true});
  await price.fill('125');
  await price.press('Enter');
  await price.waitFor({state:'hidden'});
  const refined = (await post('SnapshotService/ListSnapshots')).snapshots;
  assert.equal(refined.length,2);
  assert.equal(refined.find(s => s.currency === 'USD').totalMinor,'135956');
  assert.equal(refined.find(s => s.currency === 'EUR').cashMinor,'5375');
  assert.deepEqual(errors,[]);
});

test('Sandbox uses the shared editor and reports annual fees in euros', async t => {
  const { page, open, errors } = await portfolioOnPhone(t);
  await open('/sandbox','Model holdings and allocation');
  // €300/month × 12 × (70% × 0.20% + 30% × 0.18%) = €6.984.
  assert.match(await page.getByRole('main').innerText(), /-€6.98/);
  const button = name => page.getByRole('button',{name,exact:true});
  const editor = page.getByRole('dialog');
  await button('New draft').click();
  const name = editor.getByLabel(/^Draft name/);
  await name.fill('Sample draft');
  await name.press('Enter');
  await button('+ Add asset').click();
  await editor.getByLabel('Instrument / ticker').last().fill('Unclassified');
  await editor.getByLabel('Target (%)',{exact:true}).last().fill('0');
  await editor.getByLabel('PAC (%)',{exact:true}).last().fill('0');
  assert.ok(await editor.evaluate(el=>el.clientWidth===el.scrollWidth));
  await button('Save draft').click();
  await editor.waitFor({state:'hidden'});
  const row = page.getByRole('row').filter({hasText:'Unclassified'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await row.getByText('Other',{exact:true}).waitFor();
  assert.equal(await row.getByText('0%',{exact:true}).count(),2);
  await button('Edit').click();
  await name.fill('Discard me');
  await button('Remove allocation').last().click();
  await button('Cancel').click();
  await editor.waitFor({state:'hidden'});
  await row.waitFor();
  await page.setViewportSize({width:1366,height:900});
  await button('Edit').click();
  assert.equal(await name.inputValue(),'Sample draft');
  await editor.getByLabel('Target (%)',{exact:true}).last().fill('5');
  await button('Save draft').click();
  await page.getByText('Missing fund fees').waitFor();
  await page.locator('.metric-card').filter({hasText:'Annual fees'}).getByText('—').waitFor();
  assert.deepEqual(errors,[]);
});

test('strategy comparison replays a PAC, Sandbox and one ETF on the same budget and history', {timeout:45000}, async t => {
  const {page,origin,errors,open,database} = await portfolioOnPhone(t,true);
  const post = async (method,data={}) => {
    const response = await page.request.post(origin+'/v1.'+method,{data});
    assert.ok(response.ok(),method);
    return response.json();
  };
  const ids = ['IE00B4L5Y983','IE00BKM4GZ66'];
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[{
    name:'Monthly PAC',currency:'EUR',account_type:'broker',pac_amount_minor:50000,
    holdings:ids.map((instrument_isin,i)=>({instrument_isin,instrument_name:i?'Emerging markets':'World equities',
      instrument_type:'etf',pac_frequency:'monthly',is_pac:true,pac_bps:i ? 4000 : 6000})),
  }]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const before = await post('HoldingService/ListHoldings');
  // Populate only this disposable server's cache, so the browser runs the actual Go simulator offline.
  const {DatabaseSync} = await import('node:sqlite');
  const db = new DatabaseSync(database);
  try {
    db.exec('BEGIN');
    const insert = db.prepare('INSERT INTO instrument_performance(isin,date,change_bps) VALUES(?,?,?)');
    for (const [i,isin] of ids.entries()) {
      const first = Date.UTC(2007+i,0,1);
      let count = 0;
      for(let ms=first;ms<=Date.UTC(2024,0,1);ms+=86400000) {
        const change = Math.round(count*(i?1:2)+Math.sin(count/(i?160:310))*(i?3700:2400));
        insert.run(isin,new Date(ms).toISOString().slice(0,10),change);
        count++;
      }
      db.prepare('INSERT INTO instrument_performance_meta(isin,fetched_at,point_count) VALUES(?,?,?)').run(isin,new Date().toISOString(),count);
    }
    db.exec('COMMIT');
  } finally { db.close(); }
  const button = name => page.getByRole('button',{name,exact:true});
  await open('/sandbox','Model holdings and allocation');
  const catalog = Promise.withResolvers();
  await page.route('**/v1.InstrumentService/ListInstruments', async route => {
    await catalog.promise;
    await route.continue();
  }, { times: 1 });
  try {
    await button('Compare in Backtest').click();
    await page.getByRole('status', {name:'Loading portfolio'}).waitFor();
    assert.equal(await page.getByLabel('Monthly deposit (€)').count(), 0);
  } finally { catalog.resolve(); }
  const run = button('Run comparison');
  await run.waitFor();
  assert.equal(await page.getByLabel('Monthly deposit (€)').inputValue(),'500');
  await page.getByText('PAC shares',{exact:true}).click();
  await button('Add strategy').click();
  assert.ok(await run.isDisabled());
  await page.getByRole('combobox',{name:'Add instrument to C'}).fill('World equities');
  await page.getByRole('option',{name:/World equities/}).click();
  const replacement = page.getByRole('combobox',{name:'C instrument 1'});
  for (const fund of ['Emerging markets','World equities']) {
    await replacement.fill(fund);
    await page.getByRole('option',{name:new RegExp(fund)}).click();
    assert.equal(await page.getByLabel('Strategy C name').inputValue(),fund);
  }
  await page.getByLabel('Initial investment (€)').fill('1000');
  await page.getByText(/Shared history · 2008-01-01/).waitFor();
  await run.click();
  const outcomes = page.getByRole('table',{name:'Strategy outcomes'});
  await outcomes.waitFor({timeout:15000});
  await page.getByText(/€1,000 upfront.*€500\/mo.*€97,500 deposited/).waitFor();
  assert.equal(await outcomes.getByRole('columnheader').count(),4);
  assert.equal(await page.getByText('Combined PACs',{exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  const chart = page.getByRole('img',{name:/Strategy comparison/});
  await chart.tap();
  await page.getByRole('tooltip').getByText(/Deposits ·/).waitFor();
  await chart.press('Escape');
  await page.getByRole('tooltip').waitFor({state:'hidden'});
  await chart.scrollIntoViewIfNeeded();
  const bounds = await chart.boundingBox();
  await page.mouse.move(bounds.x+95,bounds.y+85);
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width-75,bounds.y+85,{steps:5});
  await page.mouse.up();
  await button('Reset zoom').waitFor();
  assert.match(await chart.getAttribute('aria-label'), /Strategy comparison, 20(1[0-9]|2[0-3])-/);
  await chart.dblclick();
  await button('Reset zoom').waitFor({state:'hidden'});
  await page.getByText('Lead vs A',{exact:true}).click();
  await chart.press('ArrowRight');
  await page.getByText(/B vs A · .*%/).first().waitFor();
  await page.getByText('157 starts',{exact:true}).waitFor();
  await page.getByRole('radiogroup',{name:'Investment horizon'}).getByText('15Y',{exact:true}).click();
  await page.getByText('13 starts',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Jan 2008 → 2023-01-01/}).click();
  const window = page.getByRole('region',{name:'Selected investment window'});
  await window.getByText(/2008-01-01 → 2023-01-01/).waitFor();
  await page.getByRole('link',{name:/Selected interval · 2008-01-01 → 2023-01-01/}).waitFor();
  await page.keyboard.press('Control+h');
  assert.doesNotMatch(await outcomes.innerText(),/€/);
  assert.doesNotMatch(await window.innerText(),/€/);
  await page.keyboard.press('Control+h');
  await button('Edit assumptions').click();
  await page.getByLabel('Monthly deposit (€)').fill('650');
  await page.getByText(/Results below show the last completed run/).waitFor();
  await page.getByText(/€1,000 upfront.*€500\/mo/).waitFor();
  await page.setViewportSize({width:1366,height:840});
  await button('View results').click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=1366));
  assert.deepEqual(await post('HoldingService/ListHoldings'),before);
  assert.deepEqual(errors,[]);
});

test('Finder keeps names pinned, clears limits and retries only failed imports', async t => {
  const {page,open,errors} = await portfolioOnPhone(t);
  const instruments = ['IE00B4L5Y983','IE00BKM4GZ66'].map((isin,i)=>({
    isin,id:String(i+1),name:i?'Atlas Emerging':'Atlas World',instrumentType:'etf',ucits:true,
    dataStatus:'enriched',assetClass:'equity',terBps:String(i?30:10),
  }));
  const imports = [];
  const [a,b]=instruments;
  const respond = route=>route.fulfill({json:{instruments}});
  await page.route('**/v1.InstrumentService/ListInstruments',respond);
  await page.route('**/v1.InstrumentService/SearchInstruments',respond);
  await page.route('**/v1.InstrumentService/ImportInstruments',route=>{
    imports.push(route.request().postDataJSON().isins);
    return route.fulfill({json:imports.length===1 ? {instruments:[a],failedIsins:[b.isin]} : {instruments:[b]}});
  });
  const button = name=>page.getByRole('button',{name,exact:true});
  await open('/instruments','Instrument finder');
  await button('Filters').click();
  await page.getByLabel('Max TER (%)',{exact:true}).fill('0.2');
  await page.getByText('Showing 1–1 of 1 instruments',{exact:false}).waitFor();
  await page.getByRole('button',{name:/Remove Max TER/}).click();
  await button('Filters').click();
  await button('Atlas Emerging').waitFor();
  const pinned=await button('Atlas Emerging').evaluate(node=>{
    const cell=node.closest('td');
    let parent=cell.parentElement;
    while(parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowX))parent=parent.parentElement;
    parent.scrollLeft=parent.scrollWidth;
    return parent.scrollLeft>100 && Math.abs(cell.getBoundingClientRect().left-parent.getBoundingClientRect().left)<2;
  });
  assert.ok(pinned);
  await button('Columns').click();
  const esg = page.getByRole('checkbox',{name:'ESG / SRI'});
  await esg.uncheck();
  await page.keyboard.press('Escape');
  await page.reload();
  await button('Columns').click();
  assert.ok(!await esg.isChecked());
  await button('Reset columns').click();
  assert.ok(await esg.isChecked());
  await page.keyboard.press('Escape');
  await button('Import & sync').click();
  await page.getByLabel('Find products on justETF').fill('Atlas');
  await button('Search many').click();
  await button('Import 2 selected').click();
  await page.getByText('Imported 1. Retry '+b.isin+'.').waitFor();
  await button('Import 1 selected').click();
  await button('Import 1 selected').waitFor({state:'hidden'});
  assert.deepEqual(imports,[[a.isin,b.isin],[b.isin]]);
  assert.deepEqual(errors,[]);
});

test('Browser history restores Finder scroll, order and comparisons and keeps temporary Backtest inputs', async t=>{
  const {page,open,errors} = await portfolioOnPhone(t);
  const instruments=Array.from({length:44},(_,i)=>({
    id:String(i+1),isin:'IE'+String(101+i).padStart(10,'0'),name:'Example Fund '+(101+i),
    instrumentType:'etf',assetClass:'equity',ucits:true,dataStatus:'enriched',terBps:'20',
  }));
  await page.route('**/v1.InstrumentService/ListInstruments',route=>route.fulfill({json:{instruments}}));
  await page.route('**/v1.InstrumentService/GetInstrument*',route=>route.fulfill({json:{}}));
  await open('/instruments','Instrument finder');
  await page.setViewportSize({width:1366,height:780});
  const header = page.getByRole('columnheader',{name:/^name$/i});
  await header.getByRole('button').click();
  await header.getByRole('button').click();
  const checkbox=page.getByRole('checkbox',{name:'Select '+instruments[0].isin+' for comparison'});
  await checkbox.check();
  const fund=page.getByRole('button',{name:'Example Fund 101',exact:true});
  await fund.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>window.scrollY>100);
  const y=await page.evaluate(()=>window.scrollY);
  await fund.click();
  const back=page.getByRole('button',{name:'Back to finder'});
  await back.waitFor();
  await page.goBack();
  await fund.waitFor();
  assert.equal(await header.getAttribute('aria-sort'),'descending');
  assert.ok(await checkbox.isChecked());
  await page.waitForFunction(top=>Math.abs(window.scrollY-top)<4,y);
  await page.goForward();
  await back.click();
  await fund.waitFor();
  assert.ok(await checkbox.isChecked());
  await page.goto(new URL('/backtest',page.url()).href);
  await page.getByText('Compare strategies',{exact:true}).click();
  const budget=page.getByLabel('Monthly deposit (€)');
  await budget.fill('876.54');
  await page.locator('.app-sidebar a[href="/overview"]').first().click();
  await page.locator('.overview').waitFor();
  await page.goBack();
  await budget.waitFor();
  assert.equal(await budget.inputValue(),'876.54');
  assert.doesNotMatch(page.url(),/876/);
  await page.reload();
  await page.getByText('Compare strategies',{exact:true}).click();
  assert.notEqual(await budget.inputValue(),'876.54');
  assert.deepEqual(errors,[]);
});

test('Switching users clears the in-memory Backtest draft', async t=>{
  const {page,origin,errors}=await portfolioOnPhone(t);
  await page.setViewportSize({width:1366,height:840});
  const users=['first','second'].map(id=>({email:id+'@example.invalid',google_id:id,token:'fixture-'+id}));
  await page.addInitScript(sessions=>{
    localStorage.setItem('squirrel.auth.sessions',JSON.stringify(sessions));
    localStorage.setItem('squirrel.auth.token',sessions[0].token);
  },users);
  await page.route('**/auth/me',route=>{
    const user=users.find(u=>'Bearer '+u.token===route.request().headers().authorization);
    return route.fulfill({json:{google_id:user.google_id,email:user.email}});
  });
  await page.goto(origin+'/backtest');
  const compare=page.getByText('Compare strategies',{exact:true});
  await compare.click();
  const budget=page.getByLabel('Monthly deposit (€)');
  await budget.fill('123.45');
  await page.locator('.sidebar-user-card').click();
  await page.getByRole('menuitem',{name:users[1].email}).click();
  await page.locator('.sidebar-user-card').getByText(users[1].email).waitFor();
  await compare.click();
  assert.equal(await budget.inputValue(),'300');
  assert.deepEqual(errors,[]);
});

test('Cold Overview skips catalog and rates, retries a failed catalog and reuses an empty catalog',async t=>{
  const {page,origin}=await portfolioOnPhone(t);
  await page.setViewportSize({width:1366,height:840});
  const requests=[];
  await page.route(/\/v1\..*\/List(Instruments|TaxRates|ReferenceRates)$/,async route=>{
    const method=route.request().url().split('/').at(-1);
    requests.push(method);
    if(requests.length===1)return route.fulfill({status:503,json:{code:'unavailable',message:'Catalog offline'}});
    return route.fulfill({json:{}});
  });
  await page.goto(origin+'/overview');
  await page.locator('.overview').waitFor();
  assert.deepEqual(requests,[]);
  const navigate = name=>page.locator('.app-sidebar').getByRole('button',{name,exact:true}).click();
  await page.locator('.app-sidebar').getByRole('button',{name:'Instruments',exact:true}).hover();
  await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/InstrumentFinderView-')&&e.name.endsWith('.js')));
  assert.deepEqual(requests,[],'Hover should warm static code only');
  await navigate('Instruments');
  await page.getByText(/Catalog offline/).first().waitFor();
  await page.getByRole('button',{name:'Retry loading data'}).click();
  await page.getByText('No instrument data',{exact:true}).waitFor();
  await navigate('Overview');
  await page.locator('.overview').waitFor();
  await navigate('Instruments');
  await page.getByText('No instrument data',{exact:true}).waitFor();
  assert.deepEqual(requests,['ListInstruments','ListInstruments']);
});

test('Investment tabs share pending reads and retry only the failed data', async t => {
  const { page, origin } = await portfolioOnPhone(t);
  await page.setViewportSize({width:1366,height:840});
  const catalog = Promise.withResolvers();
  let reads = 0, taxes = 0, snapshots = 0;
  await page.route('**/ListInstruments', async route => {
    reads++;
    await catalog.promise;
    await route.fulfill({ json:{} });
  });
  await page.route('**/ListSnapshots', route => {
    snapshots++;
    return route.fulfill({ json:{} });
  });
  await page.route('**/ListTaxRates', route => ++taxes === 1
    ? route.fulfill({status:503,json:{code:'unavailable',message:'Tax rates offline'}})
    : route.fulfill({json:{}}));
  await page.goto(origin+'/investments/targets');
  const tab = name => page.getByRole('tab',{name,exact:true});
  await tab('Targets').waitFor();
  assert.deepEqual([reads,taxes,snapshots],[0,0,0]);
  const pending = page.waitForRequest('**/ListInstruments');
  await page.locator('.app-sidebar').getByRole('button',{name:'Instruments',exact:true}).click();
  await pending;
  await page.locator('.app-sidebar').getByRole('button',{name:'Investments',exact:true}).click();
  await page.getByText(/Tax rates offline/).first().waitFor();
  catalog.resolve();
  await page.getByRole('button',{name:'Retry loading data'}).click();
  await tab('Holdings & PAC').waitFor();
  assert.deepEqual([reads,taxes,snapshots],[1,2,1]);
});

test('Keyboard navigation follows the selected investment tab', async t => {
  const {page, open} = await portfolioOnPhone(t);
  await open('/investments', 'Investments');
  const tab = name => page.getByRole('tab', {name, exact:true});
  await tab('Holdings & PAC').press('End');
  await tab('Targets').and(page.locator('[aria-selected=true]:focus')).waitFor();
  await page.keyboard.press('ArrowRight');
  await tab('Holdings & PAC').and(page.locator('[aria-selected=true]:focus')).waitFor();
});

test('Account details and inline cash preserve investments across phone and desktop', async t => {
  const { page, origin, open, errors } = await portfolioOnPhone(t);
  const post = async (method, data = {}) => {
    const response = await page.request.post(origin+'/v1.'+method,{data});
    assert.ok(response.ok(),method);
    return response.json();
  };
  const seed = {app:'squirrel', version:1, snapshots:[], accounts:[
    {name:'North', currency:'EUR', account_type:'broker', balance_minor:100000,
      interest_tiers:[{position:0,fixed_rate_bps:300}], annual_fee_minor:100, tax_bps:2000,
      holdings:[{instrument_isin:'IE00BK5BQT80',instrument_name:'Atlas World',instrument_type:'etf',
        value_minor:110000,invested_minor:100000,pac_frequency:'monthly'}]},
    {name:'Dormant', currency:'EUR', account_type:'bank', archived:true, balance_minor:300},
  ]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const holdings = await post('HoldingService/ListHoldings');
  const button = name => page.getByRole('button',{name,exact:true});
  await open('/accounts','Accounts');
  await page.getByLabel('Sort accounts').waitFor();
  await button('Expand North').press('Enter');
  await page.getByText('Interest tiers').waitFor();
  await page.getByRole('table',{name:'Projected interest for North'}).getByText('€23.00').waitFor();
  assert.equal(await button('Edit cash for Dormant').count(),0);
  await button('Edit cash for North').click();
  const cash = page.getByLabel('cash for North',{exact:true});
  await cash.fill('12');
  await cash.press('Escape');
  assert.equal((await post('AccountService/ListAccounts')).accounts.find(a=>a.name==='North').balanceMinor,'100000');
  await page.keyboard.press('Control+h');
  await button('Edit cash for North').waitFor({state:'hidden'});
  assert.doesNotMatch(await page.getByRole('main').innerText(),/€[0-9]/);
  await button('Show balances').click();
  await page.setViewportSize({width:1366,height:840});
  const alerts = page.getByRole('button',{name:'Diagnostics and alerts'});
  const badge = alerts.getByText('1', {exact:true});
  for (const toggle of ['Collapse sidebar', 'Expand sidebar']) {
    await alerts.hover();
    assert.ok(await badge.evaluate(el => {
      const {top, left, width} = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(left + width / 2, top + 1));
    }), 'the bell must not clip the top of the issue count');
    const expanded = toggle === 'Collapse sidebar';
    const eye = button(expanded ? 'Hide balances' : 'Show balances');
    const icon = await eye.boundingBox();
    const bell = await alerts.boundingBox();
    assert.ok(expanded ? icon.x + icon.width <= bell.x : icon.y + icon.height <= bell.y);
    await eye.click();
    await button(expanded ? 'Show balances' : 'Hide balances').waitFor();
    if (expanded) assert.doesNotMatch(await page.getByRole('main').innerText(),/€[0-9]/);
    else await button('Edit cash for North').waitFor();
    await button(toggle).click();
  }
  await alerts.press('Enter');
  await page.getByText('Diagnostics & Warnings').waitFor();
  await page.keyboard.press('Escape');
  const header = page.getByRole('columnheader',{name:'Cash'});
  await header.waitFor();
  for (const [direction, key] of [['ascending','cash:asc'],['descending','cash:desc'],[null,'']]) {
    const reply = page.waitForResponse('**/v1.AccountService/ListAccounts');
    await header.getByRole('button').press('Enter');
    const response = await reply;
    assert.equal(response.request().postDataJSON().sort ?? '', key);
    assert.ok(response.ok());
    await header.and(page.locator(direction ? '[aria-sort='+direction+']' : ':not([aria-sort])')).waitFor();
  }
  await button('Edit cash for North').click();
  await cash.fill('0');
  await cash.press('Enter');
  await button('Edit cash for North').filter({hasText:'€0.00'}).waitFor();
  const accounts = (await post('AccountService/ListAccounts')).accounts;
  const north = accounts.find(a=>a.name==='North');
  assert.ok(north.balanceConfirmedAt);
  assert.equal(Number(north.balanceMinor ?? 0),0);
  assert.equal(accounts.find(a=>a.name==='Dormant').balanceMinor,'300');
  assert.deepEqual(await post('HoldingService/ListHoldings'),holdings);
  assert.deepEqual(errors,[]);
});

test('Search opens the right account, reviews a zero position and hands the ETF to Finder or Backtest', async t => {
  const { page, origin, open, errors } = await portfolioOnPhone(t);
  const isin = 'IE00BK5BQT80';
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:['North','South'].map(name=>({
    name,currency:'EUR',account_type:'broker',holdings:[
      {instrument_isin:isin,instrument_name:'Atlas World',instrument_type:'etf',value_minor:0,pac_frequency:'monthly'},
    ],
  }))};
  const restore = await page.request.post(origin+'/v1.SystemService/RestoreBackup',
    {data:{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')}});
  assert.equal(restore.status(),200);
  await page.route('**/v1.InstrumentService/GetInstrument*',route=>route.fulfill({json:{}}));
  await open('/overview','Current net worth');
  const search = async text => {
    await page.getByRole('button',{name:'Search portfolio',exact:true}).click();
    const input = page.getByPlaceholder(/Search actions/);
    await input.fill(text);
    await input.press('Enter');
    await input.waitFor({state:'hidden'});
  };
  const button = name => page.getByRole('button',{name,exact:true});
  await search('north');
  await button('Edit Current value for Atlas World in North').waitFor();
  assert.equal(await button('Edit Current value for Atlas World in South').count(),0);
  await search('update south '+isin);
  await page.getByLabel('Value for Atlas World in South').waitFor();
  assert.equal(await page.getByLabel('Value for Atlas World in North',{exact:true}).count(),0);
  await button('Cancel').click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await search('compare '+isin);
  await page.getByText('1 Selected',{exact:true}).waitFor();
  await button('Atlas World').click();
  await button('Open in Backtest').click();
  await button('Replace '+isin+' in '+isin).waitFor();
  await page.goBack();
  page.once('dialog',dialog=>dialog.dismiss());
  await button('Open in Backtest').click();
  await button('Compare in Finder').click();
  await page.getByText('1 Selected',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
});

test('Investment allocation stays scoped to the whole account while filtering and masking', async t => {
  const { page, origin, open } = await portfolioOnPhone(t);
  const holdings = ['Equities','Bonds','Zero','Gold'].map((instrumentName,i)=>({
    id:String(i+1),accountId:'1',instrumentId:String(i+1),instrumentName,currency:'EUR',
    assetClass:['equity','bond','equity','commodity'][i],valueMinor:['80000','20000','0','0'][i],
    investedMinor:['70000','15000','0','0'][i],
  }));
  await page.route('**/v1.HoldingService/ListHoldings',route=>route.fulfill({json:{holdings}}));
  await page.route('**/v1.AccountService/ListAccounts',route=>route.fulfill({json:{accounts:[{id:'1',currency:'EUR',name:'Atlas'}]}}));
  await open('/investments','Investments');
  const summary = page.getByRole('region',{name:'Investment summary in EUR'});
  await summary.getByRole('button',{name:'Filter by Commodity · 0.0%'}).click();
  await page.getByText('Gold',{exact:true}).waitFor();
  await page.getByText('3 positions hidden by filters').waitFor();
  await page.getByRole('button',{name:'Clear filters'}).click();
  const equity = summary.getByRole('button',{name:'Filter by Equity · 80.0%'});
  await equity.press('Enter');
  await page.getByText('Zero',{exact:true}).waitFor();
  await page.getByText('2 positions hidden by filters').waitFor();
  assert.equal(await equity.getAttribute('aria-pressed'),'true');
  await summary.getByText('€1,000.00',{exact:true}).waitFor();
  await page.keyboard.press('Control+h');
  await page.getByRole('button',{name:/Edit Current value/}).first().waitFor({state:'hidden'});
  assert.doesNotMatch(await summary.innerText(),/€[0-9]/);
  await page.getByRole('button',{name:'Clear filters'}).click();
  await page.getByText('Bonds',{exact:true}).waitFor();
  assert.equal(new URL(page.url()).origin, origin);
});

test('PAC assignments cannot cancel out between accounts with the same currency', async t => {
  const { page, open } = await portfolioOnPhone(t);
  const accounts = ['North','South'].map((name,i)=>({name,id:String(i+1),currency:'EUR',pacAmountMinor:'10000'}));
  const holdings = ['6000','6000','8000'].map((pacBps,i)=>({
    id:String(i+1),accountId:i===2?'2':'1',instrumentId:String(i+1),instrumentName:'Fund '+i,currency:'EUR',pacBps,
  }));
  await page.route('**/v1.HoldingService/ListHoldings',route=>route.fulfill({json:{holdings}}));
  await page.route('**/v1.AccountService/ListAccounts',route=>route.fulfill({json:{accounts}}));
  await open('/investments','Investments');
  await page.getByRole('region',{name:'Holdings in North'}).getByText('€20.00 over budget').waitFor();
  await page.getByRole('region',{name:'Holdings in South'}).getByText('€20.00 unallocated').waitFor();
  const summary = page.getByRole('region',{name:'Investment summary in EUR'});
  await summary.getByText('Monthly PAC · Account over 100%').waitFor();
  await summary.getByRole('button',{name:'Filter by Other · —'}).waitFor();
});

test('Investment and account layouts in both themes on phone and desktop', {timeout:30000}, async t => {
  const { page, origin, errors } = await portfolioOnPhone(t);
  const holdings = [
    ['IE00BK5BQT80','World equities','equity',4200000,3750000,7500],
    ['IE00B4L5Y983','Global bonds','bond',1230000,1130000,2500],
    ['IE00BKM4GZ66','Emerging markets','equity',0,0,0],
  ].map(([instrument_isin,instrument_name,asset_class,value_minor,invested_minor,pac_bps]) => ({
    instrument_isin,instrument_name,asset_class,value_minor,invested_minor,pac_bps,
    instrument_type:'etf',pac_frequency:'monthly',is_pac:pac_bps>0,
  }));
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[
    {name:'North Broker',currency:'EUR',account_type:'broker',balance_minor:185000,pac_amount_minor:80000,holdings},
    {name:'Rainy day',currency:'EUR',account_type:'bank',balance_minor:860000,
      interest_tiers:[{position:0,fixed_rate_bps:300}],tax_bps:2000,annual_fee_minor:1200},
  ]};
  const restore = await page.request.post(origin+'/v1.SystemService/RestoreBackup',
    {data:{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')}});
  assert.equal(restore.status(),200);
  await page.route('**/v1.HoldingService/ListHoldings',async route=>{
    const json = await (await route.fetch()).json();
    for (const row of json.holdings) row.assetClass = holdings.find(h=>h.instrument_isin===row.instrumentIsin).asset_class;
    await route.fulfill({json});
  });
  const snapshots = [402,420,411,438,452,489,466,497,505,534,521,543].map((value,i)=>({
    id:String(i+1),observedOn:'2025-'+String(i+1).padStart(2,'0')+'-01',currency:'EUR',
    portfolioMinor:String(value*10000),investedMinor:String(4000000+i*80000),
  }));
  await page.route('**/v1.SnapshotService/ListSnapshots',route=>route.fulfill({json:{snapshots}}));
  await page.emulateMedia({reducedMotion:'reduce'});
  const main = page.getByRole('main');
  for (const scheme of ['light','dark']) {
    await page.route('**/v1.ProfileService/GetProfile',route=>route.fulfill({json:{profile:{theme:scheme+':ocean'}}}));
    for (const section of ['investments','accounts']) {
      await page.goto(origin+'/'+section);
      await page.locator('html[data-mantine-color-scheme='+scheme+']').waitFor();
      await main.getByRole('heading',{name:section,exact:false}).first().waitFor();
      for (const width of [1366,390]) {
        await page.setViewportSize({width,height:width===390?844:900});
        if (section==='accounts') {
          await page.getByLabel('Sort accounts').waitFor({state:width===390?'visible':'hidden'});
          await main.getByRole('button',{name:'Expand Rainy day'}).waitFor();
        } else {
          const broker = main.getByRole('region',{name:'Holdings in North Broker'});
          await broker.getByText('Emerging markets',{exact:true}).waitFor();
          await broker.getByText('3 positions',{exact:true}).waitFor();
          assert.equal(await broker.getByText('Equity',{exact:true}).count(),2);
          const title = await broker.getByRole('heading',{name:'North Broker'}).boundingBox();
          const quick = await broker.getByRole('button',{name:'Quick entry for North Broker'}).boundingBox();
          assert.ok(title.x + title.width <= quick.x && title.y < quick.y + quick.height);
          const budget = await broker.getByRole('button',{name:'Edit monthly budget for North Broker'}).boundingBox();
          const value = await broker.getByText('€54,300.00',{exact:true}).boundingBox();
          assert.ok(value.x + value.width < budget.x && Math.abs(value.y - budget.y) < 12);
          await main.getByRole('img',{name:/Investment history/}).waitFor();
          await main.getByRole('region',{name:'Investment summary in EUR'}).getByText('€54,300.00',{exact:true}).waitFor();
        }
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
        for (const role of ['button','textbox','combobox','searchbox']) {
          assert.equal(await main.getByRole(role,{name:'',exact:true}).count(),0,section+' unnamed '+role);
        }
        if (process.env.SQUIRREL_VISUALS) {
          const dir = fileURLToPath(new URL('../tmp/visual-baselines/',import.meta.url));
          const name = [section,scheme,width].join('-')+'.png';
          await mkdir(dir,{recursive:true});
          const png = await main.screenshot({animations:'disabled'});
          if (process.env.SQUIRREL_VISUALS==='update') await writeFile(join(dir,name),png);
          else if (!png.equals(await readFile(join(dir,name)))) {
            await writeFile(join(dir,'actual-'+name),png);
            assert.fail('Compare '+name+' and actual-'+name+' in '+dir);
          }
        }
      }
    }
  }
  assert.deepEqual(errors,[]);
});

test('statement columns follow one account and require review for a new holding', async t => {
  const {page, origin, errors, open} = await portfolioOnPhone(t);
  const post = async (path, data = {}) => {
    const response = await page.request.post(origin+'/v1.'+path,{data});
    assert.ok(response.ok(),path);
    return response.json();
  };
  const first = 'IE00BK5BQT80', second = 'IE00B4L5Y983', third = 'IE00B3RBWM25';
  const position = (instrument_isin,instrument_name,value_minor) => ({
    instrument_isin, instrument_name, instrument_type:'etf', value_minor, invested_minor:value_minor, pac_frequency:'monthly',
  });
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[
    {name:'North',account_type:'broker',currency:'EUR',holdings:[position(first,'River',10000),position(second,'Lake',0)]},
    {name:'South',account_type:'broker',currency:'EUR',holdings:[position(third,'Pine',5000)]},
  ]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const holdings = async () => (await post('HoldingService/ListHoldings')).holdings;
  const before = await holdings();
  const dialog = page.getByRole('dialog');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const sheet = 'Name;Closing price total;ISIN;Valuta\n"River; Class A";1.200,50;'+first+';EUR';
  const paste = async name => {
    await open('/investments','Investments');
    await page.getByRole('button',{name:'Quick entry for '+name}).click();
    await dialog.getByText('Paste values',{exact:true}).click();
    await dialog.getByLabel('ISIN · Value',{exact:true}).fill(sheet);
  };
  await paste('North');
  const market = dialog.getByLabel('Market value',{exact:true});
  await market.selectOption('2');
  await dialog.getByText('Use each column only once.').waitFor();
  await market.selectOption('1');
  await dialog.getByText('Check change',{exact:true}).waitFor();
  await dialog.getByText(/1 missing from statement/).click();
  await dialog.getByText('Lake · '+second).waitFor();
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  await button('Remember layout').click();
  await button('Forget layout').waitFor();
  const stored = await page.evaluate(() => Object.entries(localStorage).filter(([k])=>k.startsWith('squirrel.statement.')));
  assert.equal(stored.length,1);
  assert.doesNotMatch(JSON.stringify(stored), /River|IE00|Closing price|200,50|North/);
  await paste('South');
  await dialog.getByText(/Choose the required columns/).waitFor();
  assert.equal(await market.inputValue(),'');
  await paste('North');
  await page.setViewportSize({width:1366,height:840});
  await dialog.getByText('Saved columns',{exact:true}).waitFor();
  assert.equal(await market.inputValue(),'1');
  const text = dialog.getByLabel('ISIN · Value',{exact:true});
  await text.fill(sheet.replace('Closing price total','Other amount'));
  await dialog.getByText(/Choose the required columns/).waitFor();
  assert.equal(await market.inputValue(),'');
  await text.fill(sheet.replace(';EUR',';USD'));
  await dialog.getByText(/Expected EUR/).waitFor();
  await text.fill(sheet+'\nRiver;50;'+first+';EUR');
  await dialog.getByText(/Duplicate ISIN/).waitFor();
  await text.fill(sheet+'\nPine;80;'+third+';EUR');
  await dialog.getByText('New holding',{exact:true}).waitFor();
  assert.ok(await button('Review (1)').isDisabled());
  await dialog.getByLabel('Add Pine to this account').check();
  await dialog.getByLabel('Invested capital for Pine').fill('75');
  const total = dialog.getByLabel('Bank total (optional)');
  await total.fill('1200.50');
  assert.ok(await button('Review (2)').isDisabled());
  await total.fill('1280.50');
  await button('Review (2)').click();
  assert.deepEqual(await holdings(),before);
  assert.ok(await button('Update values').isDisabled());
  await dialog.getByLabel(/I reviewed/).check();
  await button('Update values').click();
  await dialog.waitFor({state:'hidden'});
  const saved = await holdings();
  const north = saved.filter(h=>h.accountName==='North');
  assert.equal(north.length,3);
  assert.equal(north.find(h=>h.instrumentIsin===first).valueMinor,'120050');
  assert.equal(north.find(h=>h.instrumentIsin===third).investedMinor,'7500');
  assert.equal(north.find(h=>h.instrumentIsin===second).valueConfirmedAt,undefined);
  assert.equal(saved.find(h=>h.accountName==='South').valueMinor,'5000');
  assert.deepEqual(errors,[]);
});

test('freshness drills into just the selected field, including zero holdings', async t => {
  const {page,origin,open,errors} = await portfolioOnPhone(t);
  const post = async (path,data = {}) => {
    const reply = await page.request.post(origin+'/v1.'+path,{data});
    assert.ok(reply.ok(),path);
    return reply.json();
  };
  const old = '2020-01-01T00:00:00Z';
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[
    {name:'Bank',account_type:'broker',currency:'EUR',balance_minor:80000,balance_confirmed_at:new Date().toISOString(),
      holdings:['IE00BK5BQT80','IE00B4L5Y983'].map((instrument_isin,i)=>({
        instrument_isin,instrument_name:i?'Lake':'River',instrument_type:'etf',value_minor:i?0:20000,
        invested_minor:i?0:12000,value_confirmed_at:i?'':old,pac_frequency:'monthly',
      }))},
  ]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  await open('/overview','Portfolio freshness · EUR');
  const section = page.getByRole('heading',{name:/Portfolio freshness/}).locator('..').locator('..');
  const group = name => section.getByRole('button',{name});
  assert.match(await group(/Portfolio · Last 30 days/).innerText(),/80.0%/);
  await group(/Portfolio · Over 30 days/).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Market value for River in Bank',{exact:true}).waitFor();
  assert.equal(await dialog.getByLabel(/Cash balance|Cost basis|for Lake/).count(),0);
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await section.getByText('Cost basis',{exact:true}).click();
  await group(/Cost basis · Unchecked · 2/).press('Enter');
  await dialog.getByLabel('Cost basis for Lake in Bank',{exact:true}).waitFor();
  await dialog.getByLabel('Confirm cost basis for River in Bank').check();
  await dialog.getByRole('button',{name:'Update values'}).click();
  await dialog.waitFor({state:'hidden'});
  const {holdings} = await post('HoldingService/ListHoldings');
  const river = holdings.find(h=>h.instrumentName==='River');
  assert.ok(river.investedConfirmedAt);
  assert.equal(Date.parse(river.valueConfirmedAt),Date.parse(old));
  assert.equal(holdings.find(h=>h.instrumentName==='Lake').investedConfirmedAt,undefined);
  await page.setViewportSize({width:1366,height:840});
  await section.getByText('Cash',{exact:true}).click();
  await group(/Cash · Last 30 days/).click();
  await dialog.getByLabel('Cash balance for Bank').waitFor();
  assert.equal(await dialog.getByText('River').count(),0);
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await page.keyboard.press('Control+h');
  await section.getByText('••••••',{exact:true}).first().waitFor();
  assert.ok(await group(/Cash · Last 30 days/).isDisabled());
  assert.deepEqual(errors,[]);
});

test('review drafts survive a refresh and undo restores amounts and the daily snapshot',async t=>{
  const {page,origin,open,errors} = await portfolioOnPhone(t);
  const post = async (path,data = {}) => {
    const reply = await page.request.post(origin+'/v1.'+path,{data});
    assert.ok(reply.ok(),path);
    return reply.json();
  };
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[
    {name:'Bank',account_type:'broker',currency:'EUR',balance_minor:80000,notes:'Private bank note',
      holdings:[{instrument_isin:'IE00BK5BQT80',instrument_name:'River',instrument_type:'etf',
        value_minor:20000,invested_minor:12000,pac_frequency:'monthly',notes:'Private holding note'}]},
  ]};
  await post('SystemService/RestoreBackup',{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')});
  const get = () => post('HoldingService/ListHoldings');
  const before = await get();
  const dialog = page.getByRole('dialog');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const update = () => page.getByRole('button',{name:'Update values',exact:true}).first().click();
  await open('/overview','Current net worth');
  await update();
  await button('Quick entry').click();
  await dialog.getByLabel('New value for River').fill('151');
  await page.waitForFunction(()=>Object.values(sessionStorage).some(v=>v.includes('"151"')));
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)),/Private bank|Private holding/);
  await page.reload();
  await update();
  await button('Resume review').click();
  assert.equal(await dialog.getByLabel('New value for River').inputValue(),'151');
  await button('Review (1)').click();
  await dialog.getByText('Value €200.00 → €151.00').waitFor();
  await page.reload();
  await update();
  await button('Resume review').click();
  await dialog.getByText('Value €200.00 → €151.00').waitFor();
  assert.deepEqual(await get(),before);
  await button('Update values').click();
  await dialog.waitFor({state:'hidden'});
  assert.equal((await get()).holdings[0].valueMinor,'15100');
  await page.reload();
  await update();
  await page.route('**/v1.SnapshotService/ListReviews', r=>r.fulfill({
    status:503,json:{code:'unavailable',message:'History offline'},
  }),{times:1});
  await button('Review history').click();
  await dialog.getByRole('alert').getByText('History offline',{exact:true}).waitFor();
  await button('Retry').click();
  await button('Preview undo').click();
  await dialog.getByText('€151.00 → €200.00').waitFor();
  await dialog.getByText('Remove the new snapshot').waitFor();
  assert.equal((await get()).holdings[0].valueMinor,'15100');
  await button('Undo this review').click();
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(await get(),before);
  assert.equal((await post('SnapshotService/ListSnapshots')).snapshots?.length ?? 0,0);
  assert.deepEqual(errors,[]);
});

test('clustered snapshot dates stay readable on phone and desktop',async t=>{
  const {page,origin,open,errors} = await portfolioOnPhone(t,true);
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[{name:'Bank',account_type:'broker',currency:'EUR',balance_minor:80000,
    holdings:[{instrument_isin:'IE00BK5BQT80',instrument_name:'River',instrument_type:'etf',value_minor:0,invested_minor:0,pac_frequency:'monthly'}]}]};
  const reply=await page.request.post(origin+'/v1.SystemService/RestoreBackup',{data:{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')}});
  assert.ok(reply.ok());
  const dates=['2025-08-25','2025-08-26','2025-08-27','2025-09-07','2025-09-19','2025-10-12'];
  const snapshots=dates.map((observedOn,i)=>({
    id:String(i+1),observedOn,currency:'EUR',cashMinor:String(1000+i*100),
    portfolioMinor:String(10000+i*500),investedMinor:'8000',totalMinor:String(11000+i*600),
    positions:[{isin:'IE00BK5BQT80',name:'River',valueMinor:String(10000+i*500),investedMinor:'8000'}],
  }));
  await page.route('**/v1.SnapshotService/ListSnapshots',route=>route.fulfill({json:{snapshots}}));
  await open('/overview','Wealth history');
  const chart = page.getByRole('img',{name:/Wealth history/});
  const checkTicks = async () => {
    const boxes = await chart.locator('text[text-anchor="start"],text[text-anchor="middle"],text[text-anchor="end"][y]').evaluateAll(nodes =>
      nodes.filter(n=>Number(n.getAttribute('x'))>66).map(n=>n.getBoundingClientRect()));
    assert.ok(boxes.length>=2);
    for(let i=1;i<boxes.length;i++) assert.ok(boxes[i].left>=boxes[i-1].right+4,'date labels overlap');
  };
  await checkTicks();
  await chart.tap({position:{x:76,y:80}});
  await page.getByRole('tooltip').getByText('€110.00',{exact:true}).waitFor();
  await chart.press('Escape');
  await page.setViewportSize({width:1366,height:820});
  await page.waitForFunction(()=>document.querySelector('.wealth-chart')?.viewBox.baseVal.width>500);
  await checkTicks();
  const box = await chart.boundingBox();
  await page.mouse.move(box.x+74+(box.width-94)*13/48,box.y+80);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width-21,box.y+80,{steps:10});
  await page.mouse.up();
  const from = page.getByLabel('From',{exact:true});
  const to = page.getByLabel('To',{exact:true});
  assert.equal(await from.inputValue(),dates[3]);
  assert.equal(await to.inputValue(),dates[5]);
  const compare = page.getByRole('button',{name:/Compare snapshots/});
  assert.match(await compare.innerText(),/\+€12\.00/);
  const panel = compare.locator('..');
  await panel.getByText('River',{exact:true}).waitFor();
  await panel.getByText('+€2.00',{exact:true}).waitFor();
  await panel.getByText('+€10.00',{exact:true}).first().waitFor();
  await page.keyboard.press('Control+h');
  await compare.getByText(/••••••/).waitFor();
  assert.doesNotMatch(await panel.innerText(),/€/);
  await page.keyboard.press('Control+h');
  await from.selectOption(dates[2]);
  await page.getByText(dates[2]+' → '+dates[5],{exact:true}).waitFor();
  await chart.press('Escape');
  await from.waitFor({state:'hidden'});
  const allocation = page.getByRole('heading',{name:'Asset allocation'}).locator('..');
  await allocation.getByTitle('Cash',{exact:true}).click();
  await allocation.getByText('Bank',{exact:true}).waitFor();
  await allocation.getByRole('button',{name:/Explore (?!Cash)/}).click();
  await allocation.getByText('River · Bank',{exact:true}).waitFor();
  await page.goto(origin+'/investments');
  await compare.click();
  assert.equal(await from.inputValue(),dates[4]);
  await from.selectOption(dates[1]);
  await to.selectOption(dates[3]);
  await page.getByText(dates[1]+' → '+dates[3],{exact:true}).waitFor();
  assert.match(await compare.innerText(),/\+€10\.00/);
  await page.getByRole('button',{name:'Reset zoom'}).click();
  await from.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
});

test('Market cards, charts and search use the shell palette in both themes', async t => {
  const { page, origin, errors } = await portfolioOnPhone(t);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.addInitScript(()=>localStorage.setItem('squirrel.accent','amber'));
  const observedOn = '2025-03-10';
  const rates = ['Deposit facility','Marginal lending','Main refinancing'].map((label,i) =>
    ({code:['DFR','MLFR','MRR_FR'][i],label,observedOn,rateBps:200+i*25}));
  await page.route('**/v1.RateService/ListReferenceRates',r=>r.fulfill({json:{rates}}));
  await page.route('**/v1.RateService/GetMarketContext',r=>r.fulfill({json:{
    metrics: [
      {code:'RISK_SENTIMENT_SCORE',value:82},{code:'US_RECESSION_SCORE',value:53},
      {code:'SAHM_RULE',value:0.1},{code:'RECESSION_PROBABILITY',value:1.2},
      {code:'CREDIT_SPREAD_US_HY',value:3.3},{code:'VOLATILITY_VIX',value:16},
      {code:'EQUITY_SP500',category:'equity_market',label:'Example index',value:5000,distance52wHigh:-4},
    ].map(m=>({...m,observedOn})),
    observations: rates.flatMap(({code},j)=>[1,2,3].map(i=>({code,observedOn:'2025-03-0'+i,value:2+j+i/10}))),
  }}));
  for (const [scheme,accent] of [['dark','teal'],['light','violet']]) {
    await page.route('**/v1.ProfileService/GetProfile',r=>r.fulfill({json:{profile:{theme:scheme+':'+accent}}}));
    await page.setViewportSize({width:1440,height:940});
    await page.goto(origin+'/market');
    await page.locator('html[data-mantine-color-scheme='+scheme+'][data-accent='+accent+']').waitFor();
    await page.getByText('Deposit facility',{exact:true}).waitFor();
    const range = page.getByRole('radiogroup',{name:'Policy rates history range'});
    if (scheme === 'dark') await range.getByText('3Y',{exact:true}).click();
    assert.equal(await range.getByRole('radio',{name:'3Y'}).isChecked(),true);
    assert.equal(await page.evaluate(()=>localStorage.getItem('squirrel.marketChartRange.policy_rates_history')),'3y');
    const chart = page.getByRole('img',{name:/Policy rates history/});
    await chart.waitFor();
    const dates = (await chart.locator('text').allTextContents()).filter(label=>label.startsWith('2025-'));
    assert.equal(dates[0],'2025-03-01');
    assert.equal(dates.at(-1),'2025-03-03');
    await chart.press('Home');
    await page.getByRole('tooltip').getByText('2025-03-01').waitFor();
    await chart.press('End');
    await page.getByRole('tooltip').getByText('2025-03-03').waitFor();
    await chart.press('Escape');
    const toggle = page.getByRole('button',{name:'Deposit Facility',exact:true});
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'),'false');
    assert.equal(await chart.locator('path[stroke]').count(),2);
    assert.doesNotMatch(await chart.getAttribute('aria-label'), /Deposit Facility/);
    await toggle.click();
    const colors = locator => locator.evaluate(el=>{
      const s = getComputedStyle(el);
      return [s.backgroundColor,s.borderRightColor,s.color];
    });
    const shell = await colors(page.locator('.app-sidebar'));
    assert.equal(await page.locator('.sidebar-user-card').getByText('Personal Portfolio',{exact:true}).count(),1);
    assert.equal(await page.getByText(/stash, track & grow/i).count(),1);
    assert.equal(await page.getByText('recessiondashboard.com',{exact:true}).count(),1);
    assert.equal(await page.getByRole('link',{name:'recessiondashboard.com'}).getAttribute('href'),'https://recessiondashboard.com/');
    const panel = label => page.getByText(label,{exact:true}).first().locator('xpath=ancestor::*[contains(@class,"mantine-Paper-root")][1]');
    for (const label of ['Risk Sentiment & Allocation','Recession Score & Signals','Deposit facility','Example index','Policy rates history']) {
      assert.deepEqual(await colors(panel(label)),shell,scheme+' '+label);
    }
    const inset = await colors(panel('Risk Index'));
    assert.notEqual(inset[0],shell[0]);
    assert.deepEqual(inset.slice(1),shell.slice(1));
    assert.deepEqual(await colors(panel('Sahm Rule')),inset);
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    const search = dialog.getByPlaceholder(/Search actions/);
    await search.waitFor();
    assert.deepEqual(await colors(dialog),shell);
    await search.fill('Set Accent: Ocean');
    await dialog.getByText('Set Accent: Ocean Blue').click();
    await dialog.waitFor({state:'hidden'});
    await page.locator('html[data-accent=ocean]').waitFor();
    const [active, primary] = await page.evaluate(()=>{
      const style = getComputedStyle(document.documentElement);
      return ['--mantine-color-teal-5','--mantine-primary-color-5'].map(k=>style.getPropertyValue(k).trim());
    });
    assert.ok(active && active === primary, 'startup accent overrides the selected theme');
    const strokes = await chart.locator('path[stroke]').evaluateAll(lines=>lines.map(l=>getComputedStyle(l).stroke));
    assert.equal(new Set(strokes).size,3,'accent makes policy rate curves indistinguishable');
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Open navigation'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.deepEqual(await colors(panel('Deposit facility')),shell);
  }
  assert.deepEqual(errors,[]);
});

test('portfolio editors validate before writing, keep failed drafts and clear cancelled ones', async t => {
  const { page, open, errors } = await portfolioOnPhone(t);
  await open('/accounts','Add account');
  const dialog = page.getByRole('dialog');
  const button = name => page.getByRole('button',{name,exact:true});
  const save = button('Save account');
  const name = dialog.getByLabel(/^Name/);
  const balance = dialog.getByLabel(/^Current cash balance/);
  let attempts = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/v1.AccountService/CreateAccount',async route=>{
    if (++attempts > 1) return route.continue();
    await pending;
    await route.fulfill({status:400,json:{code:'invalid_argument',message:'Test save failed'}});
  });
  await button('Add account').click();
  await save.waitFor();
  const checkActions = async action => {
    const [cancel, submit] = await Promise.all([button('Cancel').boundingBox(), action.boundingBox()]);
    assert.ok(cancel.x + cancel.width <= submit.x && Math.abs(cancel.y - submit.y) < 2);
    assert.ok(submit.y + submit.height <= page.viewportSize().height);
  };
  await checkActions(save);
  await save.click();
  assert.ok(await name.evaluate(el=>el === document.activeElement));
  await name.fill('River Bank');
  await balance.fill('');
  await save.click();
  assert.ok(await balance.evaluate(el=>el === document.activeElement));
  await balance.fill('0');
  await balance.press('Enter');
  await button('Add tier').click();
  assert.equal(await dialog.getByLabel('Remove tier').count(),2);
  await dialog.getByLabel('Remove tier').last().click();
  assert.equal(attempts,0);
  const request = page.waitForRequest('**/v1.AccountService/CreateAccount');
  await save.click();
  await request;
  await page.keyboard.press('Escape');
  assert.ok(await button('Cancel').isDisabled());
  release();
  await dialog.getByRole('alert').getByText(/Test save failed/).waitFor();
  assert.equal(await name.inputValue(),'River Bank');
  await page.route('**/v1.AccountService/ListAccounts',r=>r.fulfill({
    status:503,json:{code:'unavailable',message:'Accounts offline'},
  }),{times:1});
  await save.press('Enter');
  await dialog.waitFor({state:'hidden'});
  const stale = page.getByRole('alert').filter({hasText:'Portfolio may be out of date'});
  await stale.getByText('Accounts offline',{exact:true}).waitFor();
  await stale.getByRole('button',{name:'Retry'}).click();
  await stale.waitFor({state:'hidden'});
  await page.getByText('River Bank',{exact:true}).first().waitFor();
  assert.equal(attempts,2);

  await open('/instruments','Instrument finder');
  for (const width of [390,1366]) {
    await page.setViewportSize({width,height:844});
    await button('Add instrument').click();
    await name.waitFor();
    assert.equal(await name.inputValue(),'');
    await checkActions(button('Save instrument'));
    await name.fill('Cancelled draft');
    await button('Cancel').click();
    await dialog.waitFor({state:'hidden'});
  }
  assert.deepEqual(errors,[]);
});

test('market retries keep saved rates, source warnings and manual refresh separate', async t => {
  const { page, open, errors } = await portfolioOnPhone(t);
  const requests = [];
  const observedOn = '2025-02-01';
  await page.route('**/v1.RateService/ListReferenceRates',r=>r.fulfill({json:{rates:[
    {code:'DFR',label:'Saved rate',observedOn,rateBps:250},
  ]}}));
  await page.route('**/v1.RateService/GetMarketContext',r=>{
    requests.push(!!r.request().postDataJSON().forceRefresh);
    return requests.length === 2 ? r.fulfill({json:{
      warnings:['Partial series'],metrics:[{code:'EQUITY_SP500',category:'equity_market',label:'Saved index',value:5100,observedOn}],
    }}) : r.fulfill({status:503,json:{code:'unavailable',message:'Market offline'}});
  });
  await open('/market','Market Context');
  const failure = page.getByRole('alert').filter({hasText:'Market offline'});
  await failure.getByRole('button',{name:'Retry'}).waitFor();
  await page.getByText('Saved rate',{exact:true}).waitFor();
  await failure.getByRole('button',{name:'Retry'}).click();
  await page.getByText('Saved index',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Refresh all'}).click();
  await failure.waitFor();
  assert.ok(await page.getByText('Saved index',{exact:true}).isVisible());
  assert.ok(await page.getByText('Partial series',{exact:true}).isVisible());
  assert.deepEqual(requests,[false,false,true]);
  assert.deepEqual(errors,[]);
});

test('Agent requests chat history on demand and keeps failed deletions recoverable', async t => {
  const {page, origin, errors} = await portfolioOnPhone(t);
  const chat = {id:'chat-history',title:'Review',messages:[{role:'user',content:'Sample question'}]};
  assert.ok((await page.request.post(origin+'/v1.SystemService/SaveChatSession', {data:chat})).ok());
  let lists = 0;
  page.on('request', request => { if (request.url().endsWith('/ListChatSessions')) lists++; });
  await page.goto(origin+'/agent?session='+chat.id);
  await page.getByText('Sample question', {exact:true}).waitFor();
  assert.equal(lists, 0);
  const pending = Promise.withResolvers();
  await page.route('**/v1.SystemService/ListChatSessions', async route => {
    await pending.promise;
    await route.fulfill({status:503,json:{code:'unavailable',message:'History offline'}});
  }, {times:1});
  const history = page.getByRole('dialog',{name:/Chat history/});
  const loading = history.getByRole('status',{name:'Loading chat history…'});
  try {
    await page.getByRole('button',{name:'History',exact:true}).click();
    await loading.waitFor();
    assert.equal(await history.getByText('No saved conversations yet').count(),0);
  } finally { pending.resolve(); }
  await history.getByText('History offline').waitFor();
  assert.equal(await loading.count(),0);
  await history.getByRole('button',{name:'Retry'}).click();
  await history.getByRole('button',{name:'Open chat Review'}).waitFor();
  await history.getByRole('button',{name:'Delete chat'}).click();
  const confirm = page.getByRole('dialog',{name:'Delete chat?'});
  await confirm.getByText(/Review/).first().waitFor();
  await page.route('**/v1.SystemService/DeleteChatSession', route =>
    route.fulfill({status:503,json:{code:'unavailable',message:'Delete failed'}}), {times:1});
  const remove = confirm.getByRole('button',{name:'Delete chat'});
  await remove.click();
  await confirm.getByText('Delete failed').waitFor();
  await remove.click();
  await history.getByText('No saved conversations yet').waitFor();
  assert.equal(new URL(page.url()).searchParams.has('session'),false);
  assert.deepEqual(errors,[]);
});

test('Portfolio structure, geography and FX follow accounts and PAC without mixing currencies', async t => {
  const {page, origin, errors} = await portfolioOnPhone(t,true);
  await page.route('**/v1.ProfileService/GetProfile',route=>route.fulfill({json:{profile:{theme:'dark:ocean'}}}));
  const ids = ['IE00BK5BQT80','IE00B4L5Y983','IE00BKM4GZ66','IE00B3XXRP09'];
  const position = (i, name, value, pac = 0) => ({
    instrument_isin:ids[i-1], instrument_name:name, instrument_type:'etf',
    value_minor:value, invested_minor:value, pac_frequency:'monthly',is_pac:!!pac,pac_bps:pac,
  });
  const seed = {app:'squirrel',version:1,snapshots:[],accounts:[
    {name:'North Broker',account_type:'broker',currency:'EUR',balance_minor:25000,pac_amount_minor:50000,holdings:[
      position(1,'World equities',3600000,6000),position(2,'Global bonds',1200000,4000),position(3,'Physical gold',480000),position(4,'Small cap',0)]},
    {name:'South Broker',account_type:'broker',currency:'EUR',holdings:[position(1,'World equities',720000)]},
    {name:'USD Broker',account_type:'broker',currency:'USD',holdings:[position(1,'World equities',20000)]},
  ]};
  const restore = await page.request.post(origin+'/v1.SystemService/RestoreBackup',
    {data:{backupData:Buffer.from(JSON.stringify(seed)).toString('base64')}});
  assert.ok(restore.ok(), await restore.text());
  await page.route('**/v1.HoldingService/ListHoldings',async route=>{
    const response = await route.fetch();
    const json = await response.json();
    for (const row of json.holdings) row.assetClass = ['equity','bond','commodity','equity'][ids.indexOf(row.instrumentIsin)];
    await route.fulfill({response,json});
  });
  const calls = [];
  await page.route('**/v1.SummaryService/GetGeoRadar',async route => {
    const body = route.request().postDataJSON();
    calls.push(body);
    if (body.accountIds?.length === 3) return route.fulfill({status:503,json:{code:'unavailable',message:'Rate unavailable'}});
    return route.continue();
  });
  await page.setViewportSize({width:1366,height:900});
  await page.goto(origin+'/investments/analysis');
  const mix = page.getByRole('region',{name:'Asset allocation'});
  const geo = page.getByRole('region',{name:'Geography and currencies'});
  await mix.getByText('€60,000.00',{exact:true}).waitFor();
  await geo.getByText('€60,000.00',{exact:true}).first().waitFor();
  assert.equal(calls.at(-1).accountIds.length,2);
  assert.equal(calls.at(-1).valuationCurrency,'EUR');
  for (const name of ['Equity','Bond','Commodity']) await mix.getByText(name,{exact:true}).waitFor();
  const colors = await mix.locator('svg circle:not(:first-child)').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).stroke));
  assert.equal(new Set(colors).size, 3, 'all classes must stay distinct with a blue accent');
  const dialog = page.getByRole('dialog');
  const checkParts = async (name, expected) => {
    await page.getByRole('dialog',{name:name+' contributions'}).waitFor();
    const text = await dialog.innerText();
    for (const part of expected) assert.ok(text.includes(part), part + ' missing in ' + text);
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
  };
  const requests = calls.length;
  const ring = await mix.locator('.asset-ring').boundingBox();
  await page.mouse.click(ring.x + ring.width * .85, ring.y + ring.height / 2);
  await checkParts('Equity',['€43,200.00','North Broker','€36,000.00','South Broker','€7,200.00','Small cap','€0.00']);
  await geo.getByRole('button',{name:'Show North America contributions'}).press('Enter');
  await checkParts('North America',['Geographic estimate','Global bonds','€8,280.00']);
  await geo.getByRole('button',{name:'Show USD contributions'}).click();
  await checkParts('USD',['€12,720.00','€7,920.00','€4,800.00','Physical gold']);
  await geo.getByLabel('Geographic breakdown').selectOption('Countries');
  await geo.getByRole('button',{name:'Show United States contributions'}).click();
  await checkParts('United States',['Global bonds','€7,920.00']);
  assert.equal(calls.length,requests);
  await geo.getByLabel('Include cash').check();
  await geo.getByText('€60,250.00',{exact:true}).first().waitFor();
  await geo.getByRole('button',{name:'Show EUR contributions'}).click();
  await checkParts('EUR',['Cash','North Broker','€250.00','€970.00']);
  await mix.getByRole('button',{name:'Focus South Broker'}).press('Enter');
  await geo.getByText('€7,200.00',{exact:true}).first().waitFor();
  assert.ok(new URL(page.url()).searchParams.has('accounts'));
  await page.getByRole('button',{name:'Full portfolio',exact:true}).click();
  await geo.getByText('€60,000.00',{exact:true}).first().waitFor();
  const filter = page.getByRole('combobox',{name:'Filter by account',exact:true});
  await filter.fill('North');
  await page.getByRole('option',{name:'North Broker'}).click();
  await page.keyboard.press('Escape');
  await mix.getByText('€52,800.00',{exact:true}).waitFor();
  await geo.getByText('€52,800.00',{exact:true}).first().waitFor();
  assert.equal(calls.at(-1).accountIds.length,1);
  await page.getByText('Small cap',{exact:true}).first().waitFor();
  await page.getByText('After next PAC',{exact:true}).click();
  await mix.getByText('€53,300.00',{exact:true}).waitFor();
  await geo.getByText('€53,300.00',{exact:true}).first().waitFor();
  assert.equal(calls.at(-1).afterPac,true);
  await mix.getByRole('button',{name:'Show Equity contributions'}).press('Enter');
  await checkParts('Equity',['After next PAC','€36,300.00','Small cap']);
  await page.keyboard.press('Control+h');
  for (const area of [mix,geo]) assert.doesNotMatch(await area.innerText(), /[$€]/);
  await mix.getByRole('button',{name:'Show Bond contributions'}).click();
  await dialog.waitFor();
  assert.doesNotMatch(await dialog.innerText(), /[$€]/);
  await checkParts('Bond',['••••••']);
  await page.keyboard.press('Control+h');
  await page.getByRole('button',{name:'Full portfolio',exact:true}).click();
  await page.getByText('Now',{exact:true}).click();
  await geo.getByText('€60,000.00',{exact:true}).first().waitFor();
  await geo.getByLabel('Combine currencies in EUR').check();
  await geo.getByText('Rate unavailable').waitFor();
  assert.equal(calls.at(-1).accountIds.length,3);
  await page.getByRole('button',{name:/USD · \$200/}).click();
  assert.equal(await page.getByLabel('Filter by currency').inputValue(), 'USD');
  await geo.getByText('$200.00',{exact:true}).first().waitFor();
  assert.equal(calls.at(-1).valuationCurrency,'USD');
  assert.equal(calls.at(-1).accountIds.length,1);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await page.getByLabel('Filter by currency').selectOption('EUR');
  await geo.getByText('€60,000.00',{exact:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await geo.getByRole('button',{name:'Show USD contributions'}).tap();
  await checkParts('USD',['€12,720.00','€7,920.00','€4,800.00']);
  assert.deepEqual(errors,[]);
});
