/**
 * Copie web/dist vers desktop/web-dist pour l'empaquetage Electron Builder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '..', '..', 'web', 'dist');
const dstDir = path.resolve(__dirname, '..', 'web-dist');

if (!fs.existsSync(path.join(srcDir, 'index.html'))) {
  console.error(`Build Web introuvable dans ${srcDir}. Lancez "npm run build" dans web/ d'abord.`);
  process.exit(1);
}

fs.rmSync(dstDir, { recursive: true, force: true });
fs.cpSync(srcDir, dstDir, { recursive: true });
console.log(`web/dist copié dans ${dstDir}`);
