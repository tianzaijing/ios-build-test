import { readFile, readdir, writeFile } from 'node:fs/promises';
const packagePath = 'package.json';
const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
if (pkg.version === '1.3.0') {
  pkg.version = '1.4.0';
  await writeFile(packagePath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
}
const docs = await readdir('docs');
const opt = docs.find(name => name.endsWith('.md') && !name.startsWith('网盘'));
let file = await readFile('docs/' + opt, 'utf8');
file = file.replace('# 1.3.0 快速记账与网盘备份', '# 1.4.0 联系人与统计界面优化')
  .replace('此版沿用原本的本地数据格式、存储键和 Android 包名；Android versionCode 提升到 4，版本名为 1.3.0。', '此版沿用原本的本地数据格式、存储键和 Android 包名；Android versionCode 提升到 5，版本名为 1.4.0。');
file += '\n本轮优化按截图做纯 UI 与页面交互调整：拼音分组联系人、右侧首字母跳转、左滑删除和二次确认（含关联礼金）、收礼／送礼差额状态、红青双栏统计、年／月／关系切换、柱状／折线切换和统计行打开既有明细筛选。保留本地数据、离线识别、网盘分享与导入等原有逻辑。\n';
await writeFile('docs/' + opt, file, 'utf8');
let readme = await readFile('README.md', 'utf8');
readme = readme.replace('当前版本 **1.3.0**。完整备份', '当前版本 **1.4.0**。联系人列表按拼音首字母分组，支持左滑确认删除及往来结算；统计页支持年/月/关系、仅看收礼、柱状／折线和点击表格进明细。完整备份');
readme = readme.replace('release/renqing-ledger-android-v1.3.0.apk', 'release/renqing-ledger-android-v1.4.0.apk');
await writeFile('README.md', readme, 'utf8');
try { await (await import('node:fs/promises')).unlink('scripts/update-workspace-info.mjs'); } catch {}
console.log('Updated app release metadata and feature notes.');
