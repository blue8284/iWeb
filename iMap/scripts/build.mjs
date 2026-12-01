import { mkdir, readFile, writeFile } from 'node:fs/promises';

const files = {
  '/index.html': 'text/html; charset=utf-8',
  '/favicon-shuffle.svg': 'image/svg+xml',
  '/style.css': 'text/css; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/community.js': 'text/javascript; charset=utf-8',
  '/vendor/leaflet.js': 'text/javascript; charset=utf-8',
  '/vendor/leaflet.css': 'text/css; charset=utf-8',
  '/vendor/LEAFLET-LICENSE': 'text/plain; charset=utf-8',
  '/san-cau-long-tphcm.csv': 'text/csv; charset=utf-8',
  '/san-cau-long-tphcm.geojson': 'application/geo+json; charset=utf-8'
};
const assets = {};
for (const [path, mime] of Object.entries(files)) {
  assets[path] = [mime, await readFile('public' + path, 'utf8')];
}
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
const worker = await readFile('worker/index.js', 'utf8');
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n' + worker);
await writeFile('dist/.openai/hosting.json', await readFile('.openai/hosting.json'));
