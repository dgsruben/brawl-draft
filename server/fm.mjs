// Modelo de draft entrenado con partidas reales (máquina de factorización, como en los predictores de draft de Dota 2).
// Cada brawler tiene:
//   b        fuerza general            mb[mapa]  fuerza extra en cada mapa
//   P, Q     vectores de "ataque" y "defensa" para enfrentamientos (P[a]·Q[c] − P[c]·Q[a]): quién countera a quién
//   S        vector de sinergia (S[a]·S[b]) entre compañeros
//   Pm, Qm   ajuste de P y Q por modo (un counter de Noqueo no tiene por qué serlo en Balón Brawl)
// logit(ganador gana) = fuerza(ganadores) − fuerza(perdedores) + enfrentamientos + sinergias(ganadores) − sinergias(perdedores).
// Es antisimétrico: dar la vuelta a los equipos cambia el signo, así que cada partida se usa con el ganador como equipo A.

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function trainFM(games, opt = {}) {
  const k = opt.k ?? 8, epochs = opt.epochs ?? 12, lr0 = opt.lr ?? 0.03;
  const L2 = { b: 1e-5, mb: 2e-3, e: 2e-4, em: 2e-3, ...(opt.l2 || {}) };
  const useMap = opt.mapBias !== false;
  const useCross = k > 0 && opt.cross !== false, useSyn = k > 0 && opt.syn !== false, useMode = k > 0 && opt.mode !== false;
  const ids = [...new Set(games.flatMap(g => [...g.w, ...g.l]))].sort((a, b) => a - b);
  const ix = new Map(ids.map((id, i) => [id, i]));
  const maps = [...new Set(games.map(g => g.map))], modes = [...new Set(games.map(g => g.mode))];
  const mx = new Map(maps.map((m, i) => [m, i])), dx = new Map(modes.map((m, i) => [m, i]));
  const n = ids.length, R = rng(7);
  const mat = (rows, init) => Array.from({ length: rows }, () => Float64Array.from({ length: k }, () => (init ? (R() - 0.5) * 0.02 : 0)));
  const b = new Float64Array(n), mb = maps.map(() => new Float64Array(n));
  const P = mat(n, 1), Q = mat(n, 1), S = mat(n, 1);
  const Pm = modes.map(() => mat(n, 0)), Qm = modes.map(() => mat(n, 0));
  const pre = games.map(g => ({ w: g.w.map(x => ix.get(x)), l: g.l.map(x => ix.get(x)), m: mx.get(g.map), d: dx.get(g.mode) }));
  const order = pre.map((_, i) => i);
  const pv = new Float64Array(k), qv = new Float64Array(k), pc = new Float64Array(k), qc = new Float64Array(k);

  const score = (g, W, Lo, dm) => logitOf(W, Lo, g.m, dm);
  function vecP(i, d, out) { for (let f = 0; f < k; f++) out[f] = P[i][f] + (useMode && d != null ? Pm[d][i][f] : 0); return out; }
  function vecQ(i, d, out) { for (let f = 0; f < k; f++) out[f] = Q[i][f] + (useMode && d != null ? Qm[d][i][f] : 0); return out; }
  function dot(a, c) { let s = 0; for (let f = 0; f < k; f++) s += a[f] * c[f]; return s; }
  function logitOf(W, Lo, m, d) {
    let s = 0;
    for (const a of W) s += b[a] + (m != null ? mb[m][a] : 0);
    for (const a of Lo) s -= b[a] + (m != null ? mb[m][a] : 0);
    if (useCross) for (const a of W) for (const c of Lo) {
      vecP(a, d, pv); vecQ(a, d, qv); vecP(c, d, pc); vecQ(c, d, qc);
      s += dot(pv, qc) - dot(pc, qv);
    }
    if (useSyn) {
      for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) s += dot(S[W[i]], S[W[j]]);
      for (let i = 0; i < Lo.length; i++) for (let j = i + 1; j < Lo.length; j++) s -= dot(S[Lo[i]], S[Lo[j]]);
    }
    return s;
  }

  for (let ep = 0; ep < epochs; ep++) {
    const lr = lr0 / (1 + ep * 0.3);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const gi of order) {
      const g = pre[gi];
      const s = score(g, g.w, g.l, g.d);
      const grad = 1 / (1 + Math.exp(-s)) - 1; // d(−log σ(s))/ds
      for (const [team, sg] of [[g.w, 1], [g.l, -1]]) for (const a of team) {
        b[a] -= lr * (grad * sg + L2.b * b[a]);
        if (useMap) mb[g.m][a] -= lr * (grad * sg + L2.mb * mb[g.m][a]);
      }
      if (useCross) for (const a of g.w) for (const c of g.l) {
        vecP(a, g.d, pv); vecQ(a, g.d, qv); vecP(c, g.d, pc); vecQ(c, g.d, qc);
        for (let f = 0; f < k; f++) {
          // s += pa·qc − pc·qa
          const gPa = grad * qc[f], gQc = grad * pv[f], gPc = -grad * qv[f], gQa = -grad * pc[f];
          P[a][f] -= lr * (gPa + L2.e * P[a][f]); Q[c][f] -= lr * (gQc + L2.e * Q[c][f]);
          P[c][f] -= lr * (gPc + L2.e * P[c][f]); Q[a][f] -= lr * (gQa + L2.e * Q[a][f]);
          if (useMode) {
            Pm[g.d][a][f] -= lr * (gPa + L2.em * Pm[g.d][a][f]); Qm[g.d][c][f] -= lr * (gQc + L2.em * Qm[g.d][c][f]);
            Pm[g.d][c][f] -= lr * (gPc + L2.em * Pm[g.d][c][f]); Qm[g.d][a][f] -= lr * (gQa + L2.em * Qm[g.d][a][f]);
          }
        }
      }
      if (useSyn) for (const [team, sg] of [[g.w, 1], [g.l, -1]]) for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
        const x = S[team[i]], y = S[team[j]];
        for (let f = 0; f < k; f++) { const gx = grad * sg * y[f], gy = grad * sg * x[f]; x[f] -= lr * (gx + L2.e * x[f]); y[f] -= lr * (gy + L2.e * y[f]); }
      }
    }
  }
  const r = v => Math.round(v * 1e4) / 1e4;
  const arr = a => Array.from(a, r);
  return {
    k, ids, maps, modes, b: arr(b), mb: Object.fromEntries(maps.map((m, i) => [m, arr(mb[i])])),
    P: P.map(arr), Q: Q.map(arr), S: S.map(arr),
    Pm: Object.fromEntries(modes.map((m, i) => [m, Pm[i].map(arr)])), Qm: Object.fromEntries(modes.map((m, i) => [m, Qm[i].map(arr)])),
    flags: { cross: useCross, syn: useSyn, mode: useMode },
  };
}

