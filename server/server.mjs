// Brawl Draft: servidor local.
// - Ranked: recoge partidas de la API oficial de Brawl Stars y filtra por nivel (Pro / Masters+).
// - Torneos: lee de Liquipedia los drafts de Monthly Finals, World Finals, LCQ y Brawl Cup (picks, bans y resultado).
// - Sirve la app desde dist/ (en el .exe, la ventana de Electron la carga desde aquí).
// Modos:
//   normal   → descarga las estadísticas que publica la GitHub Action (24/7) y no necesita clave.
//   local    → sin URL remota: recoge partidas él mismo con tu clave.
//   COLLECT_ONCE=1 → lo usa la GitHub Action: recoge, publica snapshot.json y termina.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { exec } from 'node:child_process';
import zlib from 'node:zlib';
import { role, setClasses } from '../src/roles.js';
import { trainFM, validate } from './fm.mjs';

const HOME = process.env.BRAWLDRAFT_HOME || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'BrawlDraft');
const DATA = path.join(HOME, 'data');
fs.mkdirSync(DATA, { recursive: true });
const CONFIG = path.join(HOME, 'config.json');
const readJSON = (f, d) => {
  try { if (fs.existsSync(f + '.gz')) return JSON.parse(zlib.gunzipSync(fs.readFileSync(f + '.gz')).toString('utf8')); return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; }
};
const DEFAULT_REMOTE = 'https://raw.githubusercontent.com/dgsruben/brawl-draft/data/snapshot.json';
const COLLECT = !!process.env.COLLECT_ONCE;
const conf = readJSON(CONFIG, {});
const cfg = {
  token: process.env.BS_TOKEN || conf.token || '',
  port: +(process.env.PORT || conf.port || 5178),
  days: +(conf.days || 14),
  perCycle: +(process.env.PLAYERS_PER_CYCLE || conf.playersPerCycle || 1500),
  every: +(conf.cycleMinutes || 20),
  countries: conf.countries || ['global', 'es', 'mx', 'us', 'br', 'fr', 'de', 'ar', 'it', 'kr', 'jp'],
  types: new Set(conf.battleTypes || ['soloRanked']),
  tourneyDays: +(conf.tourneyDays || 365),
  scrimDays: +(conf.scrimDays || 60),
  halfLife: +(conf.tourneyHalfLifeDays || 75), // un torneo de hace 75 días cuenta la mitad que uno de hoy
  scrimHalfLife: +(conf.scrimHalfLifeDays || 21), // las scrims caducan antes: siguen los parches
  remote: COLLECT ? '' : (process.env.BRAWLDRAFT_REMOTE ?? conf.remote ?? DEFAULT_REMOTE),
};
const saveConf = () => fs.writeFileSync(CONFIG, JSON.stringify({ ...conf, token: cfg.token }, null, 2));
const API = 'https://api.brawlstars.com/v1';
const LQ = 'https://liquipedia.net/brawlstars/api.php';
const UA = 'BrawlDraftPersonal/1.0 (personal draft helper; low volume)';
const sleep = ms => new Promise(s => setTimeout(s, ms));
const df = f => path.join(DATA, f);
// En la Action los datos van comprimidos para que el repositorio no crezca
const saveF = (f, v) => { if (COLLECT) fs.writeFileSync(df(f) + '.gz', zlib.gzipSync(JSON.stringify(v))); else fs.writeFileSync(df(f), JSON.stringify(v)); };

// ---------- Estado ----------
let battles = readJSON(df('battles.json'), []);
const seen = new Set(battles.map(b => b.k));
const players = new Map(Object.entries(readJSON(df('players.json'), {}))); // tag -> [último rastreo, mejor rango visto]
let brawlers = readJSON(df('brawlers.json'), []);
let tourney = readJSON(df('tourney.json'), { fetched: 0, sets: [] });
// Clase oficial de cada brawler (Liquipedia): { NOMBRE: 'tk' | 'as' | ... }
let classes = readJSON(df('classes.json'), {});
setClasses(classes);
// ---------- Equipos pro y scrims ----------
// Directorio de equipos (server/teams.json): nombre, tier y tags públicos de sus jugadores.
// Una scrim es una partida "friendly" 3c3 de un modo competitivo en la que al menos un lado tiene 2 o 3 jugadores
// del mismo equipo (2/3 cuenta: a veces juegan con un sustituto). La clave (hora + los 6 tags) evita contarla dos veces
// cuando aparece en el registro de varios jugadores.
let TEAMS = [];
try { TEAMS = JSON.parse(fs.readFileSync(path.resolve(process.env.BRAWLDRAFT_TEAMS || 'server/teams.json'), 'utf8')); } catch { /* la app no lo necesita */ }
const teamTags = new Map();
for (const t of TEAMS) for (const [, tag] of t.players) { const a = teamTags.get(tag) || []; if (!a.includes(t.team)) a.push(t.team); teamTags.set(tag, a); }
const COMP_MODES = new Set(['gemGrab', 'brawlBall', 'heist', 'bounty', 'hotZone', 'knockout']);
function teamOf(tags) {
  const c = {};
  for (const tg of tags) for (const t of teamTags.get(tg) || []) c[t] = (c[t] || 0) + 1;
  let best = null;
  for (const [t, n] of Object.entries(c)) if (n >= 2 && (!best || n > best[1])) best = [t, n];
  return best ? best[0] : null;
}
let scrims = readJSON(df('scrims.json'), []);
const scrimSeen = new Set(scrims.map(s => s.k));
const status = { running: false, lastRun: null, lastError: null, crawled: 0, added: 0, scrimsAdded: 0, proCrawled: 0, typesSeen: {}, progress: 0, tourneyError: null, tourneyRunning: false };
const statsCache = new Map();

