import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { chromium } from 'playwright';

test('disposable portfolio on a phone', { timeout: 60000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'squirrel-browser-'));
  const config = join(dir, 'config.yaml');
  await writeFile(config, 'listen: 127.0.0.1:0\ndatabase: demo.db\n');
  const app = spawn(fileURLToPath(new URL('../bin/squirrel', import.meta.url)), ['-config', config], { cwd: dir });
  const exit = once(app, 'exit');
  let browser;
  t.after(async () => {
    await browser?.close();
    app.kill();
    await exit;
    await rm(dir, { recursive: true, force: true });
  });
  const logs = createInterface({input: app.stderr});
  const [line] = await once(logs, 'line', { signal: AbortSignal.timeout(10000) });
  const origin = line.match(/url=(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
  assert.ok(origin, line);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const open = async (path, text) => {
    await page.goto(origin + path);
    await page.getByText(text, {exact: true}).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, path);
  };
  await open('/holdings', 'Investments');
  await open('/drafts', 'Model Holdings & Target Percentage Shares');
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
  await open('/advisor', 'Portfolio Advisor');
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
  await page.goto(origin + '/overview');
  const save = page.getByRole('button', { name: 'Save snapshot' });
  await save.waitFor();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Search actions/).fill('snapshot');
  await page.getByText('Record Portfolio Snapshot', {exact: true}).click();
  await dialog.getByLabel('Cash balance for EUR test').fill('151');
  assert.equal(await dialog.getByLabel('Value for Example Zero ETF').count(), 2);
  await dialog.getByRole('button', { name: 'Save snapshot' }).click();
  await dialog.waitFor({state:'hidden'});
  const remove = page.getByRole('button', {name:'Delete snapshot'});
  await remove.first().waitFor();
  assert.equal(await remove.count(), 2);
  const prompt = page.waitForEvent('dialog');
  const click = save.click();
  const confirmation = await prompt;
  assert.match(confirmation.message(), /EUR, USD|USD, EUR/);
  await confirmation.dismiss();
  await click;
  await remove.first().click();
  assert.match(await dialog.innerText(), /EUR/);
  assert.match(await dialog.innerText(), /USD/);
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
  await page.getByRole('button', {name: 'Update values'}).click();
  await dialog.getByLabel('Cash balance for EUR test').waitFor();
  assert.equal(await dialog.getByRole('checkbox', {name: /Save dated snapshot/}).isChecked(), false);
  assert.equal(await dialog.getByText(/ · Review$/).count(), 3, 'only EUR cash was changed');
  await dialog.getByLabel('Value for Example Zero ETF in USD test').fill('125');
  await dialog.getByLabel('Return for Example Zero ETF in USD test').fill('25');
  await dialog.getByRole('button', {name: 'Update values'}).click();
  await dialog.waitFor({state: 'hidden'});
  await open('/accounts', 'Accounts');
  await page.getByRole('button', {name: 'Update values'}).click();
  await dialog.getByLabel('Cash balance for EUR test').waitFor();
  assert.equal(await dialog.getByText(/ · Review$/).count(), 2);
  await dialog.getByText('Edit date unknown · Review').waitFor();
  const gain = dialog.getByLabel('Return for Example Zero ETF in USD test');
  assert.match(await gain.inputValue(), /^25/);
  const value = dialog.getByLabel('Value for Example Zero ETF in USD test');
  await value.fill('110');
  assert.match(await gain.inputValue(), /^10/);
  await value.clear();
  assert.ok(await dialog.getByRole('button', {name: 'Update values'}).isDisabled());
  await dialog.getByRole('button', {name: 'Cancel'}).click();
  const after = await page.request.post(origin + '/v1.SnapshotService/ListSnapshots', { data: {} });
  assert.deepEqual((await after.json()).snapshots, snapshots);
  assert.deepEqual(errors, []);
});