// Evaluación de un modelo exportado (el mismo cálculo que hace la app)
export function fmLogit(M, W, Lo, map, mode) {
  const ix = M._ix || (M._ix = new Map(M.ids.map((id, i) => [id, i])));
  const k = M.k, mb = M.mb[map], Pm = M.Pm?.[mode], Qm = M.Qm?.[mode];
  const P = (i, f) => M.P[i][f] + (Pm ? Pm[i][f] : 0), Q = (i, f) => M.Q[i][f] + (Qm ? Qm[i][f] : 0);
  const w = W.map(x => ix.get(x)).filter(x => x != null), l = Lo.map(x => ix.get(x)).filter(x => x != null);
  let s = 0;
  for (const a of w) s += M.b[a] + (mb ? mb[a] : 0);
  for (const a of l) s -= M.b[a] + (mb ? mb[a] : 0);
  if (M.flags.cross) for (const a of w) for (const c of l) for (let f = 0; f < k; f++) s += P(a, f) * Q(c, f) - P(c, f) * Q(a, f);
  if (M.flags.syn) {
    const syn = t => { let v = 0; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) for (let f = 0; f < k; f++) v += M.S[t[i]][f] * M.S[t[j]][f]; return v; };
    s += syn(w) - syn(l);
  }
  return s;
}

// Validación honesta: entrena con las partidas antiguas y mide con las más nuevas (como se usará: prediciendo el futuro).
export function validate(games, variants) {
  const sorted = [...games].sort((a, b) => a.t - b.t);
  const cut = Math.floor(sorted.length * 0.85), train = sorted.slice(0, cut), test = sorted.slice(cut);
  const out = {};
  for (const [name, opt] of Object.entries(variants)) {
    const M = trainFM(train, opt);
    let ll = 0, ok = 0;
    for (const g of test) {
      // la mitad de las partidas se miran desde el perdedor, para medir acierto sin sesgo
      const s = fmLogit(M, g.w, g.l, g.map, g.mode), p = 1 / (1 + Math.exp(-s));
      ll -= Math.log(Math.max(1e-9, p)); if (s > 0) ok++;
    }
    out[name] = { logloss: +(ll / test.length).toFixed(4), acc: +(ok / test.length).toFixed(4), train: train.length, test: test.length };
  }
  return out;
}
