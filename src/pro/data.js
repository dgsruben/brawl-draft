// Capa de datos de la parte competitiva: filtros y agregados sobre las series (torneos de Liquipedia y scrims de la API oficial).
//
// Unidad de medida: la PARTIDA = un draft. En torneo, cada mapa de una serie es una partida (aunque se juegue al mejor de 3
// dentro del mapa, el draft es el mismo y gana quien gana el mapa). En scrims, cada partida amistosa es una partida.
//   pick rate  = partidas en las que se elige / partidas
//   ban rate   = partidas de torneo en las que se banea / partidas de torneo (las scrims no tienen bans)
//   presencia  = partidas en las que se elige o se banea / partidas
//   WR         = partidas ganadas con él / partidas en las que se elige

export const teamKey = n => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
const small = new Set(['of', 'the', 'and', 'de', 'la', 'el']);
export const titleCase = n => String(n || '').split(' ').map((w, i) => (i && small.has(w) ? w : w.length <= 3 && /^[a-z]+$/.test(w) && !/[aeiou]/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

export const MODES = { gemGrab: 'Gem Grab', brawlBall: 'Brawl Ball', heist: 'Heist', bounty: 'Bounty', hotZone: 'Hot Zone', knockout: 'Knockout', wipeout: 'Wipeout', basketBrawl: 'Basket Brawl', volleyBrawl: 'Volley Brawl' };
export const modeLabel = m => MODES[m] || m || '—';
export const MODE_COLOR = { gemGrab: '#a855f7', brawlBall: '#3b82f6', heist: '#ef4444', bounty: '#22d3ee', hotZone: '#f97316', knockout: '#eab308' };

export const PERIODS = [[7, '7D'], [30, '30D'], [90, '90D'], [365, '1Y'], [0, 'ALL']];
export const SOURCES = [['all', 'All'], ['o', 'Official'], ['x', 'Third-party'], ['s', 'Scrims']];

export function filterSeries(series, f) {
  const from = f.days ? Date.now() - f.days * 864e5 : 0;
  const tk = f.team ? teamKey(f.team) : null;
  return series.filter(s => s.t >= from
    && (f.src === 'all' || (f.src === 's' ? s.k === 's' : s.k === 't' && s.tier === f.src))
    && (!tk || (s.kn[0] && teamKey(s.a) === tk) || (s.kn[1] && teamKey(s.b) === tk)));
}

const inc = (o, k, n, w) => { const e = o[k] || (o[k] = [0, 0]); e[0] += n; e[1] += w; };
const compKey = ids => [...ids].sort((x, y) => x - y).join('-');

const drafted = g => g.a && g.a.length === 3 && g.b && g.b.length === 3 && g.a.every(Boolean) && g.b.every(Boolean);
export const hasDraft = drafted;

// Recorre cada partida con draft (los 3 brawlers de cada lado), con los dos lados ya resueltos.
// all: también los mapas de torneo con resultado pero sin draft escrito en Liquipedia.
export function eachGame(series, fn, { map, mode, all } = {}) {
  for (const s of series) for (const g of s.g) {
    if (map && g.m !== map) continue;
    if (mode && g.mo !== mode) continue;
    if (!all && !drafted(g)) continue;
    if (all && g.sa === g.sb) continue;
    fn(s, g, g.sa > g.sb ? 0 : g.sb > g.sa ? 1 : -1);
  }
}

// Agregados de un conjunto de series.
//   games / tGames → partidas con draft (denominador de pick, ban y WR de brawlers)
//   rGames         → todas las partidas con resultado (récord de equipos y mapas)
export function aggregate(series, opt = {}) {
  const B = {}, Mp = {}, T = {}, C = {};
  let games = 0, tGames = 0, rGames = 0;
  const bro = id => B[id] || (B[id] = { id, p: 0, w: 0, ban: 0, gban: 0, maps: {}, modes: {}, teams: {}, mates: {}, vs: {}, last: 0 });
  const mp = (m, mo) => Mp[m] || (Mp[m] = { name: m, mode: mo, games: 0, tGames: 0, rGames: 0, series: new Set(), br: {}, comps: {}, fp: [0, 0], side: [0, 0], last: 0, pickBy: [0, 0, 0], teams: {} });
  const tm = (s, side) => {
    if (!s.kn[side]) return null;
    const raw = side ? s.b : s.a, k = teamKey(raw);
    return T[k] || (T[k] = { key: k, raw, series: 0, sw: 0, sl: 0, games: 0, gw: 0, dGames: 0, maps: {}, modes: {}, br: {}, bans: {}, bannedVs: {}, gbans: {}, opp: {}, comps: {}, last: 0, mapPick: {}, t: 0, s: 0 });
  };
  const seenSeries = new Set();
  eachGame(series, (s, g, win) => {
    const tour = s.k === 't', d = drafted(g);
    rGames++;
    if (d) { games++; if (tour) tGames++; }
    const M = mp(g.m, g.mo); M.rGames++; if (d) { M.games++; if (tour) M.tGames++; } M.series.add(s); if (s.t > M.last) M.last = s.t;
    if (!M.mode && g.mo) M.mode = g.mo;
    if (win >= 0) M.side[win]++;
    if (g.fp && win >= 0) { M.fp[1]++; if (g.fp - 1 === win) M.fp[0]++; }
    if (tour && g.pk != null && g.pk >= 0) M.pickBy[g.pk]++;
    const teams = [tm(s, 0), tm(s, 1)];
    if (!seenSeries.has(s)) {
      seenSeries.add(s);
      teams.forEach((t, i) => {
        if (!t) return;
        t.series++; if (tour) t.t++; else t.s++;
        const won = i ? s.sb > s.sa : s.sa > s.sb, lost = i ? s.sa > s.sb : s.sb > s.sa;
        if (won) t.sw++; if (lost) t.sl++;
        if (s.t > t.last) t.last = s.t;
        const o = teams[1 - i]; if (o) inc(t.opp, o.key, 1, won ? 1 : 0);
        for (const id of (s.gb && s.gb[i]) || []) { inc(t.gbans, id, 1, 0); bro(id).gban++; }
      });
    }
    [[g.a, g.ba, 0], [g.b, g.bb, 1]].forEach(([ids, bans, side]) => {
      const won = win === side ? 1 : 0, t = teams[side];
      if (t) {
        t.games++; t.gw += won; inc(t.maps, g.m, 1, won); inc(t.modes, g.mo, 1, won); inc(M.teams, t.key, 1, won);
        if (tour && g.pk === side + 1) inc(t.mapPick, g.m, 1, won);
      }
      if (!d) return;
      const ck = compKey(ids);
      inc(M.comps, ck, 1, won);
      const c = C[ck] || (C[ck] = { key: ck, ids: [...ids].sort((x, y) => x - y), p: 0, w: 0, maps: {}, teams: {} });
      c.p++; c.w += won; inc(c.maps, g.m, 1, won); if (t) inc(c.teams, t.key, 1, won);
      if (t) {
        t.dGames++; inc(t.comps, ck, 1, won);
        for (const id of bans || []) inc(t.bans, id, 1, 0);
        for (const id of (side ? g.ba : g.bb) || []) inc(t.bannedVs, id, 1, 0);
      }
      for (const id of ids) {
        const b = bro(id); b.p++; b.w += won; if (s.t > b.last) b.last = s.t;
        inc(b.maps, g.m, 1, won); inc(b.modes, g.mo, 1, won);
        if (t) { inc(b.teams, t.key, 1, won); inc(t.br, id, 1, won); }
        for (const o of ids) if (o !== id) inc(b.mates, o, 1, won);
        for (const o of side ? g.a : g.b) inc(b.vs, o, 1, won);
        const e = M.br[id] || (M.br[id] = { p: 0, w: 0, b: 0 }); e.p++; e.w += won;
      }
      for (const id of bans || []) { bro(id).ban++; const e = M.br[id] || (M.br[id] = { p: 0, w: 0, b: 0 }); e.b++; }
    });
  }, { ...opt, all: true });
  return { B, Mp, T, C, games, tGames, rGames, series: seenSeries.size };
}

// Parejas (sinergias) y enfrentamientos (counters) en un ámbito: cada par una sola vez.
//   pairs[a-b] = [partidas juntos, victorias]; vs[a>b] = [partidas a contra b, victorias de a]
export function duo(B, min = 3) {
  const pairs = [], vs = [];
  for (const b of Object.values(B)) {
    for (const [o, e] of Object.entries(b.mates)) if (b.id < +o && e[0] >= min) pairs.push({ key: b.id + '-' + o, a: b.id, b: +o, n: e[0], w: e[1] });
    for (const [o, e] of Object.entries(b.vs)) if (e[0] >= min) vs.push({ key: b.id + '>' + o, a: b.id, b: +o, n: e[0], w: e[1] });
  }
  return { pairs, vs };
}
// WR ajustado a la muestra: tira hacia el 50 % cuando hay pocas partidas (para ordenar sin que 3-0 gane a 40-20)
export const adj = (w, n, k = 10) => (w + k / 2) / (n + k);

export const wr = e => (e && e[0] ? e[1] / e[0] : 0);
export const top = (o, n, min = 0) => Object.entries(o).filter(([, e]) => e[0] >= min).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]).slice(0, n);

// Series en las que juega un equipo, con ese equipo siempre a la izquierda
export function teamSeries(series, key) {
  return series.filter(s => (s.kn[0] && teamKey(s.a) === key) || (s.kn[1] && teamKey(s.b) === key)).map(s => (teamKey(s.a) === key ? s : flip(s)));
}
export function flip(s) {
  return { ...s, a: s.b, b: s.a, sa: s.sb, sb: s.sa, kn: [s.kn[1], s.kn[0]], v: s.v ? [s.v[1], s.v[0]] : s.v, gb: s.gb ? [s.gb[1], s.gb[0]] : s.gb,
    g: s.g.map(g => ({ ...g, a: g.b, b: g.a, ba: g.bb, bb: g.ba, sa: g.sb, sb: g.sa, na: g.nb, nb: g.na, fp: g.fp ? 3 - g.fp : 0, pk: g.pk > 0 ? 3 - g.pk : g.pk })) };
}