// ---------- API oficial ----------
// Supercell ata cada clave a unas IPs. Si tu IP de casa cambia, la conexión directa da 403;
// entonces se usa el proxy público de RoyaleAPI, cuya IP fija (45.79.218.79) se añade a la clave una sola vez.
const PROXY = 'https://bsproxy.royaleapi.dev/v1';
const PROXY_IP = '45.79.218.79';
let apiBase = process.env.BS_API === 'proxy' || conf.apiBase === PROXY ? PROXY : API;
async function api(p, tries = 3) {
  let swapped = false;
  for (let i = 0; i < tries; i++) {
    let r;
    const base = apiBase;
    try { r = await fetch(base + p, { headers: { Authorization: 'Bearer ' + cfg.token } }); }
    catch (e) { if (i === tries - 1) throw new Error('Sin conexión con la API de Brawl Stars: ' + e.message); await sleep(1000); continue; }
    if (r.ok) return r.json();
    if (r.status === 403) {
      if (!swapped) { // probar la otra ruta antes de rendirse
        swapped = true;
        const other = base === API ? PROXY : API;
        const t = await fetch(other + '/brawlers?limit=1', { headers: { Authorization: 'Bearer ' + cfg.token } }).catch(() => null);
        if (t && t.ok) { apiBase = other; conf.apiBase = other; saveConf(); console.log('[api] cambiando a ' + (other === PROXY ? 'proxy RoyaleAPI' : 'conexión directa')); i--; continue; }
        if (apiBase !== base) { i--; continue; } // otro worker ya cambió de ruta
      }
      throw new Error('403: la clave no vale desde tu IP actual. Crea la clave con tu IP y también con ' + PROXY_IP + ' (así funciona aunque cambie tu IP).');
    }
    if (r.status === 404) return null;
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    return null;
  }
  return null;
}
const enc = tag => encodeURIComponent(tag.startsWith('#') ? tag : '#' + tag);
const parseTime = t => Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(9, 11), +t.slice(11, 13));

async function crawl(tag) {
  const log = await api(`/players/${enc(tag)}/battlelog`);
  const prev = players.get(tag) || [0, 0];
  let best = prev[1];
  for (const it of log?.items || []) {
    const b = it.battle;
    if (!b) continue;
    status.typesSeen[b.type] = (status.typesSeen[b.type] || 0) + 1;
    if (b.type === 'friendly') { scrimFrom(it, b, tag); continue; }
    if (!cfg.types.has(b.type) || !Array.isArray(b.teams) || b.teams.length !== 2) continue;
    if (b.result !== 'victory' && b.result !== 'defeat') continue;
    const ids = b.teams.map(t => t.map(p => p.brawler?.id).filter(Boolean));
    if (ids.some(t => t.length !== 3)) continue;
    const me = b.teams.findIndex(t => t.some(p => p.tag === tag));
    if (me < 0) continue;
    // En Ranked, brawler.trophies parece llevar el rango del jugador: se guarda el mínimo de los 6.
    const ranks = b.teams.flat().map(p => p.brawler?.trophies).filter(x => typeof x === 'number');
    const r = ranks.length === 6 ? Math.min(...ranks) : null;
    if (r != null && r > best) best = r;
    for (const p of b.teams.flat()) {
      const pr = players.get(p.tag);
      if (!pr && players.size < 40000) players.set(p.tag, [0, r || 0]);
      else if (pr && r != null && r > pr[1]) pr[1] = r;
    }
    const k = it.battleTime + '|' + b.teams.flat().map(p => p.tag).sort().join(',');
    if (seen.has(k)) continue;
    seen.add(k); status.added++;
    const win = b.result === 'victory' ? me : 1 - me;
    battles.push({ k, t: parseTime(it.battleTime), mode: it.event?.mode || b.mode, map: it.event?.map || '?', mapId: it.event?.id || 0, r, w: ids[win], l: ids[1 - win] });
  }
  players.set(tag, [Date.now(), best]);
  status.crawled++;
}

function scrimFrom(it, b, tag) {
  if (!Array.isArray(b.teams) || b.teams.length !== 2 || b.teams.some(t => !Array.isArray(t) || t.length !== 3)) return;
  if (b.result !== 'victory' && b.result !== 'defeat') return;
  const mode = it.event?.mode || b.mode, map = it.event?.map;
  if (!COMP_MODES.has(mode) || !map) return;
  const tags = b.teams.map(t => t.map(p => p.tag)), tn = tags.map(teamOf);
  if (!tn[0] && !tn[1]) return;
  const ids = b.teams.map(t => t.map(p => p.brawler?.id));
  if (ids.flat().some(x => !x)) return;
  const me = tags.findIndex(t => t.includes(tag));
  if (me < 0) return;
  const k = it.battleTime + '|' + tags.flat().sort().join(',');
  if (scrimSeen.has(k)) return;
  scrimSeen.add(k); status.scrimsAdded++;
  const win = b.result === 'victory' ? me : 1 - me;
  scrims.push({ k, t: parseTime(it.battleTime), mode, map, mapId: it.event?.id || 0, w: ids[win], l: ids[1 - win], wTeam: tn[win], lTeam: tn[1 - win],
    wn: b.teams[win].map(p => p.name), ln: b.teams[1 - win].map(p => p.name) });
}

