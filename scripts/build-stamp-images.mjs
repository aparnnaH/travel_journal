// Makes the small stamp images the site serves from the full-size originals.
// Originals live in artwork/stamps (not published). Run after adding or changing
// one: npm run stamps
import { mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SOURCE = 'artwork/stamps';
const OUTPUT = 'public/stamps/countries';
// Stamps show at up to about 200px wide, so this stays sharp on phone screens.
const MAX_SIZE = 640;

await mkdir(OUTPUT, { recursive: true });
const files = (await readdir(SOURCE)).filter((file) => file.endsWith('.png'));
let before = 0;
let after = 0;

for (const file of files) {
  const source = path.join(SOURCE, file);
  const output = path.join(OUTPUT, file.replace(/\.png$/, '.webp'));
  const { size } = await sharp(source)
    .resize(MAX_SIZE, MAX_SIZE, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(output);
  before += (await stat(source)).size;
  after += size;
}

const toMb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
console.log(`${files.length} stamps: ${toMb(before)} -> ${toMb(after)}`);
