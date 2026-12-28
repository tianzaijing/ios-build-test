import { mkdir, copyFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
const ungzip = promisify(gunzip);
const root = process.cwd();
const destination = resolve(root, 'dist/ocr');
await mkdir(destination, { recursive: true });
for (const name of ['worker.min.js', 'tesseract-core-simd-lstm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm']) {
  await copyFile(resolve(root, 'node_modules/tesseract.js', name === 'worker.min.js' ? `dist/${name}` : `../tesseract.js-core/${name}`), resolve(destination, name));
}
const languageSource = resolve(root, 'node_modules/@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz');
await copyFile(languageSource, resolve(destination, 'chi_sim.traineddata.gz'));
const versionedLanguage = resolve(destination, 'v1');
await mkdir(versionedLanguage, { recursive: true });
const compressed = await import('node:fs/promises').then(({ readFile }) => readFile(languageSource));
const trainedData = await ungzip(compressed);
await import('node:fs/promises').then(({ writeFile }) => writeFile(resolve(versionedLanguage, 'chi_sim.traineddata'), trainedData));
console.log(`Prepared offline Chinese OCR assets: ${(trainedData.byteLength / 1024 / 1024).toFixed(1)} MB language data, SIMD WASM and worker.`);