async function cycle() {
  if (!cfg.token || status.running) return;
  Object.assign(status, { running: true, lastError: null, crawled: 0, added: 0, scrimsAdded: 0, proCrawled: 0, progress: 0 });
  try {
    const br = await api('/brawlers?limit=200');
    if (br?.items?.length) { brawlers = br.items.map(x => ({ id: x.id, name: x.name })); saveF('brawlers.json', brawlers); }
    for (const c of cfg.countries) {
      const r = await api(`/rankings/${c}/players?limit=200`);
      for (const p of r?.items || []) if (!players.has(p.tag)) players.set(p.tag, [0, 0]);
    }
    // Primero los jugadores de los equipos pro (sus scrims y su Ranked), todos en cada ronda
    const pro = [...teamTags.keys()];
    let j = 0;
    const proWorker = async () => { while (j < pro.length) { await crawl(pro[j++]); status.proCrawled++; } };
    await Promise.all(Array.from({ length: 6 }, proWorker));
    // Después el resto: los de rango más alto, y entre ellos los que hace más que no se miran.
    const todo = [...players.entries()].sort((a, b) => (b[1][1] - a[1][1]) || (a[1][0] - b[1][0]))
      .filter(e => Date.now() - e[1][0] > 20 * 60e3).slice(0, cfg.perCycle).map(e => e[0]);
    let i = 0;
    const worker = async () => { while (i < todo.length) { const t = todo[i++]; await crawl(t); status.progress = Math.round(100 * i / todo.length); } };
    await Promise.all(Array.from({ length: +(process.env.WORKERS || 8) }, worker));
  } catch (e) { status.lastError = e.message; }
  const cutoff = Date.now() - cfg.days * 864e5;
  battles = battles.filter(b => b.t >= cutoff);
  const T = tiers();
  if (T.ok) battles = battles.filter(b => b.r != null && b.r >= T.masters); // solo Masters y Pro
  seen.clear(); for (const b of battles) seen.add(b.k);
  const sCut = Date.now() - cfg.scrimDays * 864e5;
  scrims = scrims.filter(s => s.t >= sCut).sort((a, b) => a.t - b.t);
  saveF('battles.json', battles);
  saveF('scrims.json', scrims);
  saveF('players.json', Object.fromEntries(players));
  statsCache.clear();
  status.running = false; status.lastRun = Date.now();
  console.log(`[scrims] ${status.proCrawled} jugadores pro mirados · +${status.scrimsAdded} scrims · ${scrims.length} guardadas`);
  console.log(`[ranked] +${status.added} partidas · ${battles.length} en total · ${status.crawled} jugadores${status.lastError ? ' · ERROR: ' + status.lastError : ''}`);
}

// ---------- Niveles de Ranked ----------
// El rango más alto observado se toma como "Pro"; Masters+ son los 3 rangos anteriores y él.
function tiers() {
  const h = {};
  for (const b of battles) if (b.r != null) h[b.r] = (h[b.r] || 0) + 1;
  const vals = Object.keys(h).map(Number);
  const max = vals.length ? Math.max(...vals) : null;
  const ok = max != null && max >= 15 && max <= 30;
  const count = min => battles.filter(b => b.r != null && b.r >= min).length;
  return { ok, max, hist: h, pro: ok ? max : null, masters: ok ? max - 3 : null, counts: ok ? { pro: count(max), masters: count(max - 3), all: battles.length } : { all: battles.length } };
}

// ---------- Torneos (Liquipedia) ----------
async function lq(params) {
  const r = await fetch(LQ + '?' + new URLSearchParams({ format: 'json', ...params }), { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' } });
  if (!r.ok) throw new Error('Liquipedia respondió ' + r.status);
  return r.json();
}
const MODE_LQ = { 'gem grab': 'gemGrab', 'brawl ball': 'brawlBall', heist: 'heist', bounty: 'bounty', 'hot zone': 'hotZone', knockout: 'knockout' };
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function blocks(text, open) { // devuelve el contenido de cada {{open ... }} respetando llaves anidadas
  const out = []; let i = 0;
  while ((i = text.indexOf('{{' + open, i)) >= 0) {
    let d = 0, j = i;
    for (; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') { d++; j++; } else if (text[j] === '}' && text[j + 1] === '}') { d--; j++; if (d === 0) break; }
    }
    out.push(text.slice(i, j + 1)); i = j + 1;
  }
  return out;
}
const field = (s, k) => { const m = s.match(new RegExp('\\|\\s*' + k + '\\s*=\\s*([^|\\n}]*)')); return m ? m[1].trim() : ''; };

