import { readdir, mkdir, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const version = JSON.parse(await import('node:fs/promises').then(fs => fs.readFile(path.join(root, 'package.json'), 'utf8'))).version;
const release = path.join(root, 'release');
const staging = path.join(release, `renqing-ledger-github-v${version}`);
const zip = staging + '.zip';
await rm(staging, { recursive: true, force: true });
await mkdir(staging, { recursive: true });
const excludedDirectories = new Set(['node_modules', '.git', '.gradle', 'build', 'Pods', 'output', 'DerivedData', 'xcuserdata', 'public']);
const excludedFiles = new Set(['local.properties', '.DS_Store', 'capacitor.config.json', 'config.xml']);
async function copyTree(from, to, isTopPublic = false) {
  await mkdir(to, { recursive: true });
  for (const item of await readdir(from, { withFileTypes: true })) {
    if (item.isDirectory()) {
      if (excludedDirectories.has(item.name) && !(isTopPublic && item.name === 'public')) continue;
      await copyTree(path.join(from, item.name), path.join(to, item.name));
    } else if (item.isFile() && !excludedFiles.has(item.name) && !/\.(keystore|jks|p12|mobileprovision|tsbuildinfo)$/.test(item.name)) {
      await copyFile(path.join(from, item.name), path.join(to, item.name));
    }
  }
}
for (const folder of ['.github', 'src', 'scripts', 'tests', 'docs', 'public', 'ios', 'android', 'server', 'deploy']) {
  await copyTree(path.join(root, folder), path.join(staging, folder), folder === 'public');
}
for (const name of ['package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'capacitor.config.ts', 'index.html', 'README.md', '.gitignore', 'THIRD_PARTY_NOTICES.md']) {
  await copyFile(path.join(root, name), path.join(staging, name));
}
if (process.platform === 'win32') {
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -LiteralPath ${quote(staging)} -DestinationPath ${quote(zip)} -Force`], { stdio: 'inherit', windowsHide: true });
} else {
  await rm(zip, { force: true });
  execFileSync('zip', ['-qr', zip, path.basename(staging)], { cwd: release, stdio: 'inherit' });
}
console.log(`GitHub upload folder: ${staging}\nSource archive: ${zip}`);
