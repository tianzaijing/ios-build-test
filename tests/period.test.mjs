import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange } from '../src/period.ts';
import { backupFilename, getShareDestination } from '../src/platform.ts';

test('month presets include the whole month and respect leap years', () => {
  assert.deepEqual(periodRange('month', '2028-02-18'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(periodRange('month', '2026-12-21'), { from: '2026-12-01', to: '2026-12-31' });
});

test('last30 covers exactly 30 dates and crosses year boundaries', () => {
  assert.deepEqual(periodRange('last30', '2027-01-05'), { from: '2026-12-07', to: '2027-01-05' });
  assert.deepEqual(periodRange('year', '2027-01-05'), { from: '2027-01-01', to: '2027-12-31' });
  assert.deepEqual(periodRange('all', '2027-01-05'), { from: '', to: '' });
});

test('complete backup names use the Shanghai calendar and resolve netdisk destinations', () => {
  assert.equal(backupFilename(new Date('2026-12-25T16:34:56.000Z')), '人情账簿-完整备份-2026-12-26-003456.json');
  assert.equal(getShareDestination('com.quark.browser'), '夸克');
  assert.equal(getShareDestination('com.baidu.netdisk'), '百度网盘');
});