// Partidos de semifinales y final de un cuadro eliminatorio ({{Bracket|Bracket/8...}}, claves R1M1, R2M1...).
// Cuadros de 4 equipos: todo (semis + final). Más grandes: las dos últimas rondas. Los grupos clasificatorios (…Q…) no cuentan.
function lateMatches(text) {
  const out = new Set();
  for (const B of blocks(text, 'Bracket|')) {
    const tpl = (B.match(/^\{\{Bracket\|Bracket\/([^|}]+)/) || [])[1] || '';
    if (!tpl || /\dQ/.test(tpl)) continue;
    const teams = parseInt(tpl, 10) || 99;
    const keys = [...B.matchAll(/\|R(\d+)M\d+\s*=\s*/g)];
    const maxR = Math.max(0, ...keys.map(k => +k[1]));
    for (const k of keys) {
      if (teams > 4 && +k[1] < maxR - 1) continue;
      const rest = B.slice(k.index + k[0].length);
      if (!rest.startsWith('{{Match')) continue;
      const m = blocks(rest, 'Match')[0]; if (m) out.add(m);
    }
  }
  return out;
}

function parsePage(title, text) {
  const sets = [];
  const late = lateMatches(text);
  const tour = title.replace(/^Brawl Stars (Championship|World Finals)\//, (m, a) => (a === 'World Finals' ? 'World Finals ' : 'BSC ')).replace(/\//g, ' · ');
  for (const match of blocks(text, 'Match\n').concat(blocks(text, 'Match|'), blocks(text, 'Match ')).filter((v, i, a) => a.indexOf(v) === i)) {
    const isLate = late.has(match);
    const date = Date.parse(field(match, 'date').replace(/\{\{.*$/, '').replace(/ - .*$/, ''));
    if (!date) continue;
    const team = n => { const m = match.match(new RegExp('\\|opponent' + n + '\\s*=\\s*\\{\\{TeamOpponent\\|([^|}]+)')); return m ? m[1].trim() : 'Equipo ' + n; };
    const t1 = team(1), t2 = team(2);
    for (const mp of blocks(match, 'Map')) {
      if (/winner\s*=\s*skip/.test(mp)) continue;
      const picks = n => [1, 2, 3].map(i => norm(field(mp, `t${n}c${i}`))).filter(Boolean);
      const bans = n => [1, 2, 3].map(i => norm(field(mp, `t${n}b${i}`))).filter(Boolean);
      const p1 = picks(1), p2 = picks(2);
      const s1 = +field(mp, 'score1') || 0, s2 = +field(mp, 'score2') || 0;
      if (p1.length !== 3 || p2.length !== 3 || s1 + s2 === 0) continue;
      sets.push({ date, tour, map: field(mp, 'map'), mode: MODE_LQ[field(mp, 'maptype').toLowerCase()] || '', t1, t2, p1, p2, b1: bans(1), b2: bans(2), s1, s2, fp: [1, 2].includes(+field(mp, 'firstpick')) ? +field(mp, 'firstpick') : 0, late: isLate });
    }
  }
  return sets;
}

const CLASS_LQ = { 'damage dealer': 'dd', tank: 'tk', marksman: 'sn', artillery: 'ar', controller: 'ct', support: 'sp', assassin: 'as' };
const lqTitle = n => n.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());
async function fetchClasses() {
  const missing = brawlers.filter(b => !classes[b.name]);
  if (!missing.length) return;
  try {
    for (let i = 0; i < missing.length; i += 20) {
      const part = missing.slice(i, i + 20);
      // algunas páginas se llaman "Bull (Brawler)": se piden las dos formas
      const r = await lq({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: part.flatMap(b => [lqTitle(b.name), lqTitle(b.name) + ' (Brawler)']).join('|') });
      const byTitle = {};
      for (const p of Object.values(r?.query?.pages || {})) {
        const m = (p.revisions?.[0]?.slots?.main?.['*'] || '').match(/\|\s*class\s*=\s*([^|\n}]+)/);
        if (m && CLASS_LQ[m[1].trim().toLowerCase()]) byTitle[norm(p.title)] = CLASS_LQ[m[1].trim().toLowerCase()];
      }
      for (const red of r?.query?.redirects || []) if (byTitle[norm(red.to)]) byTitle[norm(red.from)] = byTitle[norm(red.to)];
      for (const b of part) { const c = byTitle[norm(lqTitle(b.name))] || byTitle[norm(lqTitle(b.name) + ' (Brawler)')]; if (c) classes[b.name] = c; }
      await sleep(2500);
    }
    saveF('classes.json', classes); setClasses(classes); statsCache.clear();
    console.log('[clases] ' + Object.keys(classes).length + ' brawlers con clase oficial');
  } catch (e) { console.log('[clases] ERROR ' + e.message); }
}

async function fetchTourney(force) {
  if (status.tourneyRunning) return;
  // datos guardados antes de apuntar quién tenía first pick: se vuelven a descargar
  const hasFp = tourney.sets.length && 'late' in tourney.sets[0];
  if (!force && hasFp && Date.now() - tourney.fetched < 12 * 36e5) return;
  status.tourneyRunning = true; status.tourneyError = null;
  try {
    const y = new Date().getFullYear();
    const titles = new Set();
    for (const yr of [y, y - 1]) {
      const r = await lq({ action: 'query', list: 'search', srsearch: `insource:"t1b1" intitle:${yr}`, srlimit: '200', srprop: '' });
      for (const s of r?.query?.search || []) {
        const t = s.title;
        if ((t.startsWith('Brawl Stars Championship/') || t.startsWith('Brawl Stars World Finals/')) && !/Showmatch/i.test(t)) titles.add(t);
      }
      await sleep(2500);
    }
    const list = [...titles], sets = [];
    for (let i = 0; i < list.length; i += 25) {
      const r = await lq({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: list.slice(i, i + 25).join('|') });
      for (const p of Object.values(r?.query?.pages || {})) {
        const text = p.revisions?.[0]?.slots?.main?.['*'];
        if (text) sets.push(...parsePage(p.title, text));
      }
      await sleep(2500);
    }
    tourney = { fetched: Date.now(), pages: list.length, sets };
    saveF('tourney.json', tourney);
    statsCache.clear();
    console.log(`[torneos] ${sets.length} mapas jugados en ${list.length} torneos`);
  } catch (e) { status.tourneyError = e.message; console.log('[torneos] ERROR ' + e.message); }
  status.tourneyRunning = false;
}

// ---------- Estadísticas ----------
// Abreviaturas que a veces usa Liquipedia
const ALIAS = { LL: 'LARRYLAWRIE', JAE: 'JAEYONG', NOVA: 'STARRNOVA', MRP: 'MRP', BIT: '8BIT', EIGHTBIT: '8BIT' };
function idByNorm() {
  const m = {}; for (const b of brawlers) m[norm(b.name)] = b.id;
  for (const [k, v] of Object.entries(ALIAS)) if (!m[k] && m[v]) m[k] = m[v];
  return m;
}
// Fuera: clasificatorios (LCQ, Road to Brawl Cup, qualifiers) y torneos de Matcherino
// Clasificatorios y Matcherino: solo semifinales y final (s.late)
const EXCLUDE = /qualif|road to|matcherino|open/i;
const keepTour = t => !EXCLUDE.test(t || '');
const keepSet = s => keepTour(s.tour) || s.late;
// Liquipedia a veces escribe el mapa con otras mayúsculas ("Case of The Mondays"): se usa el nombre de la API
function mapCanon() {
  const m = new Map();
  for (const n of Object.keys(remote?.mapIds || {})) m.set(n.toLowerCase(), n);
  for (const g of battles) if (!m.has(g.map.toLowerCase())) m.set(g.map.toLowerCase(), g.map);
  for (const g of scrims) if (!m.has(g.map.toLowerCase())) m.set(g.map.toLowerCase(), g.map);
  // si la API no lo conoce: palabras cortas en minúscula ("Case of the Mondays"), igual venga como venga
  const small = new Set(['of', 'the', 'to', 'in', 'a', 'an', 'and', 'on', 'at', 'for']);
  const title = n => n.split(' ').map((w, i) => (i && small.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  return n => m.get(String(n || '').toLowerCase()) || title(String(n || ''));
}
function tourneyStats() {
  const ids = idByNorm(), canon = mapCanon();
  const cutoff = Date.now() - cfg.tourneyDays * 864e5;
  const recent = tourney.sets.filter(s => s.date >= cutoff && keepSet(s)).sort((a, b) => b.date - a.date);
  const maps = {}, modes = {};
  // Posición en el draft 1-2-2-1: el equipo con first pick elige 1, 4 y 5; el otro 2, 3 y 6.
  // Liquipedia escribe los picks en orden; solo se usan los mapas que indican quién tuvo first pick.
  // slot[id] = [[victorias, partidas, veces], ...] para 1.ª selección, 2.ª-5.ª y última (6.ª).
  const slot = {}; let slotMaps = 0;
  const SLOT = { 1: [0, 1, 1], 2: [1, 1, 2] };
  for (const s of recent) {
    if (!s.fp) continue; slotMaps++;
    for (const [team, P, w, l] of [[1, s.p1, s.s1, s.s2], [2, s.p2, s.s2, s.s1]]) {
      const g = SLOT[team === s.fp ? 1 : 2];
      P.forEach((n, i) => { const id = ids[n]; if (!id) return; const e = slot[id] || (slot[id] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]); const x = e[g[i]]; x[0] += w; x[1] += w + l; x[2]++; });
    }
  }
  const bucket = (o, k) => o[k] || (o[k] = { sets: 0, wsets: 0, games: 0, pick: {}, ban: {}, wban: {}, ex: {}, comps: {} });
  for (const s of recent) {
    const wt = 0.5 ** ((Date.now() - s.date) / 864e5 / cfg.halfLife);
    for (const B of [bucket(maps, canon(s.map)), bucket(modes, s.mode)]) {
      B.sets++; B.wsets += wt; B.games += s.s1 + s.s2;
      const banned = new Set([...s.b1, ...s.b2].map(n => ids[n]).filter(Boolean));
      for (const id of banned) { B.ban[id] = (B.ban[id] || 0) + 1; B.wban[id] = (B.wban[id] || 0) + wt; }
      for (const [P, w, l, team, rival] of [[s.p1, s.s1, s.s2, s.t1, s.t2], [s.p2, s.s2, s.s1, s.t2, s.t1]]) {
        const pids = P.map(n => ids[n]).filter(Boolean);
        if (pids.length === 3) { const ck = [...pids].sort((a, b) => a - b).join('-'); const c = B.comps[ck] || (B.comps[ck] = [0, 0, 0, 0]); c[0] += w; c[1] += l; c[2]++; if (w > l) c[3]++; }
        for (const id of pids) {
          const e = B.pick[id] || (B.pick[id] = [0, 0, 0, 0, 0, 0, 0]); // victorias, partidas, sets elegidos, sets ganados, y las 3 primeras ponderadas por antigüedad
          e[0] += w; e[1] += w + l; e[2]++; if (w > l) e[3]++; e[4] += w * wt; e[5] += (w + l) * wt; e[6] += wt;
          const ex = B.ex[id] || (B.ex[id] = []);
          if (ex.length < 3) ex.push({ date: s.date, tour: s.tour, map: canon(s.map), team, rival, mates: pids.filter(x => x !== id), score: `${w}-${l}` });
        }
      }
    }
  }
  return { maps, modes, slot, slotMaps, sets: recent.length, pages: tourney.pages || 0, fetched: tourney.fetched, days: cfg.tourneyDays, halfLife: cfg.halfLife };
}

// Una sola fuente: partidas de Ranked en Masters o Pro (+ torneos aparte). Pro se guarda también por separado.
let remote = null, remoteError = null;
async function loadRemote() {
  try {
    const r = await fetch(cfg.remote + '?t=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const snap = await r.json();
    remote = snap; remoteError = null;
    brawlers = snap.brawlers || brawlers; tourney = snap.tourney || tourney; if (snap.classes) { classes = snap.classes; setClasses(classes); }
    statsCache.clear();
    try { saveF('remote.json', snap); } catch { /* caché opcional */ }
    console.log(`[remoto] estadísticas de ${new Date(snap.generated).toLocaleString('es-ES')}: ${snap.stats.games} partidas Masters/Pro`);
  } catch (e) {
    remoteError = 'No se pudieron descargar las estadísticas: ' + e.message;
    if (!remote) { const c = readJSON(df('remote.json'), null); if (c) { remote = c; brawlers = c.brawlers || brawlers; tourney = c.tourney || tourney; statsCache.clear(); } }
  }
}

// Partidas competitivas con su peso: torneo 3, scrim 2 (1,2 si solo un lado es un equipo conocido).
// Lo antiguo pesa menos: la mitad cada cfg.halfLife días (torneos) o cfg.scrimHalfLife días (scrims).
function compGames() {
  const ids = idByNorm(), canon = mapCanon(), now = Date.now(), out = [];
  const cutoff = now - cfg.tourneyDays * 864e5;
  for (const s of tourney.sets) {
    if (s.date < cutoff || !keepSet(s)) continue;
    const p1 = s.p1.map(n => ids[n]), p2 = s.p2.map(n => ids[n]);
    if (p1.some(x => !x) || p2.some(x => !x)) continue;
    const wt = 3 * 0.5 ** ((now - s.date) / 864e5 / cfg.halfLife);
    const map = canon(s.map);
    for (let i = 0; i < s.s1; i++) out.push({ t: s.date, mode: s.mode, map, w: p1, l: p2, wt, src: 't' });
    for (let i = 0; i < s.s2; i++) out.push({ t: s.date, mode: s.mode, map, w: p2, l: p1, wt, src: 't' });
  }
  for (const g of scrims) {
    const wt = (g.wTeam && g.lTeam ? 2 : 1.2) * 0.5 ** ((now - g.t) / 864e5 / cfg.scrimHalfLife);
    out.push({ t: g.t, mode: g.mode, map: g.map, mapId: g.mapId, w: g.w, l: g.l, wt, src: 's' });
  }
  return out;
}

// Estadísticas de un conjunto de partidas con peso: [victorias ponderadas, partidas ponderadas] por brawler,
// pareja y tipo de compo, en global, por modo y por mapa.
function buildStats(games, isPro) {
  const inc = (o, k, won, w) => { const e = o[k] || (o[k] = [0, 0]); e[0] += won * w; e[1] += w; };
  const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
  const s = { games: 0, pro: 0, raw: games.length, global: {}, modes: {}, maps: {}, vs: {}, syn: {} };
  let newest = 0; for (const g of games) if (g.t > newest) newest = g.t;
  for (const g of games) {
    const w = g.wt ?? 1, pro = isPro(g);
    s.games += w; if (pro) s.pro += w;
    const md = s.modes[g.mode] || (s.modes[g.mode] = {});
    const mp = s.maps[g.map] || (s.maps[g.map] = { name: g.map, mode: g.mode, id: g.mapId || 0, n: 0, nPro: 0, n24: 0, n21: 0, raw: 0, last: 0, b: {}, bPro: {}, syn: {}, vs: {}, arch: {} });
    mp.n += w; mp.raw++; if (newest - g.t < 864e5) mp.n24++; if (newest - g.t < 21 * 864e5) mp.n21++;
    if (pro) mp.nPro += w; if (g.t > mp.last) mp.last = g.t; if (!mp.id && g.mapId) mp.id = g.mapId; if (!mp.mode && g.mode) mp.mode = g.mode;
    for (const [team, won] of [[g.w, 1], [g.l, 0]]) {
      for (const x of team) { inc(s.global, x, won, w); inc(md, x, won, w); inc(mp.b, x, won, w); if (pro) inc(mp.bPro, x, won, w); }
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (team[i] !== team[j]) { inc(s.syn, key(team[i], team[j]), won, w); inc(mp.syn, key(team[i], team[j]), won, w); }
    }
    for (const a of g.w) for (const b of g.l) if (a !== b) { inc(s.vs, key(a, b), a < b ? 1 : 0, w); inc(mp.vs, key(a, b), a < b ? 1 : 0, w); }
  }
  // Tipos de compo (clases de los 3, p. ej. "sn-sn-tk"): cuánto ganan POR ENCIMA de lo que darían sus brawlers sueltos.
  // residuo = resultado − (0,5 + WR medio propio − WR medio rival), con el WR de cada brawler en ese mapa.
  const cls = {}; for (const b of brawlers) cls[b.id] = role(b.name).c;
  const ck = t => t.map(x => cls[x] || 'x').sort().join('-');
  s.archMode = {};
  for (const g of games) {
    const w = g.wt ?? 1, mp = s.maps[g.map];
    const mwr = id => { const e = mp.b[id] || [0, 0]; return (e[0] + 10) / (e[1] + 20); };
    const avg = t => t.reduce((a, x) => a + mwr(x), 0) / 3;
    const dw = avg(g.w) - avg(g.l);
    const am = s.archMode[g.mode] || (s.archMode[g.mode] = {});
    for (const [team, won, d] of [[g.w, 1, dw], [g.l, 0, -dw]]) {
      const r = won - (0.5 + d), k = ck(team);
      for (const o of [mp.arch, am]) { const e = o[k] || (o[k] = [0, 0, 0]); e[0] += r * w; e[1] += w; e[2] += won * w; }
    }
  }
  // por mapa solo se guardan parejas con datos suficientes (el archivo no crece sin control); números con 2 decimales
  const prune = (o, min) => { for (const k in o) if (o[k][1] < min) delete o[k]; };
  const r2 = x => Math.round(x * 100) / 100;
  const round = o => { for (const k in o) o[k] = o[k].map(r2); };
  for (const mp of Object.values(s.maps)) { prune(mp.syn, 8); prune(mp.vs, 8); prune(mp.arch, 5); for (const o of [mp.b, mp.bPro, mp.syn, mp.vs, mp.arch]) round(o); mp.n = r2(mp.n); mp.nPro = r2(mp.nPro); }
  for (const am of Object.values(s.archMode)) { prune(am, 5); round(am); }
  for (const o of [s.global, s.vs, s.syn, ...Object.values(s.modes)]) round(o);
  s.games = r2(s.games); s.pro = r2(s.pro);
  return s;
}

// Dos bloques de datos:
//   competitivo → torneos (semis/finales en clasificatorios) + scrims de los equipos del directorio. La referencia máxima.
//   ranked      → Ranked Masters III o más (los 6 jugadores) + Pro. Respalda al competitivo y en modo Ranked se suma entero.
function computeStats() {
  if (statsCache.has('s')) return statsCache.get('s');
  if (remote) { const s = { ...remote.stats, rank: remote.rank, tourney: tourneyStats() }; statsCache.set('s', s); return s; }
  const T = tiers();
  const m3 = T.ok ? T.pro - 1 : null; // Masters III
  const ranked = battles.filter(g => !T.ok || (g.r != null && g.r >= m3));
  const s = buildStats(ranked, g => T.ok && g.r >= T.pro);
  const comp = compGames();
  s.comp = buildStats(comp, g => g.src === 't');
  s.comp.scrims = scrims.length; s.comp.tourneyGames = comp.filter(g => g.src === 't').length;
  // Modelo de draft entrenado (counters y sinergias aprendidos) + examen con las partidas más nuevas.
  // Uno para cada modo: en competitivo pesan las partidas pro y el Ranked solo respalda; en Ranked, al revés.
  if (COLLECT) {
    // Un solo modelo entrenado con todo: Ranked Masters III+ (peso 1), Masters I-II de respaldo (0,3) y lo pro (torneos y scrims).
    // Se examina por separado con partidas pro nuevas y con partidas Masters III+ nuevas.
    const lowR = battles.filter(g => T.ok && g.r != null && g.r < m3);
    const opt = { k: 4, epochs: 12, mode: false, l2: { e: 5e-3 } };
    const G = [...ranked.map(g => ({ ...g, wt: 1 })), ...lowR.map(g => ({ ...g, wt: 0.3 })), ...comp];
    if (G.length > 2000) {
      const groups = { ranked: g => g.src == null && (!T.ok || g.r >= m3), comp: g => g.src != null };
      const ev = validate(G, { fm: opt, base: { k: 0, mapBias: false, epochs: 12 } }, groups);
      s.fm = trainFM(G, opt);
      s.fm.cal = ev.fm.ranked.cal || 1;
      const pack = k => ev.fm[k].test ? { acc: ev.fm[k].acc, logloss: ev.fm[k].logloss, cal: ev.fm[k].cal, baseAcc: ev.base[k].acc, test: ev.fm[k].test, at: Date.now() } : null;
      s.fmEval = pack('ranked'); s.fmEvalComp = pack('comp');
      for (const k of ['ranked', 'comp']) if (ev.fm[k].test) console.log(`[modelo] examen ${k === 'comp' ? 'pro' : 'Masters III+'} con ${ev.fm[k].test} partidas nuevas: ${(ev.fm[k].acc * 100).toFixed(1)} % de aciertos, logloss ${ev.fm[k].logloss}, escala ${ev.fm[k].cal} (solo fuerza global ${(ev.base[k].acc * 100).toFixed(1)} %, logloss ${ev.base[k].logloss})`);
    }
  }
  s.tourney = tourneyStats();
  s.rank = { ok: T.ok, masters: T.masters, m3, pro: T.pro, max: T.max };
  statsCache.set('s', s);
  return s;
}

// Scrims agrupadas en sets (como en las herramientas de los equipos): mismos dos lados, partidas seguidas (< 2 h entre ellas).
function scrimSets(limit = 40) {
  const side = (team, names) => team || names.join(' · ');
  const sets = [];
  const open = new Map();
  for (const g of [...scrims].sort((a, b) => a.t - b.t)) {
    const A = side(g.wTeam, g.wn), B = side(g.lTeam, g.ln);
    const [a, b] = [A, B].sort(), key = a + '|' + b;
    let st = open.get(key);
    if (!st || g.t - st.t > 2 * 36e5) { st = { a, b, ka: a === A ? g.wTeam : g.lTeam, kb: b === B ? g.lTeam : g.wTeam, sa: 0, sb: 0, start: g.t, t: g.t, games: [] }; sets.push(st); open.set(key, st); }
    const aWon = a === A;
    if (aWon) st.sa++; else st.sb++;
    st.t = g.t;
    st.games.push({ t: g.t, map: g.map, mode: g.mode, a: aWon ? g.w : g.l, b: aWon ? g.l : g.w, aWon });
  }
  return sets.sort((x, y) => y.t - x.t).slice(0, limit).map(st => ({ ...st, known: [!!st.ka, !!st.kb], games: st.games.slice(-12) }));
}

// Une los dos bloques: el principal entero y el otro multiplicado por lam.
const EMPTY = { games: 0, pro: 0, global: {}, modes: {}, maps: {}, vs: {}, syn: {}, archMode: {} };
function mergeCounts(a = {}, b = {}, lam) {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k], len = Math.max(x?.length || 0, y?.length || 0);
    out[k] = Array.from({ length: len }, (_, i) => (x?.[i] || 0) + lam * (y?.[i] || 0));
  }
  return out;
}
function viewStats(s, src) {
  const C = s.comp || EMPTY;
  // competitivo: lo pro manda y el Ranked Masters III+ respalda al 15 %; ranked: las dos cosas enteras
  return src === 'ranked' ? { main: C, back: s, lam: 1, src } : { main: C, back: s, lam: 0.15, src: 'comp' };
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e4) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(d)); } catch { r({}); } }); });
const DIST = path.resolve(process.env.BRAWLDRAFT_DIST || 'dist');
function serveStatic(u, res) {
  let name = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
  let f = path.join(DIST, name);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(500); return res.end('Falta el build: ejecuta npm start'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/status') {
    const T = tiers(); const S = computeStats();
    if (remote || cfg.remote) {
      const c = remote?.collector || {};
      return send(res, 200, { remote: true, hasToken: true, comp: { scrims: S.comp?.scrims || 0, tourneyGames: S.comp?.tourneyGames || 0, proPlayers: c.proPlayers || 0 }, games: S.games || 0, gamesPro: S.pro || 0, days: cfg.days, players: c.players || 0, lastRun: remote?.generated || null, running: false, lastError: remoteError || c.lastError || null, tiers: { ok: !!remote?.rank?.ok }, tourney: { sets: S.tourney.sets, total: tourney.sets.length, pages: tourney.pages || 0, fetched: tourney.fetched, days: cfg.tourneyDays }, tourneyError: c.tourneyError || null, apiMode: 'remoto' });
    }
    return send(res, 200, { hasToken: !!cfg.token, comp: { scrims: S.comp?.scrims || 0, tourneyGames: S.comp?.tourneyGames || 0, proPlayers: teamTags.size }, games: S.games, gamesPro: S.pro, raw: battles.length, players: players.size, days: cfg.days, every: cfg.every, types: [...cfg.types], tiers: { ok: T.ok, max: T.max, counts: T.counts, hist: T.hist }, tourney: { sets: S.tourney.sets, total: tourney.sets.length, pages: tourney.pages || 0, fetched: tourney.fetched, days: cfg.tourneyDays }, dataDir: HOME, apiMode: apiBase === PROXY ? 'proxy' : 'directo', proxyIp: PROXY_IP, ...status });
  }
  if (u.pathname === '/api/token' && req.method === 'POST') {
    const b = await body(req);
    if (typeof b.token !== 'string' || b.token.length < 20) return send(res, 400, { error: 'Clave no válida' });
    cfg.token = b.token.trim(); saveConf(); cycle();
    if (!timer) timer = setInterval(cycle, cfg.every * 60e3);
    return send(res, 200, { ok: true });
  }
  if (u.pathname === '/api/myip') {
    try { const r = await fetch('https://api.ipify.org?format=json'); return send(res, 200, { ip: (await r.json()).ip, proxyIp: PROXY_IP }); }
    catch { return send(res, 200, { ip: null, proxyIp: PROXY_IP }); }
  }
  if (u.pathname === '/api/brawlers') return send(res, 200, brawlers);
  if (u.pathname === '/api/maps') {
    const s = computeStats();
    const V = viewStats(s, u.searchParams.get('src'));
    const out = {};
    // Ranked: mapas que están ahora en Ranked (partidas Masters en las últimas 24 h).
    // Competitivo: mapas jugados por los pros en las últimas 3 semanas (scrims o torneos), más los de Ranked si hay pocos.
    const add = (m, n) => { if (!out[m.name]) out[m.name] = { name: m.name, mode: m.mode, id: m.id, n: 0, n24: m.n24 || 0, last: m.last, sets: s.tourney.maps[m.name]?.sets || 0, comp: 0 }; out[m.name].n += n; if (!out[m.name].id && m.id) out[m.name].id = m.id; };
    for (const m of Object.values(s.maps)) if ((m.n24 || 0) >= 10) add(m, V.src === 'ranked' ? m.n : 0);
    for (const m of Object.values(V.main.maps || {})) {
      if (V.src !== 'comp' && !out[m.name]) continue;
      if (m.n21 >= 3) { add(m, m.n); out[m.name].comp = m.raw; }
    }
    if (V.src === 'comp' && Object.values(out).filter(m => m.comp).length >= 6) for (const k in out) if (!out[k].comp) delete out[k];
    for (const b of battles) if (out[b.map] && !out[b.map].id) out[b.map].id = b.mapId;
    for (const m of Object.values(out)) if (!m.id && remote?.mapIds?.[m.name]) m.id = remote.mapIds[m.name];
    return send(res, 200, Object.values(out));
  }
  if (u.pathname === '/api/stats') {
    const s = computeStats();
    const V = viewStats(s, u.searchParams.get('src'));
    const name = u.searchParams.get('map');
    const E = { n: 0, nPro: 0, b: {}, bPro: {}, syn: {}, vs: {}, arch: {} };
    const mm = V.main.maps?.[name] || E, mb = V.back.maps?.[name] || E;
    const mode = mm.mode || mb.mode || (tourney.sets.find(x => x.map === name) || {}).mode || '';
    const L = V.lam, mg = (a, b) => mergeCounts(a, b, L);
    const comp = s.comp || EMPTY;
    return send(res, 200, {
      src: V.src, map: name, mode, games: (mm.n || 0) + L * (mb.n || 0), gamesPro: (mm.nPro || 0) + L * (mb.nPro || 0),
      b: mg(mm.b, mb.b), bPro: mg(mm.bPro, mb.bPro), modeB: mg(V.main.modes?.[mode], V.back.modes?.[mode]), globalB: mg(V.main.global, V.back.global),
      vs: mg(V.main.vs, V.back.vs), syn: mg(V.main.syn, V.back.syn), synM: mg(mm.syn, mb.syn), vsM: mg(mm.vs, mb.vs),
      arch: mg(mm.arch, mb.arch), archMode: mg(V.main.archMode?.[mode], V.back.archMode?.[mode]),
      // de dónde sale cada cosa (para enseñarlo en la app)
      parts: { comp: comp.maps?.[name]?.n || 0, compRaw: comp.maps?.[name]?.raw || 0, ranked: s.maps?.[name]?.n || 0, lam: L, scrims: comp.scrims || 0, tourneyGames: comp.tourneyGames || 0 },
      rank: s.rank, classes, total: (V.main.games || 0) + L * (V.back.games || 0),
      fm: s.fm || null, fmEval: (V.src === 'comp' ? s.fmEvalComp || s.fmEval : s.fmEval) || null, fmEvalRanked: s.fmEval || null,
      t: s.tourney.maps[name] || null, tm: s.tourney.modes[mode] || null, slot: s.tourney.slot || {}, slotMaps: s.tourney.slotMaps || 0,
      tinfo: { halfLife: s.tourney.halfLife, sets: s.tourney.sets, pages: s.tourney.pages, days: s.tourney.days, fetched: s.tourney.fetched },
    });
  }
  if (u.pathname === '/api/scrims') return send(res, 200, remote ? (remote.scrimSets || []) : scrimSets());
  if (u.pathname === '/api/refresh' && req.method === 'POST') { cycle(); fetchTourney(true); return send(res, 202, { ok: true }); }
  serveStatic(u, res);
});

