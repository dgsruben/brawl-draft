// Empaqueta la app en un único BrawlDraft.exe (Node Single Executable Application).
// Uso: node build-exe.mjs [carpeta-destino]
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const run = c => execSync(c, { stdio: 'inherit' });
const out = path.resolve('build');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);

run('npx vite build');
run('npx esbuild server/server.mjs --bundle --platform=node --target=node22 --format=cjs --outfile=build/server.cjs');

const assets = {};
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else assets[path.relative('dist', p).split(path.sep).join('/')] = p; } };
walk('dist');
fs.writeFileSync('build/sea-config.json', JSON.stringify({ main: 'build/server.cjs', output: 'build/sea-prep.blob', disableExperimentalSEAWarning: true, useCodeCache: false, assets }, null, 2));
run('node --experimental-sea-config build/sea-config.json');

const exe = path.join(out, 'BrawlDraft.exe');
fs.copyFileSync(process.execPath, exe);
run(`npx postject "${exe}" NODE_SEA_BLOB build/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`);

const dest = process.argv[2];
if (dest) { fs.copyFileSync(exe, path.join(dest, 'BrawlDraft.exe')); console.log('Copiado a ' + path.join(dest, 'BrawlDraft.exe')); }
console.log('Listo: ' + exe);
