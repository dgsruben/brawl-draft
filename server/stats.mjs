// Estadísticas con peso por mapa, modo y global (compartido por el bot y las pruebas).
// Estadísticas de un conjunto de partidas con peso: [victorias ponderadas, partidas ponderadas] por brawler,
// pareja y tipo de compo, en global, por modo y por mapa.
export function buildStats(games, isPro, cls = {}) {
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


// Une dos bloques: el principal entero y el otro multiplicado por lam.
export const EMPTY = { games: 0, pro: 0, global: {}, modes: {}, maps: {}, vs: {}, syn: {}, archMode: {} };
export function mergeCounts(a = {}, b = {}, lam) {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k], len = Math.max(x?.length || 0, y?.length || 0);
    out[k] = Array.from({ length: len }, (_, i) => (x?.[i] || 0) + lam * (y?.[i] || 0));
  }
  return out;
}
// Lo que el modelo de la app necesita de un mapa (sin los datos de torneo, que van aparte)
export function mapView(main, back, lam, name, fallbackMode = '') {
  const E = { n: 0, nPro: 0, b: {}, bPro: {}, syn: {}, vs: {}, arch: {} };
  const mm = main.maps?.[name] || E, mb = back.maps?.[name] || E;
  const mode = mm.mode || mb.mode || fallbackMode;
  const mg = (a, b) => mergeCounts(a, b, lam);
  return {
    map: name, mode, games: (mm.n || 0) + lam * (mb.n || 0), gamesPro: (mm.nPro || 0) + lam * (mb.nPro || 0),
    b: mg(mm.b, mb.b), bPro: mg(mm.bPro, mb.bPro), modeB: mg(main.modes?.[mode], back.modes?.[mode]), globalB: mg(main.global, back.global),
    vs: mg(main.vs, back.vs), syn: mg(main.syn, back.syn), synM: mg(mm.syn, mb.syn), vsM: mg(mm.vs, mb.vs),
    arch: mg(mm.arch, mb.arch), archMode: mg(main.archMode?.[mode], back.archMode?.[mode]),
    total: (main.games || 0) + lam * (back.games || 0),
  };
}
