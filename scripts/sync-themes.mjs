// Copiază lista de id-uri ale temelor din frontend în backend (validarea de pe server).
// Rulează după ce modifici frontend/src/themes.ts:  node scripts/sync-themes.mjs
// Cu --check doar verifică dacă backend-ul e la zi (ieșire 1 dacă nu).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { themes } = await import(pathToFileURL(path.join(root, 'frontend', 'src', 'themes.ts')).href);
const ids = themes.map(theme => theme.id).sort();
const rows = [];
for (let i = 0; i < ids.length; i += 6) rows.push('    ' + ids.slice(i, i + 6).map(id => `"${id}"`).join(', ') + ',');
const output = '# Generat de scripts/sync-themes.mjs din frontend/src/themes.ts. Nu edita manual.\n'
  + 'THEME_IDS = frozenset({\n' + rows.join('\n') + '\n})\n';
const target = path.join(root, 'backend', 'app', 'themes.py');

if (process.argv.includes('--check')) {
  const current = await readFile(target, 'utf8').catch(() => '');
  if (current.replace(/\r\n/g, '\n') !== output) {
    console.error('backend/app/themes.py nu e la zi. Rulează: node scripts/sync-themes.mjs');
    process.exit(1);
  }
  console.log(`Temele sunt sincronizate (${ids.length}).`);
} else {
  await writeFile(target, output);
  console.log(`Am scris ${ids.length} teme în backend/app/themes.py.`);
}
