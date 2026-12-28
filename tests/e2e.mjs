import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';
import ExcelJS from 'exceljs';
import { matchesStatsDetail } from '../src/statsRange.ts';
import { createSeed } from '../src/domain.ts';

const relationState = createSeed();
assert.ok(relationState.entries.some(entry => matchesStatsDetail(entry, 'rel:' + encodeURIComponent('同事'), relationState)), 'relation table preset matches the related ledger records');
assert.ok(relationState.entries.every(entry => !matchesStatsDetail(entry, 'rel:同事|income', relationState) || entry.type === 'income'), 'gift-only relation preset excludes outgoing records');
assert.ok(relationState.entries.filter(entry => matchesStatsDetail(entry, '2026-12-01|2026-12-31|expense', relationState)).every(entry => entry.type === 'expense' && entry.date.startsWith('2026-12')), 'period table preset includes both date and direction filters');

const cwd = process.cwd();
const port = '4173';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', port, '--strictPort'], { cwd, stdio: 'ignore', windowsHide: true });
let browser;
const errors = [];
async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Vite preview exited with ' + server.exitCode);
    try { const response = await fetch('http://127.0.0.1:' + port); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error('Vite preview did not start in time');
}
try {
  await waitForServer();
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1228/chrome-win64/chrome.exe'),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ];
  const fs = await import('node:fs/promises');
  let executablePath;
  for (const candidate of candidates) try { await fs.access(candidate); executablePath = candidate; break; } catch {}
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath, channel: 'chromium' } : {}), args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1430, height: 1050 }, acceptDownloads: true });
  await page.addInitScript(() => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: async () => ({}) } }));
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__backupShares', { value: [], configurable: true });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }) => files?.length === 1 });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files }) => {
      const file = files?.[0];
      if (!file) throw new Error('Expected a single shared backup file');
      window.__backupShares.push({ name: file.name, size: file.size, type: file.type, content: await file.text() });
      return { activityType: 'com.baidu.netdisk' };
    } });
  });
  page.on('console', message => { if (message.type() === 'error') console.log('Browser console:', message.text()); });
  page.on('requestfailed', request => { if (request.url().includes('/ocr/')) console.log('OCR file request failed:', request.url(), request.failure()?.errorText); });
  await page.goto('http://127.0.0.1:' + port, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '开始使用', exact: true }).click();
  await page.getByRole('heading', { name: /你好/ }).waitFor();
  assert.equal(await page.locator('.nav-link.active').innerText(), '首页概览');
  assert.equal(await page.locator('.demo-badge').innerText(), '体验账本');
  assert.equal(await page.locator('.stat-grid .stat-card').count(), 4);
  assert.equal(await page.locator('.book-card').count(), 3, 'the dashboard shows a curated sample of three books');
  await page.screenshot({ path: 'artifacts/dashboard-desktop.png', fullPage: true });

  await page.keyboard.press('Control+k');
  const searchDialog = page.getByRole('dialog', { name: '搜索人情账簿' });
  await searchDialog.getByPlaceholder('搜索来往亲友、礼簿、记录或重要日子…').fill('张明');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await searchDialog.waitFor({ state: 'detached' });
  await page.locator('.contact-account-hero').waitFor();
  await page.keyboard.press('Control+k');
  await searchDialog.getByPlaceholder('搜索来往亲友、礼簿、记录或重要日子…').fill('张明');
  await page.getByRole('button', { name: '搜索全部记录' }).click();
  await page.getByRole('heading', { name: '来往明细' }).waitFor();
  assert.equal(await page.locator('.entries-table tbody tr').count(), 4, 'global search transfers its query into transaction history');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Escape');
  await searchDialog.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: '首页概览' }).first().click();

  await page.getByRole('button', { name: '记一笔', exact: true }).first().click();
  await page.getByLabel('礼金（元）').fill('666.50');
  await page.getByLabel(/来往人/).fill('测试新朋友');
  await page.getByRole('button', { name: /更多信息/ }).click();
  await page.locator('.entry-form .form-grid select').first().selectOption({ label: '同事' });
  await page.getByLabel('备注', { exact: true }).fill('回归验收记录');
  await page.getByRole('button', { name: '记下这份心意' }).click();
  await page.getByText('又一份心意被珍藏').waitFor();
  assert.ok(await page.getByText('测试新朋友').count() > 0, 'added entry is shown on the dashboard');

  await page.getByRole('button', { name: '记一笔', exact: true }).first().click();
  await page.getByRole('button', { name: '批量录入', exact: true }).click();
  await page.getByLabel('批量第1行姓名').fill('批量测试甲');
  await page.getByLabel('批量第1行金额').fill('123.45');
  await page.getByRole('button', { name: '再添一位亲友' }).click();
  await page.getByLabel('批量第2行姓名').fill('批量测试乙');
  await page.getByLabel('批量第2行金额').fill('200');
  const batchEntriesBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length);
  await page.getByRole('button', { name: '保存本批记录' }).click();
  await page.getByText(/已保存 2 份心意/).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), batchEntriesBefore + 2, 'batch entry persists both ledger rows together');

  await page.getByRole('button', { name: '来往明细' }).first().click();
  await page.getByRole('heading', { name: '来往明细' }).waitFor();
  await page.getByPlaceholder('搜索姓名、事由、礼簿或备注').fill('测试新朋友');
  assert.equal(await page.locator('.entries-table tbody tr').count(), 1);
  await page.getByRole('button', { name: '近30天', exact: true }).click();
  assert.equal(await page.locator('.entries-table tbody tr').count(), 1, 'recent-period filter retains today\'s new record');
  await page.getByRole('button', { name: '重置', exact: true }).click();
  assert.equal(await page.locator('.entries-table tbody tr').count(), 10, 'reset returns all records after a statistics drill-down or filter');

  await page.getByRole('button', { name: '联系人' }).first().click();
  await page.getByPlaceholder('输入拼音首字母或关键字搜索').fill('测试新朋友');
  assert.equal(await page.locator('.contact-ledger-row').count(), 1);
  await page.locator('.contact-ledger-row').filter({ hasText: '测试新朋友' }).click();
  await page.locator('.contact-account-hero').waitFor();
  assert.equal(await page.locator('.entries-table tbody tr').count(), 1);
  await page.screenshot({ path: 'artifacts/contact-detail-desktop.png', fullPage: true });
  const originalEntries = await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length);
  await page.getByRole('button', { name: '登记已归还', exact: true }).click();
  await page.getByLabel('归还金额').fill('700');
  await page.getByRole('button', { name: '确认已归还' }).click();
  await page.getByRole('alert').filter({ hasText: '归还金额不能大于当前剩余差额' }).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).settlements.length), 0, 'overpayment is rejected before it is saved');
  await page.getByLabel('归还金额').fill('500');
  await page.getByLabel('归还备注').fill('2025 年已经回礼');
  await page.getByRole('button', { name: '确认已归还' }).click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), originalEntries, 'repayment does not create an incoming or outgoing gift entry');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).settlements.length), 1, 'repayment is stored separately');
  await page.getByText(/差他 ¥ 166.5/).first().waitFor();
  await page.screenshot({ path: 'artifacts/contact-repayment-detail.png', fullPage: true });
  const settlementDate = await page.locator('.settlement-date').first().innerText();
  await page.getByRole('button', { name: `修改归还登记${settlementDate.replaceAll('.', '-')}` }).click();
  await page.getByRole('heading', { name: '修改归还登记' }).waitFor();
  await page.getByLabel('归还金额').fill('400');
  await page.getByRole('button', { name: '保存修改' }).click();
  await page.getByText(/差他 ¥ 266.5/).first().waitFor();
  const revisedDate = await page.locator('.settlement-date').first().innerText();
  await page.getByRole('button', { name: `删除归还登记${revisedDate.replaceAll('.', '-')}` }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await page.getByText(/差他 ¥ 666.5/).first().waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), originalEntries, 'editing and deleting repayment still leaves original ledger entries intact');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).settlements.length), 0);
  await page.getByRole('button', { name: '登记已归还', exact: true }).click();
  await page.getByLabel('归还金额').fill('100');
  await page.getByLabel('归还备注').fill('保留并备份的独立冲抵');
  await page.getByRole('button', { name: '确认已归还' }).click();
  await page.getByText(/差他 ¥ 566.5/).first().waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), originalEntries);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).settlements.length), 1);

  await page.goto('http://127.0.0.1:' + port + '/#/contacts');
  await page.getByRole('button', { name: '跳转到C', exact: true }).click();
  await page.locator('#contact-letter-C').waitFor();
  await page.getByPlaceholder('输入拼音首字母或关键字搜索').fill('chen');
  assert.ok(await page.locator('.contact-ledger-row').count() >= 1, 'pinyin search matches Chinese contact initials');
  await page.screenshot({ path: 'artifacts/contacts-mobile.png' });
  await page.getByPlaceholder('输入拼音首字母或关键字搜索').fill('陈晓');
  const chenRow = page.locator('.contact-ledger-row').filter({ hasText: '陈晓' });
  const chenId = await chenRow.getAttribute('aria-label');
  const countBeforeContactDeletion = await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length);
  const box = await chenRow.boundingBox();
  assert.ok(box, 'left-swipe test has a measurable contact row');
  await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 130, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const chenDelete = page.getByRole('button', { name: '删除联系人陈晓', exact: true });
  await chenDelete.waitFor();
  await chenDelete.click();
  await page.getByRole('heading', { name: '删除这位联系人？' }).waitFor();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  assert.ok(await page.locator('.contact-ledger-row').filter({ hasText: '陈晓' }).count() > 0, 'canceled deletion preserves the contact and entries');
  await page.getByRole('button', { name: '删除联系人陈晓', exact: true }).click();
  await page.getByRole('button', { name: '删除联系人和礼金记录', exact: true }).click();
  assert.equal(await page.locator('.contact-ledger-row').filter({ hasText: '陈晓' }).count(), 0, 'confirmed swipe deletion removes the contact');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), countBeforeContactDeletion - 3, 'confirmed swipe deletion removes associated gift entries');
  assert.ok(chenId, 'the deleted contact exposed a human-readable identity for accessibility');

  await page.getByRole('button', { name: '我的礼簿' }).first().click();
  await page.getByRole('heading', { name: '我的礼簿' }).waitFor();
  await page.getByRole('button', { name: /创建礼簿|新建礼簿/ }).first().click();
  await page.getByPlaceholder('例如：我们的婚礼').fill('回归测试礼簿');
  await page.getByRole('button', { name: '创建礼簿' }).click();
  await page.getByText('新礼簿已创建，开始记录美好吧').waitFor();
  assert.ok((await page.getByRole('button', { name: /回归测试礼簿/ }).count()) > 0);

  await page.getByRole('button', { name: '重要日子' }).first().click();
  await page.getByRole('heading', { name: '重要日子' }).waitFor();
  await page.getByRole('button', { name: '添加提醒' }).click();
  await page.getByLabel('提醒名称 *').fill('自动化提醒测试');
  await page.getByRole('button', { name: '保存提醒' }).click();
  await page.getByRole('heading', { name: '自动化提醒测试' }).waitFor();

  await page.getByRole('button', { name: '家庭共享' }).first().click();
  await page.locator('.family-panel').waitFor();
  await page.getByRole('button', { name: '添加家人' }).click();
  await page.getByLabel('成员称呼 *').fill('测试家人');
  await page.getByRole('button', { name: '保存成员' }).click();
  await page.getByText('测试家人', { exact: true }).waitFor();

  await page.getByRole('button', { name: '统计' }).first().click();
  await page.locator('.gift-stats-page').waitFor();
  await page.screenshot({ path: 'artifacts/stats-desktop.png', fullPage: true });
  assert.equal(await page.locator('.gift-trend-chart').count(), 1);
  assert.ok(await page.locator('.recharts-bar-rectangle').count() > 0, 'annual records produce visible statistics bars');
  await page.getByRole('button', { name: '切换折线图' }).click();
  await page.getByLabel('切换柱状图').waitFor();
  await page.getByRole('button', { name: '切换柱状图' }).click();
  await page.getByRole('switch', { name: '仅看礼金' }).click();
  assert.equal(await page.getByRole('switch', { name: '仅看礼金' }).getAttribute('aria-checked'), 'true');
  await page.getByRole('switch', { name: '仅看礼金' }).click();
  await page.getByRole('tab', { name: '按月' }).click();
  assert.equal(await page.locator('.gift-stats-table tbody tr').count(), 12, 'monthly statistics show all 12 calendar months');
  await page.getByRole('tab', { name: '按关系' }).click();
  assert.ok(await page.getByRole('row', { name: /同事/ }).count() > 0, 'relationship statistics show relation groups');
  await page.getByRole('row', { name: /同事/ }).click();
  assert.match(await page.evaluate(() => location.hash), /^#\/records\/rel/, 'relationship summary opens the existing ledger with a relation filter');
  assert.ok(await page.locator('.entries-table tbody tr').count() > 0, 'relationship summary shows matching detail rows');
  await page.getByRole('button', { name: '统计' }).first().click();
  await page.locator('.gift-stats-page').waitFor();
  await page.waitForTimeout(350);

  await page.getByRole('button', { name: '数据与备份' }).first().click();
  await page.getByRole('heading', { name: '数据与备份' }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '本机保存并分享至网盘' }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /人情账簿-完整备份-\d{4}-\d{2}-\d{2}-\d{6}\.json/);
  const exportedBytes = await (await import('node:fs/promises')).readFile(await download.path());
  const exported = JSON.parse(exportedBytes.toString('utf8'));
  assert.equal(exported.entries.length, 35, 'a downloaded backup contains the single and batch entries and the confirmed contact deletion');
  assert.equal(exported.settlements.length, 1, 'a downloaded backup retains standalone repayment offsets');
  assert.equal(exported.settlements.length, 1, 'a downloaded backup retains standalone repayment offsets');
  const sharedCopies = await page.evaluate(() => window.__backupShares);
  assert.equal(sharedCopies.length, 1, 'the same backup is offered through the browser share sheet');
  assert.equal(sharedCopies[0].name, download.suggestedFilename(), 'the local and share targets receive the same backup filename');
  assert.ok(sharedCopies[0].type.startsWith('application/json'), 'cloud-drive share receives a JSON backup, not just a URL');
  assert.equal(JSON.parse(sharedCopies[0].content).entries.length, 35, 'the share target receives the complete verified backup');
  await page.getByText(/已下载.*系统分享菜单已打开/).waitFor();
  const todayParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const today = todayParts.find(p=>p.type==='year').value + '-' + todayParts.find(p=>p.type==='month').value + '-' + todayParts.find(p=>p.type==='day').value;
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('记录');
  worksheet.addRow(['姓名','关系','金额','类型','日期','事由','礼簿','方式','备注']);
  worksheet.addRow(['表格导入测试','同事',73.25,'收礼',today,'生日','数据导入礼簿','微信','Excel 批量导入回归检查']);
  await page.locator('input[type=file][accept^=".xlsx"]').setInputFiles({ name: '验收记录.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await workbook.xlsx.writeBuffer()) });
  await page.getByRole('heading', { name: '预览导入的人情记录' }).waitFor();
  await page.getByRole('button', { name: '确认导入' }).click();
  await page.waitForTimeout(300);
  await page.getByText(/已安全导入 1 条记录/).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: '从文件或网盘恢复备份' }).click();
  await page.locator('input[type=file][accept="application/json,.json"]').setInputFiles({ name: '完整恢复检查.json', mimeType: 'application/json', buffer: exportedBytes });
  await page.getByRole('heading', { name: '导入完整备份？' }).waitFor();
  await page.getByRole('button', { name: '确认导入备份' }).click();
  await page.getByText(/备份导入完成：35 条记录/).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).settlements.length), 1, 'a full backup restore keeps repayment records in their separate ledger');
  await page.getByRole('button', { name: '撤销最近一次导入' }).click();
  await page.getByRole('button', { name: '恢复导入前数据' }).click();
  await page.getByText('已恢复导入前的账本').waitFor();

  await page.getByRole('button', { name: '拍照识别' }).first().click();
  const receiptImage = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1400; canvas.height = 500;
    const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#222'; context.font = 'bold 120px "Noto Sans SC", sans-serif'; context.fillText('\u5f20\u4e09 800', 95, 315);
    return canvas.toDataURL('image/png');
  });
  await page.locator('input[type=file][accept="image/png,image/jpeg,image/webp,image/bmp"]').setInputFiles({ name: '离线扫描测试.png', mimeType: 'image/png', buffer: Buffer.from(receiptImage.split(',')[1], 'base64') });
  await page.locator('.scan-image img').waitFor();
  await page.getByRole('button', { name: '开始识别' }).click();
  await page.waitForFunction(() => document.querySelector('.scan-row') !== null || document.querySelector('.raw-ocr') !== null || document.querySelector('.form-error') !== null, null, { timeout: 30000 });
  if (!(await page.locator('.scan-row').count())) console.log('Chinese OCR source text:', await page.locator('.raw-ocr pre').textContent().catch(()=>'unavailable'));
  if (!(await page.locator('.scan-row').count())) console.log('OCR form:', await page.locator('.scan-results').innerText(), 'OCR diagnostics:', await page.locator('.form-error').innerText().catch(()=>'none'));
  assert.ok(await page.locator('.scan-row').count() > 0, 'offline Chinese OCR extracts a reviewable ledger row');
  assert.equal(await page.locator('.scan-row input').first().inputValue(), '\u5f20\u4e09');
  assert.equal(await page.locator('.scan-row input').nth(1).inputValue(), '800');
  await page.reload();
  await page.getByRole('heading', { name: '\u62cd\u7167\u626b\u63cf\u5165\u8d26' }).waitFor();
  assert.equal(await page.locator('.demo-badge').innerText(), '体验账本', 'local-storage changes persist across reloads');

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  mobile.on('pageerror', error => errors.push('mobile: ' + error.message));
  await mobile.goto('http://127.0.0.1:' + port + '/#/home', { waitUntil: 'domcontentloaded' });
  await mobile.getByRole('button', { name: '开始使用', exact: true }).click();
  await mobile.locator('.stats-mobile-nav').waitFor();
  await mobile.screenshot({ path: 'artifacts/dashboard-mobile.png' });
  await mobile.getByRole('button', { name: '快速记一笔', exact: true }).click();
  await mobile.getByRole('heading', { name: '记一笔人情', exact: true }).waitFor();
  assert.equal(await mobile.locator('#entry-more-fields').isVisible(), false, 'secondary fields are folded for fast recording');
  await mobile.locator('.quick-amounts button').filter({ hasText: /^600$/ }).click();
  await mobile.getByRole('button', { name: /选择亲友张明/ }).click();
  assert.equal(await mobile.locator('.entry-history').isVisible(), true, 'recent contact selection reveals prior gift history');
  await mobile.waitForFunction(() => document.querySelector('.entry-form-actions .btn-primary').getBoundingClientRect().bottom <= window.innerHeight);
  await mobile.screenshot({ path: 'artifacts/quick-entry-mobile.png' });
  await mobile.getByRole('button', { name: '保存并继续', exact: true }).click();
  await mobile.locator('.entry-saved').waitFor();
  assert.equal(await mobile.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), 36, 'continuous save commits exactly one new record');
  assert.equal(await mobile.getByLabel('礼金（元）').inputValue(), '', 'continuous mode clears the previous amount');
  await mobile.locator('.quick-amounts button').filter({ hasText: /^600$/ }).click();
  await mobile.getByRole('button', { name: /选择亲友张明/ }).click();
  await mobile.getByRole('button', { name: '记下这份心意', exact: true }).click();
  await mobile.locator('.form-error').waitFor();
  assert.equal(await mobile.getByRole('dialog').isVisible(), true, 'accidental duplicate stays open for confirmation');
  assert.equal(await mobile.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), 36, 'duplicate warning does not add a second transaction');
  await mobile.locator('.entry-duplicate input:visible').check();
  await mobile.getByRole('button', { name: '记下这份心意', exact: true }).click();
  await mobile.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await mobile.evaluate(() => JSON.parse(localStorage.getItem('renqing-ledger-v1')).entries.length), 37, 'the intended duplicate is committed after an explicit confirmation');
  const dailyBooks = await mobile.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('renqing-ledger-v1'));
    return state.books.filter(b => b.name === '日常收礼').length;
  });
  assert.equal(dailyBooks, 1, 'consecutive daily transactions reuse one ledger');
  await mobile.getByRole('button', { name: '查看本月明细', exact: true }).click();
  assert.match(await mobile.evaluate(() => location.hash), /^#\/records\//);
  await mobile.goto('http://127.0.0.1:' + port + '/#/home', { waitUntil: 'domcontentloaded' });
  const dimensions = await mobile.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth, nav: getComputedStyle(document.querySelector('.stats-mobile-nav')).display }));
  assert.equal(dimensions.nav, 'grid');
  assert.equal(dimensions.page, dimensions.viewport, 'mobile layout does not overflow horizontally (' + JSON.stringify(dimensions) + ')');
  await mobile.getByRole('button', { name: '礼簿', exact: true }).click();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const label of ['来往明细','联系人','统计','重要日子','拍照识别','家庭共享','数据与备份','我的设置']) {
    const route = { '来往明细':'records', '联系人':'contacts', '统计':'stats', '重要日子':'reminders', '拍照识别':'scan', '家庭共享':'family', '数据与备份':'data', '我的设置':'settings' }[label];
    await mobile.goto('http://127.0.0.1:' + port + '/#/' + route, { waitUntil: 'domcontentloaded' });
    const width = await mobile.evaluate(() => document.documentElement.scrollWidth);
    assert.equal(width, 390, label + ' does not overflow a 390px mobile screen');
  }
  for (const width of [360, 320]) {
    await mobile.setViewportSize({ width, height: 800 });
    for (const label of ['首页概览','我的礼簿','来往明细','亲友联系人','重要日子']) {
      const route = { '首页概览':'home', '我的礼簿':'books', '来往明细':'records', '亲友联系人':'contacts', '重要日子':'reminders' }[label];
      await mobile.goto('http://127.0.0.1:' + port + '/#/' + route, { waitUntil: 'domcontentloaded' });
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), width, label + ' fits smaller phone screens');
    }
  }

  assert.deepEqual(errors, [], 'browser runtime errors: ' + errors.join('; '));
  console.log('Passed: fast and batch entry, recent contacts, gift history, continuous save, duplicate confirmation, shared daily book, monthly shortcuts and reset, keyboard search, Chinese OCR, Excel, backup recovery, and responsive layouts at 390/360/320px.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
