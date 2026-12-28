import { readFile, writeFile } from 'node:fs/promises';

let source = await readFile('src/admin.tsx', 'utf8');
const word = (hex) => String.fromCodePoint(...hex.split(' ').map(n => parseInt(n, 16)));
const sectionStart = source.indexOf('async function exportBackup()');
const browserImport = source.indexOf('function importBackup(ev:', sectionStart);
const selectImport = source.indexOf('async function selectBackup()', browserImport);
const validatedImport = source.indexOf('function importBackupFile(f:File)', selectImport);
if (sectionStart < 0 || browserImport < sectionStart || selectImport < browserImport || validatedImport < selectImport) throw new Error('Could not locate backup UI handlers');

const exportBackup = `async function exportBackup(){setBusy('${word('6b63 5728 751f 6210 5b8c 6574 5907 4efd')}');try{const value=validateStore(getStore());const name=backupFilename();const result=await saveBackupAndShare(name,JSON.stringify(value,null,2));try{updateStore(old=>({...old,lastBackup:new Date().toISOString()}));}catch{}if(result.shareError)notify(\`${word('672c 673a 526f 672c 5df2 4fdd 5b58 5230 624b 673a')}${'${result.shareError}'}\`,true);else if(result.canceled)notify(isNative?'${word('672c 673a 526f 672c 5df2 4fdd 5b58 5230 6587 6863 76ee 5f55')};${word('7f51 76d8 5206 4eab 5df2 53d6 6d88')}':'${word('672c 673a 4e0b 8f7d 5df2 5f00 59cb')};${word('5206 4eab 5df2 53d6 6d88')}');else if(result.shareUnavailable)notify('${word('5b8c 6574 5907 4efd 5df2 4e0b 8f7d 5230 672c 673a')};${word('5f53 524d 6d4f 89c8 5668 4e0d 652f 6301 5206 4eab 6587 4ef6')};${word('8bf7 5728 4e0b 8f7d 76ee 5f55 624b 52a8 4e0a 4f20 5230 7f51 76d8')}');else if(result.sharedTo)notify(\`${word('672c 673a 526f 672c 5df2 4fdd 5b58 5230 624b 673a 6587 6863 76ee 5f55 002c 6587 4ef6 5df2 4ea4 7ed9')}${'${result.sharedTo}'}${word('002c 8bf7 5728 7f51 76d8 4e2d 786e 8ba4 4e0a 4f20')}\`);else notify(isNative?'${word('672c 673a 526f 672c 5df2 4fdd 5b58 5230 005b')}${'Documents/'}${word('4eba 60c5 8d26 7c3f 5907 4efd 005d 002c 7cfb 7edf 5206 4eab 83dc 5355 5df2 6253 5f00')}':'${word('672c 673a 4e0b 8f7d 5df2 5f00 59cb 002c 7cfb 7edf 5206 4eab 83dc 5355 5df2 6253 5f00')}');}catch(e){notify((e as Error).message,true);}finally{setBusy('');}}`;
const selectBackup = `async function selectBackup(){if(!isNative){fileRef.current?.click();return;}try{setBusy('${word('6b63 5728 6253 5f00 8bbe 5907 548c 7f51 76d8 6587 4ef6 9009 62e9 5668')}');const picked=await pickBackupFile();const binary=atob(picked.data);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);await importBackupFile(new File([bytes],picked.name,{type:picked.mimeType||'application/json'}));}catch(e){const message=(e as Error).message;if(!/cancel/i.test(message))notify(\`${word('65e0 6cd5 8bfb 53d6 5907 4efd')}${'${message}'}\`,true);setBusy('');}}`;

source = source.slice(0, sectionStart) + exportBackup + '\n' + source.slice(browserImport, selectImport) + selectBackup + '\n' + source.slice(validatedImport);

const replacements = [
  ['导出完整备份</button>', '本机保存并分享至网盘</button>'],
  ['恢复或导入备份</button>', '从文件或网盘恢复备份</button>'],
  ['备份礼簿、来往记录、联系人、家庭成员、提醒与设置，保存为 JSON 文件。', '先在本机保存完整 JSON，再分享至夸克、百度网盘等已安装应用。'],
  ['在这台设备上保存；可通过文件迁移到其他设备。', '本机留存一份，再分享至夸克、百度网盘；新设备可从网盘选择 JSON 恢复。'],
  ['通过 JSON 文件在这台设备或其他设备保存与迁移完整账本。', '备份先保存到本机，再交给已安装的网盘；新设备可从文件或网盘选取 JSON 导入。'],
  ['选择备份文件</button>', '从文件或网盘导入备份</button>'],
  ['使用系统文件分享面板保存和转移账簿或表格。', '备份先保存到 Documents，再分享至夸克或百度网盘；新设备可从系统文件或网盘选取 JSON 导入。'],
];
for (const [before, after] of replacements) source = source.replace(before, after);
await writeFile('src/admin.tsx', source, 'utf8');
console.log('Restored backup UI copy, local-save and cloud-share feedback, and new-device import guidance.');
