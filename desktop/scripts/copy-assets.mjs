// Copies the host page's static files next to the compiled JavaScript, shared/fonts next to them
// (host.css loads them; Post Font reads them from there too) and shared/textures' PNG tiles (the
// paper grain skins.css draws).
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'src', 'renderer');
const to = join(root, 'dist', 'renderer');
mkdirSync(to, { recursive: true });
for (const file of ['host.html', 'host.css', 'skins.css']) {
  cpSync(join(from, file), join(to, file));
}
const fontsFrom = join(root, '..', 'shared', 'fonts');
const fontsTo = join(to, 'fonts');
mkdirSync(fontsTo, { recursive: true });
for (const file of readdirSync(fontsFrom).filter((name) => name.endsWith('.woff2'))) {
  cpSync(join(fontsFrom, file), join(fontsTo, file));
}
const texturesFrom = join(root, '..', 'shared', 'textures');
const texturesTo = join(to, 'textures');
mkdirSync(texturesTo, { recursive: true });
for (const file of readdirSync(texturesFrom).filter((name) => name.endsWith('.png'))) {
  cpSync(join(texturesFrom, file), join(texturesTo, file));
}
