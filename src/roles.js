// Clase y línea preferida de cada brawler. Solo se usa para repartir líneas (medio / laterales)
// y colorear; las recomendaciones salen de las estadísticas. Un brawler que no esté aquí es "flex".
const RAW = `SHELLY dd s|COLT dd s|BULL tk s|BROCK sn s|RICO dd s|SPIKE dd m|BARLEY ar m|JESSIE ct s|NITA dd s|DYNAMIKE ar m|EL PRIMO tk s|MORTIS as s|CROW as s|POCO sp m|BO ct s|PIPER sn f|PAM sp m|TARA ct m|DARRYL tk s|PENNY ar s|FRANK tk m|GENE ct m|TICK ar m|LEON as s|ROSA tk s|CARL dd s|BIBI tk s|8-BIT dd m|SANDY ct m|BEA sn s|EMZ ct m|MR. P ct m|MAX sp m|JACKY tk s|GALE ct m|NANI sn s|SPROUT ar m|SURGE dd s|COLETTE dd s|AMBER ct m|LOU ct m|BYRON sp m|EDGAR as s|RUFFS sp m|STU as s|BELLE sn f|SQUEAK ct m|GROM ar m|BUZZ as s|GRIFF dd s|ASH tk s|MEG tk m|LOLA dd s|FANG as s|EVE dd m|JANET sn s|BONNIE sn s|OTIS ct m|SAM as s|GUS sp m|BUSTER tk m|CHESTER dd s|GRAY sp m|MANDY sn s|R-T dd s|WILLOW ct m|MAISIE sn s|HANK tk m|CORDELIUS as s|DOUG sp m|PEARL dd s|CHUCK ct s|CHARLIE ct m|MICO as s|KIT sp m|LARRY & LAWRIE ar m|MELODIE as s|ANGELO sn s|DRACO tk s|LILY as s|BERRY sp m|CLANCY dd s|MOE dd s|KENJI as s|SHADE as s|JUJU ar m|MEEPLE ct m|OLLIE tk s|LUMI dd m|FINX ct m|JAE-YONG sp m|KAZE as s|ALLI as s|TRUNK tk s|MINA dd s|ZIGGY ct m`;
export const ROLES = {};
for (const e of RAW.split('|')) { const p = e.trim().split(' '); const lane = p.pop(), c = p.pop(); ROLES[p.join(' ')] = { c, lane }; }
import { tr } from './i18n.js';
const CLS_N = { tk: ['Tanque', 'Tank'], as: ['Asesino', 'Assassin'], dd: ['Daño', 'Damage'], sn: ['Francotirador', 'Marksman'], ar: ['Lanzador', 'Thrower'], ct: ['Controlador', 'Controller'], sp: ['Apoyo', 'Support'], x: ['Otro', 'Other'] };
const CLS_C = { tk: '#e8892c', as: '#b05cff', dd: '#2fb7a3', sn: '#3f7cff', ar: '#7fbf3a', ct: '#e8538f', sp: '#d6b400', x: '#8a8fa8' };
// CLS[c] = [nombre en el idioma actual, color]
export const CLS = new Proxy({}, { get: (_, c) => (CLS_N[c] ? [tr(...CLS_N[c]), CLS_C[c]] : undefined) });
// Clase oficial (Liquipedia) de cada brawler: manda sobre la tabla de arriba y cubre brawlers nuevos.
// La línea de un brawler que no está en la tabla sale de su clase.
const LANE_BY_CLASS = { tk: 's', as: 's', dd: 's', sn: 'f', ar: 'm', ct: 'm', sp: 'm', x: 'f' };
let OFFICIAL = {};
export const setClasses = m => { OFFICIAL = m || {}; };
export const role = name => {
  const t = ROLES[name], c = OFFICIAL[name] || (t && t.c) || 'x';
  return { c, lane: t ? t.lane : LANE_BY_CLASS[c] };
};

const MODES = {
  gemGrab: ['Atrapagemas', 'Gem Grab'], brawlBall: ['Balón Brawl', 'Brawl Ball'], heist: ['Atraco', 'Heist'], bounty: ['Caza estelar', 'Bounty'], hotZone: ['Zona restringida', 'Hot Zone'], knockout: ['Noqueo', 'Knockout'],
};
export const modeName = m => (MODES[m] ? tr(...MODES[m]) : m);
const TIPS_ES = {
  gemGrab: ['El que lleva las gemas va en medio y es el más difícil de matar.', 'Con 10 o más gemas y ventaja, retroceded: la cuenta atrás gana sola.', 'Si el rival tiene un lanzador en medio, presionadlo por un lateral.'],
  brawlBall: ['No persigáis kills lejos del balón: el control del balón gana.', 'Guardad supers que rompen muros para abrir la portería.', 'Pasad el balón antes de morir, nunca lo perdáis solo.'],
  heist: ['Uno o dos presionan la caja fuerte, al menos uno defiende.', 'Juntad los supers sobre la caja: el daño en ráfaga es lo que gana.', 'Si el rival hace mucho daño a la caja, poned a un tanque a defender.'],
  bounty: ['El que tenga más estrellas juega a distancia y no se expone.', 'Con ventaja, no regaléis kills: el tiempo juega a vuestro favor.', 'Buscad kills a distancia, no cambios 1 por 1.'],
  hotZone: ['Daño en área en la zona y rotad juntos, nunca de uno en uno.', 'Los tanques disputan la zona; los demás la cubren.', 'No persigáis fuera de la zona.'],
  knockout: ['Sin reaparición: cada intercambio cuenta, jugad lento al principio.', 'Focus al de menos vida; el gas os empuja juntos al final.', 'Quien gane la línea abierta, que rote al centro.'],
};
const TIPS_EN = {
  gemGrab: ['The gem carrier plays mid and must be the hardest to kill.', 'With 10+ gems and the lead, back off: the countdown wins it.', 'If they run a thrower mid, pressure it from a side lane.'],
  brawlBall: ['Do not chase kills away from the ball: ball control wins.', 'Save wall-breaking supers to open the goal.', 'Pass the ball before dying, never lose it alone.'],
  heist: ['One or two pressure the safe, at least one defends.', 'Stack supers on the safe: burst damage wins.', 'If they deal big safe damage, put a tank on defence.'],
  bounty: ['Whoever has the most stars plays at range and stays safe.', 'When ahead, do not feed: time is on your side.', 'Look for ranged picks, not 1-for-1 trades.'],
  hotZone: ['Area damage on the zone and rotate together, never one by one.', 'Tanks contest the zone; the rest cover it.', 'Do not chase outside the zone.'],
  knockout: ['No respawns: every trade counts, play slow early.', 'Focus the lowest health; the gas pushes everyone together late.', 'Whoever wins the open lane rotates to the middle.'],
};
export const TIPS = new Proxy({}, { get: (_, m) => (tr(TIPS_ES, TIPS_EN))[m] });

export const img = id => `https://cdn.brawlify.com/brawlers/borderless/${id}.png`;
export const mapImg = id => `https://cdn.brawlify.com/maps/regular/${id}.png`;
