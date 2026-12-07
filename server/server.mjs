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
import { buildStats as buildStatsRaw, mapView, EMPTY } from './stats.mjs';
import { fetchBrawlInfo } from './brawlinfo.mjs';

const HOME = process.env.BRAWLDRAFT_HOME || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'BrawlDraft');
const DATA = path.join(HOME, 'data');
const LOGOS = path.join(HOME, 'logos'); // logos de los equipos (descargados de Liquipedia por el recolector)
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
  scrimDays: +(conf.scrimDays || 365), // la base de datos guarda un año de scrims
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
let binfo = readJSON(df('brawlinfo.json'), { fetched: 0, b: {} }); // ficha técnica de cada brawler (Liquipedia)
let tinfo = readJSON(df('teaminfo.json'), { fetched: 0, t: {} }); // logo, nombre oficial, región y país de cada equipo (Liquipedia)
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
    wn: b.teams[win].map(p => p.name), ln: b.teams[1 - win].map(p => p.name), wtg: tags[win], ltg: tags[1 - win] });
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
    // Equipos del directorio + rivales que se repiten en sus scrims de las últimas 2 semanas (sus registros
    // guardan partidas que a veces ya no están en el de los jugadores del directorio)
    const rc = new Map(), since = Date.now() - 14 * 864e5;
    for (const g of scrims) if (g.t >= since) for (const tg of [...(g.wtg || []), ...(g.ltg || [])]) if (!teamTags.has(tg)) rc.set(tg, (rc.get(tg) || 0) + 1);
    const rivals = [...rc.entries()].filter(e => e[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 120).map(e => e[0]);
    status.rivalsCrawled = rivals.length;
    const pro = [...teamTags.keys(), ...rivals];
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
  statsCache.clear(); dbCache = null;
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

// Torneos oficiales (Supercell) frente a torneos de terceros
const OFFICIAL = /^Brawl Stars (Championship|World Finals|Challengers)\//;
const tourName = t => t.replace(/^Brawl Stars Championship\//, 'BSC ').replace(/^Brawl Stars World Finals\//, 'World Finals ')
  .replace(/^Brawl Stars Challengers\//, 'Challengers ').replace(/_/g, ' ').replace(/\//g, ' · ');
function parsePage(title, text) {
  const sets = [];
  const late = lateMatches(text);
  const tour = tourName(title), tier = OFFICIAL.test(title) ? 'o' : 'x';
  for (const match of blocks(text, 'Match\n').concat(blocks(text, 'Match|'), blocks(text, 'Match ')).filter((v, i, a) => a.indexOf(v) === i)) {
    const isLate = late.has(match);
    const date = Date.parse(field(match, 'date').replace(/\{\{.*$/, '').replace(/ - .*$/, ''));
    if (!date) continue;
    const team = n => { const m = match.match(new RegExp('\\|opponent' + n + '\\s*=\\s*\\{\\{TeamOpponent\\|([^|}]+)')); return m ? m[1].trim() : 'Equipo ' + n; };
    const t1 = team(1), t2 = team(2);
    // cabecera del partido (antes del veto y de los mapas): bans globales, MVP, VOD y al mejor de cuántos
    const cut = match.search(/\{\{Map(Veto)?\b/);
    const head = cut > 0 ? match.slice(0, cut) : match;
    const gban = n => [1, 2, 3, 4, 5].map(i => norm(field(head, `t${n}b${i}`))).filter(Boolean);
    const gb1 = gban(1), gb2 = gban(2), mvp = field(match, 'mvp'), vod = field(head, 'vod'), bo = +field(head, 'bestof') || 0;
    // veto: quién eligió cada mapa (1, 2) o si fue el decisivo (0)
    const picker = {};
    const mv = blocks(match, 'MapVeto')[0];
    if (mv) {
      for (const n of [1, 2]) for (let i = 1; i <= 5; i++) { const m = field(mv, `t${n}map${i}`); if (m) picker[m.toLowerCase()] = n; }
      const d = field(mv, 'decider'); if (d) picker[d.toLowerCase()] = 0;
    }
    for (const mp of blocks(match, 'Map')) {
      if (mp.startsWith('{{MapVeto')) continue;
      if (/winner\s*=\s*skip/.test(mp)) continue;
      const picks = n => [1, 2, 3].map(i => norm(field(mp, `t${n}c${i}`))).filter(Boolean);
      const bans = n => [1, 2, 3].map(i => norm(field(mp, `t${n}b${i}`))).filter(Boolean);
      const p1 = picks(1), p2 = picks(2);
      const s1 = +field(mp, 'score1') || 0, s2 = +field(mp, 'score2') || 0;
      // mapas sin draft escrito: se guardan igual (cuentan para el resultado del equipo, no para los brawlers)
      if (s1 + s2 === 0 || (p1.length && p1.length !== 3) || (p2.length && p2.length !== 3) || !field(mp, 'map')) continue;
      const map = field(mp, 'map');
      sets.push({ date, tour, tier, page: title, map, mode: MODE_LQ[field(mp, 'maptype').toLowerCase()] || '', t1, t2, p1, p2, b1: bans(1), b2: bans(2), s1, s2,
        fp: [1, 2].includes(+field(mp, 'firstpick')) ? +field(mp, 'firstpick') : 0, late: isLate,
        gb1, gb2, mvp, vod, bo, mvod: field(mp, 'vod'), pk: picker[map.toLowerCase()] ?? -1 });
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
    saveF('classes.json', classes); setClasses(classes); statsCache.clear(); dbCache = null;
    console.log('[clases] ' + Object.keys(classes).length + ' brawlers con clase oficial');
  } catch (e) { console.log('[clases] ERROR ' + e.message); }
}

async function lqPost(params) {
  const r = await fetch(LQ, { method: 'POST', headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ format: 'json', ...params }) });
  if (!r.ok) throw new Error('Liquipedia respondió ' + r.status);
  return r.json();
}
// Logos y datos de los equipos: los del directorio y los que aparecen en torneos (una vez al día)
async function fetchTeamInfo(force) {
  if (!force && Object.keys(tinfo.t || {}).length && Date.now() - tinfo.fetched < 24 * 36e5) return;
  try {
    const cnt = new Map();
    for (const se of compDB()) if (se.k === 't') for (const n of [se.a, se.b]) cnt.set(n, (cnt.get(n) || 0) + (se.tier === 'o' ? 3 : 1));
    for (const t of TEAMS) cnt.set(t.team, 99);
    const names = [...cnt].filter(e => e[1] >= 2 && !/^Equipo \d$|^TBD$/i.test(e[0])).sort((a, b) => b[1] - a[1]).slice(0, 600).map(e => e[0]);
    const out = {};
    // 1) plantilla {{Team|...}}: nombre oficial, página y archivos del logo (modo oscuro y claro)
    for (let i = 0; i < names.length; i += 80) {
      const part = names.slice(i, i + 80);
      const r = await lqPost({ action: 'expandtemplates', prop: 'wikitext', text: part.map((n, j) => `@@${j}@@{{Team|${n}}}`).join('\n') });
      const txt = r?.expandtemplates?.wikitext || '';
      txt.split(/@@(\d+)@@/).forEach((chunk, idx, arr) => {
        if (idx % 2 === 0 || idx + 1 >= arr.length) return;
        const n = part[+chunk], c = arr[idx + 1];
        const page = (c.match(/team-template-text">\[\[([^|\]]+)/) || [])[1];
        if (!page) return;
        out[n.toLowerCase().replace(/\s+/g, ' ').trim()] = { name: (c.match(/data-highlighting-class="([^"]+)"/) || [])[1] || page, page,
          fd: (c.match(/team-template-darkmode">\[\[File:([^|\]]+)/) || [])[1] || '', fl: (c.match(/team-template-lightmode">\[\[File:([^|\]]+)/) || c.match(/\[\[File:([^|\]]+)/) || [])[1] || '' };
      });
      await sleep(2500);
    }
    // 2) URL de cada logo (miniatura de 96 px; el de modo oscuro si existe)
    const files = [...new Set(Object.values(out).map(t => t.fd || t.fl).filter(Boolean))];
    const url = {};
    for (let i = 0; i < files.length; i += 50) {
      const r = await lq({ action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '96', titles: files.slice(i, i + 50).map(f => 'File:' + f).join('|') });
      const back = {}; for (const n of r?.query?.normalized || []) back[n.to] = n.from;
      for (const p of Object.values(r?.query?.pages || {})) { const u = p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url; if (u) url[(back[p.title] || p.title).replace(/^File:/, '')] = u; }
      await sleep(2500);
    }
    // 3) región y país de la página del equipo
    const pages = [...new Set(Object.values(out).map(t => t.page))];
    const meta = {};
    for (let i = 0; i < pages.length; i += 50) {
      const r = await lq({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: pages.slice(i, i + 50).join('|') });
      const red = {}; for (const x of r?.query?.redirects || []) red[x.to] = x.from;
      for (const x of r?.query?.normalized || []) red[x.to] = red[x.to] || x.from;
      for (const p of Object.values(r?.query?.pages || {})) {
        const t = p.revisions?.[0]?.slots?.main?.['*'] || '';
        const ib = t.slice(t.indexOf('{{Infobox team'), t.indexOf('{{Infobox team') + 3000);
        const cap = v => String(v || '').replace(/\[\[|\]\]|\{\{[^}]*\}\}/g, '').trim().replace(/\b[a-z]/g, c => c.toUpperCase());
        const REG = { EU: 'Europe', NA: 'North America', SA: 'South America', LATAM: 'South America', SEA: 'Southeast Asia', EA: 'East Asia' };
        const reg = v => REG[cap(v).toUpperCase()] || cap(v);
        meta[red[p.title] || p.title] = { region: reg(field(ib, 'region')), country: cap(field(ib, 'location')) };
      }
      await sleep(2500);
    }
    // 4) los logos se guardan con los datos (Liquipedia no permite enlazarlos desde otras webs): solo los nuevos
    fs.mkdirSync(LOGOS, { recursive: true });
    let got = 0;
    for (const t of Object.values(out)) {
      const u = url[t.fd] || url[t.fl] || '';
      Object.assign(t, meta[t.page] || {});
      delete t.fd; delete t.fl;
      if (!u) continue;
      const file = decodeURIComponent(u.split('/').pop()).replace(/[^A-Za-z0-9._-]/g, '_');
      if (!fs.existsSync(path.join(LOGOS, file))) {
        try {
          const r = await fetch(u, { headers: { 'User-Agent': UA } });
          if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) continue;
          fs.writeFileSync(path.join(LOGOS, file), Buffer.from(await r.arrayBuffer())); got++;
          await sleep(400);
        } catch { continue; }
      }
      t.logo = file;
    }
    console.log(`[equipos] ${got} logos nuevos descargados`);
    tinfo = { fetched: Date.now(), t: out };
    saveF('teaminfo.json', tinfo); dbCache = null;
    console.log(`[equipos] ${Object.keys(out).length} equipos de ${names.length} con ficha en Liquipedia, ${Object.values(out).filter(t => t.logo).length} con logo`);
  } catch (e) { console.log('[equipos] ERROR ' + e.message); }
}

async function fetchInfo(force) {
  if (!force && Object.keys(binfo.b || {}).length && Date.now() - binfo.fetched < 24 * 36e5) return;
  try {
    const n = await fetchBrawlInfo(lq, sleep);
    binfo = n; saveF('brawlinfo.json', binfo);
    console.log('[fichas] ' + Object.keys(binfo.b).length + ' brawlers con ficha técnica');
  } catch (e) { console.log('[fichas] ERROR ' + e.message); }
}

async function fetchTourney(force) {
  if (status.tourneyRunning) return;
  // datos de una versión anterior (sin torneos de terceros ni bans globales): se vuelven a descargar
  if (!force && tourney.v === 3 && Date.now() - tourney.fetched < 12 * 36e5) return;
  status.tourneyRunning = true; status.tourneyError = null;
  try {
    // todas las páginas de Liquipedia con drafts (picks y bans) editadas en el periodo: oficiales y de terceros
    const found = new Map();
    for (let off = 0; off < 5000;) {
      const r = await lq({ action: 'query', list: 'search', srsearch: 'insource:"t1b1"', srlimit: '500', sroffset: String(off), srprop: 'timestamp' });
      for (const x of r?.query?.search || []) found.set(x.title, x.timestamp);
      await sleep(2500);
      if (!r?.continue?.sroffset) break;
      off = r.continue.sroffset;
    }
    const since = Date.now() - cfg.tourneyDays * 864e5;
    // además, todas las páginas donde aparece un equipo del directorio (aunque no tengan drafts)
    for (const t of TEAMS) {
      try {
        const r = await lq({ action: 'query', list: 'search', srsearch: 'insource:"TeamOpponent|' + t.team.replace(/"/g, '') + '"', srlimit: '500', srprop: 'timestamp' });
        for (const x of r?.query?.search || []) if (!found.has(x.title)) found.set(x.title, x.timestamp);
      } catch (e) { console.log('[torneos] búsqueda de ' + t.team + ': ' + e.message); }
      await sleep(2500);
    }
    const titles = [...found].filter(([t, ts]) => Date.parse(ts) >= since && !/Showmatch/i.test(t)).map(e => e[0]);
    const list = titles, sets = [];
    for (let i = 0; i < list.length; i += 25) {
      const r = await lq({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: list.slice(i, i + 25).join('|') });
      for (const p of Object.values(r?.query?.pages || {})) {
        const text = p.revisions?.[0]?.slots?.main?.['*'];
        if (text) sets.push(...parsePage(p.title, text));
      }
      await sleep(2500);
    }
    tourney = { v: 3, fetched: Date.now(), pages: list.length, sets };
    saveF('tourney.json', tourney);
    statsCache.clear(); dbCache = null;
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
const hasDraft = s => s.p1?.length === 3 && s.p2?.length === 3;
const keepSet = s => hasDraft(s) && (!s.tier || s.tier === 'o') && (keepTour(s.tour) || s.late);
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
let remote = null, remoteError = null, dbCache = null;
async function loadRemote() {
  try {
    const r = await fetch(cfg.remote + '?t=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const snap = await r.json();
    remote = snap; remoteError = null;
    brawlers = snap.brawlers || brawlers; tourney = snap.tourney || tourney; if (snap.info) binfo = snap.info; if (snap.teamInfo) tinfo = snap.teamInfo; if (snap.classes) { classes = snap.classes; setClasses(classes); }
    statsCache.clear(); dbCache = null;
    try { saveF('remote.json', snap); } catch { /* caché opcional */ }
    console.log(`[remoto] estadísticas de ${new Date(snap.generated).toLocaleString('es-ES')}: ${snap.stats.games} partidas Masters/Pro`);
  } catch (e) {
    remoteError = 'No se pudieron descargar las estadísticas: ' + e.message;
    if (!remote) { const c = readJSON(df('remote.json'), null); if (c) { remote = c; brawlers = c.brawlers || brawlers; tourney = c.tourney || tourney; if (c.info) binfo = c.info; if (c.teamInfo) tinfo = c.teamInfo; statsCache.clear(); dbCache = null; } }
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

const buildStats = (games, isPro) => { const cls = {}; for (const b of brawlers) cls[b.id] = role(b.name).c; return buildStatsRaw(games, isPro, cls); };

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
  // lado sin equipo conocido: sus jugadores en orden alfabético (el registro los da en distinto orden en cada partida)
  const side = (team, names) => team || [...names].sort((x, y) => x.localeCompare(y)).join(' · ');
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
    // verificación: cuántos jugadores del directorio de ese equipo había en cada lado (con sus tags)
    const vf = (team, tg) => (team && tg ? tg.filter(x => (teamTags.get(x) || []).includes(team)).length : team ? 2 : 0);
    const vw = vf(g.wTeam, g.wtg), vl = vf(g.lTeam, g.ltg);
    st.games.push({ t: g.t, map: g.map, mode: g.mode, a: aWon ? g.w : g.l, b: aWon ? g.l : g.w, aWon,
      na: aWon ? g.wn : g.ln, nb: aWon ? g.ln : g.wn, va: aWon ? vw : vl, vb: aWon ? vl : vw });
  }
  return sets.sort((x, y) => y.t - x.t).slice(0, limit).map(st => ({ ...st, known: [!!st.ka, !!st.kb], games: limit === Infinity ? st.games : st.games.slice(-12) }));
}

// Base de datos competitiva para el Hub y la pestaña Partidas: series (de torneo o scrim) con sus partidas.
//   serie   { k: 't' torneo | 's' scrim, t: fecha, ev: torneo, a, b: equipos, sa, sb: mapas/partidas ganados, kn: [equipo a conocido, b], g: partidas }
//   partida { m: mapa, mo: modo, a, b: ids de los 3 brawlers de cada lado, ba, bb: bans, sa, sb: resultado, fp: quién tuvo first pick (1 = a, 2 = b) }
// Torneos: igual que en las estadísticas (sin clasificatorios ni Matcherino salvo semis y finales).
// Nombre oficial de un equipo según Liquipedia ("navi" → "Natus Vincere"); si no lo conoce, el nombre tal cual
const tKey = n => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
let tByName = null, tByNameOf = null;
const teamCanon = n => {
  if (tByNameOf !== tinfo) { tByName = {}; for (const t of Object.values(tinfo.t || {})) tByName[tKey(t.name)] = t; tByNameOf = tinfo; }
  return (tinfo.t?.[tKey(n)] || tByName[tKey(n)])?.name || n;
};
function compDB() {
  const ids = idByNorm(), canon = mapCanon(), cutoff = Date.now() - cfg.tourneyDays * 864e5;
  const series = [], byKey = new Map();
  const pid = l => (l || []).map(n => ids[n] || 0);
  for (const s of tourney.sets) {
    if (s.date < cutoff) continue;
    const key = s.tour + '|' + s.t1 + '|' + s.t2 + '|' + s.date;
    let se = byKey.get(key);
    if (!se) {
      se = { k: 't', tier: s.tier || 'o', late: s.late ? 1 : 0, t: s.date, ev: s.tour, page: s.page || '', a: teamCanon(s.t1), b: teamCanon(s.t2), sa: 0, sb: 0, kn: [1, 1], g: [],
        gb: [pid(s.gb1).filter(Boolean), pid(s.gb2).filter(Boolean)], mvp: s.mvp || '', vod: s.vod || '', bo: s.bo || 0 };
      byKey.set(key, se); series.push(se);
    }
    se.g.push({ m: canon(s.map), mo: s.mode, a: pid(s.p1), b: pid(s.p2), ba: pid(s.b1).filter(Boolean), bb: pid(s.b2).filter(Boolean), sa: s.s1, sb: s.s2, fp: s.fp || 0, pk: s.pk ?? -1, vod: s.mvod || '' });
    if (s.s1 > s.s2) se.sa++; else if (s.s2 > s.s1) se.sb++;
  }
  for (const st of scrimSets(Infinity)) {
    // verificación del lado: el mínimo de jugadores del directorio en sus partidas (3 = los tres titulares)
    const v = side => Math.min(...st.games.map(g => (side ? g.vb : g.va) ?? 0));
    series.push({ k: 's', t: st.start, ev: 'Scrim', a: st.ka ? teamCanon(st.ka) : st.a, b: st.kb ? teamCanon(st.kb) : st.b, sa: st.sa, sb: st.sb, kn: st.known.map(Number), v: [v(0), v(1)],
      g: st.games.map(g => ({ t: g.t, m: g.map, mo: g.mode, a: g.a, b: g.b, sa: g.aWon ? 1 : 0, sb: g.aWon ? 0 : 1, na: g.na, nb: g.nb })) });
  }
  return series.sort((x, y) => y.t - x.t);
}

// Une los dos bloques: el principal entero y el otro multiplicado por lam.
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
    const fallbackMode = (tourney.sets.find(x => x.map === name) || {}).mode || '';
    const v = mapView(V.main, V.back, V.lam, name, fallbackMode), L = V.lam, mode = v.mode;
    const comp = s.comp || EMPTY;
    return send(res, 200, {
      src: V.src, ...v,
      // de dónde sale cada cosa (para enseñarlo en la app)
      parts: { comp: comp.maps?.[name]?.n || 0, compRaw: comp.maps?.[name]?.raw || 0, ranked: s.maps?.[name]?.n || 0, lam: L, scrims: comp.scrims || 0, tourneyGames: comp.tourneyGames || 0 },
      rank: s.rank, classes, total: (V.main.games || 0) + L * (V.back.games || 0),
      fm: s.fm || null, fmEval: (V.src === 'comp' ? s.fmEvalComp || s.fmEval : s.fmEval) || null, fmEvalRanked: s.fmEval || null,
      t: s.tourney.maps[name] || null, tm: s.tourney.modes[mode] || null, slot: s.tourney.slot || {}, slotMaps: s.tourney.slotMaps || 0,
      tinfo: { halfLife: s.tourney.halfLife, sets: s.tourney.sets, pages: s.tourney.pages, days: s.tourney.days, fetched: s.tourney.fetched },
    });
  }
  if (u.pathname === '/api/scrims') return send(res, 200, remote ? (remote.scrimSets || []) : scrimSets());
  if (u.pathname === '/api/brawlinfo') return send(res, 200, binfo);
  // Logos: de la carpeta local; si no están, se bajan una vez de la rama data (junto al snapshot) y se guardan
  if (u.pathname.startsWith('/logos/')) {
    const file = decodeURIComponent(u.pathname.slice(7)).replace(/[^A-Za-z0-9._-]/g, '_');
    const f = path.join(LOGOS, file);
    const type = /\.webp$/i.test(file) ? 'image/webp' : /\.svg$/i.test(file) ? 'image/svg+xml' : /\.jpe?g$/i.test(file) ? 'image/jpeg' : 'image/png';
    if (!fs.existsSync(f) && cfg.remote) {
      try {
        const r = await fetch(cfg.remote.replace(/snapshot\.json(\?.*)?$/, 'logos/' + encodeURIComponent(file)));
        if (r.ok) { fs.mkdirSync(LOGOS, { recursive: true }); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
      } catch { /* sin conexión: sin logo */ }
    }
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'max-age=86400' });
    return fs.createReadStream(f).pipe(res);
  }
  if (u.pathname === '/api/db') {
    if (!dbCache) dbCache = remote?.db || compDB();
    const mapIds = { ...(remote?.mapIds || {}) }; for (const b of [...battles, ...scrims]) if (b.mapId) mapIds[b.map] = b.mapId;
    const teams = (remote?.teams || TEAMS.map(t => ({ team: t.team, tier: t.tier }))).map(t => ({ ...t, team: teamCanon(t.team) }));
    const roster = {}; for (const t of TEAMS) roster[teamCanon(t.team).toLowerCase()] = t.players.map(p => p[0]);
    for (const t of remote?.teams || []) if (t.players) roster[teamCanon(t.team).toLowerCase()] = t.players;
    const ti = { ...(tinfo.t || {}) }; for (const t of Object.values(tinfo.t || {})) if (!ti[tKey(t.name)]) ti[tKey(t.name)] = t;
    return send(res, 200, { series: dbCache, mapIds, teams, teamInfo: ti, roster, generated: remote?.generated || Date.now() });
  }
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
  await fetchInfo(false);
  if (!cfg.token) status.lastError = 'Falta el secreto BS_TOKEN en GitHub';
  await cycle();
  await fetchTeamInfo(false);
  const s = computeStats();
  const { tourney: _t, ...stats } = s;
  const cutoff = Date.now() - cfg.tourneyDays * 864e5;
  const mapIds = {}; for (const b of [...battles, ...scrims]) if (b.mapId) mapIds[b.map] = b.mapId;
  const snap = { generated: Date.now(), brawlers, classes, rank: s.rank, stats, mapIds, scrimSets: scrimSets(), db: compDB(), info: binfo, teamInfo: tinfo, teams: TEAMS.map(t => ({ team: teamCanon(t.team), tier: t.tier, players: t.players.map(p => p[0]) })),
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
  fetchTourney(false).then(() => fetchTeamInfo(false)); fetchInfo(false);
  setInterval(() => { fetchTourney(false); fetchInfo(false); }, 6 * 36e5);
  if (cfg.token) { cycle(); timer = setInterval(cycle, cfg.every * 60e3); }
  else console.log('Falta la clave de la API: ponla en la app.');
});