let timer = null;
const URL_APP = `http://localhost:${cfg.port}`;
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log('El puerto ' + cfg.port + ' ya está en uso.');
  else throw e;
});
function openBrowser() { if (process.platform === 'win32') exec(`start "" "${URL_APP}"`); }
async function collectOnce() {
  // Usado por la GitHub Action: torneos (si toca), una ronda de Ranked y publicar snapshot.json
  await fetchTourney(false);
  await fetchClasses();
  if (!cfg.token) status.lastError = 'Falta el secreto BS_TOKEN en GitHub';
  await cycle();
  const s = computeStats();
  const { tourney: _t, ...stats } = s;
  const cutoff = Date.now() - cfg.tourneyDays * 864e5;
  const mapIds = {}; for (const b of [...battles, ...scrims]) if (b.mapId) mapIds[b.map] = b.mapId;
  const snap = { generated: Date.now(), brawlers, classes, rank: s.rank, stats, mapIds, scrimSets: scrimSets(), teams: TEAMS.map(t => ({ team: t.team, tier: t.tier })),
    tourney: { fetched: tourney.fetched, pages: tourney.pages, sets: tourney.sets.filter(x => x.date >= cutoff) },
    collector: { players: players.size, proPlayers: teamTags.size, proCrawled: status.proCrawled, scrims: scrims.length, scrimsAdded: status.scrimsAdded, crawled: status.crawled, added: status.added, lastError: status.lastError, tourneyError: status.tourneyError, typesSeen: status.typesSeen, apiMode: apiBase === PROXY ? 'proxy' : 'directo', battles: battles.length } };
  fs.writeFileSync(path.join(HOME, 'snapshot.json'), JSON.stringify(snap));
  console.log(`[snapshot] competitivo: ${s.comp.tourneyGames} partidas de torneo + ${scrims.length} scrims · ${stats.games} partidas Masters III+/Pro (${stats.pro} Pro) · ${snap.tourney.sets.length} mapas de torneo · ${status.lastError || 'sin errores'}`);
}

if (COLLECT) collectOnce().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
else server.listen(cfg.port, '127.0.0.1', () => {
  console.log(`Brawl Draft en ${URL_APP}  (cierra esta ventana para apagarla)`);
  console.log(`Datos en ${HOME}`);
  if (process.env.OPEN_BROWSER) openBrowser();
  if (cfg.remote) {
    console.log('Estadísticas 24/7 desde ' + cfg.remote);
    loadRemote(); setInterval(loadRemote, 10 * 60e3);
    return;
  }
  fetchTourney(false);
  setInterval(() => fetchTourney(false), 6 * 36e5);
  if (cfg.token) { cycle(); timer = setInterval(cycle, cfg.every * 60e3); }
  else console.log('Falta la clave de la API: ponla en la app.');
});
