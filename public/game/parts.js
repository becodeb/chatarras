// Parts catalog for "Choque de Chatarras".
// Shared by the Node server and the browser: no DOM, no dependencies.
//
// Part stats (all optional, read by sim.js and draw.js):
//   body:   hp, w, len, spd, low, tall, roof (roof-weapon damage multiplier), frontResist
//   wheels: speed, push, w, high (flippable), noFlip (never flipped), hop (skips the first Pala)
//   weapon: dmg, cd, reach, minRange, range, kb, grab, flip, flipDmg, vsShield, hp, w,
//           top (roof weapon: hits the body directly), kite (preferred gap), hold (stop advancing)
//   passive: pull / blow / thorn / bounce / turbo / spring / wallImmune / charge / hpBonus

export const SLOTS = ['cuerpo', 'ruedas', 'frenteArriba', 'frenteAbajo', 'techo', 'atras'];

export const SLOT_LABELS = {
  cuerpo: 'Cuerpo',
  ruedas: 'Ruedas',
  frenteArriba: 'Frente arriba',
  frenteAbajo: 'Frente abajo',
  techo: 'Techo',
  atras: 'Atrás',
};

// Slots that start locked: number of bot wins needed to open them.
export const SLOT_UNLOCK_WINS = { techo: 2, atras: 4 };

export const COSMETIC_SLOTS = {
  pintura: {
    name: 'Pintura',
    options: [
      { id: 'amarillo', name: 'Amarillo', color: '#FFC53D' },
      { id: 'azul', name: 'Azul', color: '#3E7BFA' },
      { id: 'verde', name: 'Verde', color: '#30A46C' },
      { id: 'rosa', name: 'Rosa', color: '#E93D82' },
      { id: 'violeta', name: 'Violeta', color: '#8E4EC6' },
      { id: 'naranja', name: 'Naranja', color: '#F76B15' },
      { id: 'turquesa', name: 'Turquesa', color: '#12A594' },
      { id: 'rojo', name: 'Rojo', color: '#E5484D' },
    ],
  },
  calcomania: {
    name: 'Calcomanía',
    options: [
      { id: 'rayo', name: 'Rayo' },
      { id: 'estrella', name: 'Estrella' },
      { id: 'corazon', name: 'Corazón' },
      { id: 'llama', name: 'Llama' },
      { id: 'flor', name: 'Flor' },
      { id: 'ojo', name: 'Ojo' },
    ],
  },
  antena: {
    name: 'Antena',
    options: [
      { id: 'antena', name: 'Antena' },
      { id: 'banderin', name: 'Banderín' },
      { id: 'cuadros', name: 'Cuadros' },
      { id: 'pirata', name: 'Pirata' },
      { id: 'lazo', name: 'Lazo' },
      { id: 'ojitos', name: 'Ojitos' },
    ],
  },
  piloto: {
    name: 'Piloto',
    options: [
      { id: 'contento', name: 'Contento' },
      { id: 'enojado', name: 'Enojado' },
      { id: 'ciclope', name: 'Cíclope' },
      { id: 'robot', name: 'Robot' },
      { id: 'dormilon', name: 'Dormilón' },
    ],
  },
};

export const COSMETIC_KEYS = ['pintura', 'calcomania', 'antena', 'piloto'];

function P(id, slot, name, desc, stats) {
  return [id, { id, slot, name, desc, ...stats }];
}

export const PARTS = Object.fromEntries([
  // ---- cuerpo
  P('caja', 'cuerpo', 'Caja', 'Un poco de todo', { hp: 34, w: 4, len: 22 }),
  P('bolido', 'cuerpo', 'Bólido', 'Rápido, poca vida', { hp: 20, w: 2, len: 24, spd: 3, low: true }),
  P('tanque', 'cuerpo', 'Tanque', 'Mucha vida, lento', { hp: 56, w: 9, len: 24 }),
  P('torre', 'cuerpo', 'Torre', 'El techo pega más', { hp: 32, w: 5, len: 20, tall: true, roof: 1.5 }),
  P('huevo', 'cuerpo', 'Huevo', 'Los golpes rebotan', { hp: 36, w: 4, len: 22, frontResist: 0.7 }),
  // ---- ruedas
  P('chicas', 'ruedas', 'Chicas', 'Rápidas, empujan poco', { speed: 15, push: 1, w: 1 }),
  P('grandes', 'ruedas', 'Grandes', 'Empujan más', { speed: 12, push: 2.2, w: 2, high: true }),
  P('orugas', 'ruedas', 'Orugas', 'Empujan y no vuelcan', { speed: 10, push: 5, w: 4, noFlip: true }),
  P('patas', 'ruedas', 'Patas', 'Saltan la Pala', { speed: 11, push: 2.5, w: 2, high: true, hop: true }),
  P('monociclo', 'ruedas', 'Monociclo', 'Rapidísimo, se cae', { speed: 19, push: 0.5, w: 1, high: true }),
  // ---- frente arriba
  P('sierra', 'frenteArriba', 'Sierra', 'Corta muy rápido', { dmg: 2, cd: 0.5, hp: 8, w: 1.5 }),
  P('guante', 'frenteArriba', 'Guante', 'Pega y lo aleja', { dmg: 3, cd: 0.9, kb: 6, hp: 8, w: 2 }),
  P('taladro', 'frenteArriba', 'Taladro', 'Rompe Escudos', { dmg: 6, cd: 1.2, hp: 10, w: 3.5, vsShield: 2 }),
  P('lanza', 'frenteArriba', 'Lanza', 'Pega de lejos', { dmg: 5, cd: 1.1, reach: 13, hold: 10, hp: 7, w: 2.5 }),
  P('pinza', 'frenteArriba', 'Pinza', 'Lo agarra', { dmg: 1.5, cd: 3.2, grab: 1.5, hp: 9, w: 3 }),
  P('soplador', 'frenteArriba', 'Soplador', 'Sopla y lo aleja', { blow: 9, blowRange: 20, kite: 14, hp: 7, w: 2 }),
  // ---- frente abajo
  P('pala', 'frenteAbajo', 'Pala', 'Lo da vuelta', { dmg: 2, cd: 3.2, flip: 1.5, flipDmg: 4, hp: 12, w: 3 }),
  P('escudo', 'frenteAbajo', 'Escudo', 'Frena los golpes', { hp: 22, w: 3, shield: true }),
  P('pinchos', 'frenteAbajo', 'Pinchos', 'Pinchan al empujar', { thorn: 1.2, hp: 14, w: 3.5 }),
  P('iman', 'frenteAbajo', 'Imán', 'Lo atrae', { pull: 7, pullRange: 24, hp: 10, w: 2.5 }),
  P('paragolpes', 'frenteAbajo', 'Paragolpes', 'Lo rebota lejos', { bounce: 13, cd: 2.6, dmg: 1, hp: 12, w: 2.5 }),
  // ---- techo
  P('martillo', 'techo', 'Martillo', '¡Pum! Muy lento', { dmg: 10, cd: 2.8, reach: 3, top: true, w: 5 }),
  P('cohete', 'techo', 'Cohete', 'Dispara de lejos', { dmg: 4, cd: 2, range: 32, minRange: 6, kite: 24, top: true, w: 3 }),
  P('canon', 'techo', 'Cañón', 'Bolazos que empujan', { dmg: 2.5, cd: 2.4, range: 26, minRange: 5, kb: 10, kite: 20, top: true, w: 3.5 }),
  P('helice', 'techo', 'Hélice', 'Zumba y raspa', { dmg: 1, cd: 0.35, reach: 8, top: true, w: -2 }),
  // ---- atrás
  P('turbo', 'atras', 'Turbo', 'Arranca embistiendo', { turbo: 1.5, ramDmg: 5, ramKb: 9, w: 2 }),
  P('cajaExtra', 'atras', 'Caja extra', 'Más vida', { hpBonus: 14, w: 4 }),
  P('cola', 'atras', 'Cola de pinchos', 'Las paredes no duelen', { wallImmune: true, w: 1.5 }),
  P('resorte', 'atras', 'Resorte', 'Rebota en la pared', { spring: 7, cd: 3.5, w: 2 }),
  P('bateria', 'atras', 'Batería', 'SÚPER más rápido', { charge: 1.6, w: 1.5 }),
  // ---- empty
  P('nada', '*', 'Nada', 'Vacío', { w: 0 }),
]);

// Fallbacks used when cuerpo / ruedas are 'nada' (a bare plank on skids).
export const BARE_BODY = { id: 'nada', slot: 'cuerpo', hp: 14, w: 1, len: 20 };
export const BARE_WHEELS = { id: 'nada', slot: 'ruedas', speed: 6, push: 0.8, w: 0 };

export const STARTER_UNLOCKED = ['caja', 'bolido', 'chicas', 'sierra', 'guante', 'escudo', 'nada'];

export const BOX_ORDER = Object.keys(PARTS).filter((id) => id !== 'nada');

/** Part ids that fit a slot, `nada` included only for the optional slots. */
export function slotOptions(slot) {
  const ids = Object.values(PARTS).filter((p) => p.slot === slot).map((p) => p.id);
  return slot === 'cuerpo' || slot === 'ruedas' ? ids : [...ids, 'nada'];
}

export function defaultConfig() {
  return { cuerpo: 'caja', ruedas: 'chicas', frenteArriba: 'sierra', frenteAbajo: 'escudo', techo: 'nada', atras: 'nada' };
}

export function defaultLook() {
  return { pintura: 'amarillo', calcomania: 'rayo', antena: 'antena', piloto: 'contento' };
}

/** True when cfg only uses known parts in the right slots and all of them are unlocked. */
export function isValidConfig(cfg, unlocked = null) {
  if (!cfg || typeof cfg !== 'object') return false;
  const open = unlocked ? new Set(unlocked) : null;
  for (const slot of SLOTS) {
    const id = cfg[slot];
    if (typeof id !== 'string') return false;
    if (!slotOptions(slot).includes(id)) return false;
    if (open && id !== 'nada' && !open.has(id)) return false;
  }
  return true;
}

export function isValidLook(look) {
  if (!look || typeof look !== 'object') return false;
  return COSMETIC_KEYS.every((k) => COSMETIC_SLOTS[k].options.some((o) => o.id === look[k]));
}

// ---------------------------------------------------------------- bots

function cfgOf(cuerpo, ruedas, frenteArriba, frenteAbajo, techo, atras, extra = {}) {
  return { cuerpo, ruedas, frenteArriba, frenteAbajo, techo, atras, ...extra };
}

export const BOTS = [
  {
    id: 'tostadora',
    name: 'Tostadora',
    cfg: cfgOf('caja', 'chicas', 'sierra', 'nada', 'nada', 'nada'),
    look: { pintura: 'naranja', calcomania: 'llama', antena: 'antena', piloto: 'contento' },
    hint: 'Es chiquita y corta rápido',
  },
  {
    id: 'gelatina',
    name: 'Gelatina',
    cfg: cfgOf('huevo', 'chicas', 'guante', 'escudo', 'nada', 'nada'),
    look: { pintura: 'verde', calcomania: 'ojo', antena: 'ojitos', piloto: 'dormilon' },
    hint: 'Tiene Escudo: aguanta mucho',
  },
  {
    id: 'pulpo',
    name: 'Pulpo',
    cfg: cfgOf('huevo', 'patas', 'lanza', 'escudo', 'nada', 'nada'),
    look: { pintura: 'violeta', calcomania: 'ojo', antena: 'lazo', piloto: 'ciclope' },
    hint: 'La Lanza pega de lejos',
  },
  {
    id: 'tornillo',
    name: 'Señora Tornillo',
    cfg: cfgOf('huevo', 'orugas', 'guante', 'escudo', 'nada', 'nada'),
    look: { pintura: 'turquesa', calcomania: 'flor', antena: 'banderin', piloto: 'enojado' },
    hint: 'Empuja contra las paredes',
  },
  {
    id: 'repollo',
    name: 'Capitán Repollo',
    cfg: cfgOf('huevo', 'patas', 'taladro', 'pala', 'helice', 'cajaExtra'),
    look: { pintura: 'verde', calcomania: 'estrella', antena: 'pirata', piloto: 'robot' },
    hint: 'La Pala da vuelta a los altos',
  },
  {
    id: 'volcan',
    name: 'Volcán',
    cfg: cfgOf('tanque', 'orugas', 'taladro', 'escudo', 'martillo', 'nada'),
    look: { pintura: 'rojo', calcomania: 'llama', antena: 'cuadros', piloto: 'enojado' },
    hint: 'Martillazos y mucha vida',
  },
  {
    id: 'chatarron',
    name: 'Chatarrón',
    big: true,
    cfg: cfgOf('tanque', 'orugas', 'taladro', 'pinchos', 'martillo', 'cajaExtra', { hpBonus: 14 }),
    look: { pintura: 'violeta', calcomania: 'rayo', antena: 'pirata', piloto: 'enojado', big: true },
    hint: 'El jefe: ¡grande y duro!',
  },
];

// ---------------------------------------------------------------- endless generated bots

function seededRng(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GEN_BODIES = ['caja', 'huevo', 'tanque', 'torre'];
const GEN_WHEELS = ['grandes', 'orugas', 'patas', 'chicas'];
const GEN_TOP = ['sierra', 'guante', 'taladro', 'lanza'];
const GEN_BOTTOM = ['escudo', 'pala', 'pinchos', 'paragolpes'];
const GEN_ROOF = ['martillo', 'cohete', 'canon', 'helice'];
const GEN_BACK = ['cajaExtra', 'turbo', 'cola', 'resorte'];
const GEN_LOOKS = {
  pintura: ['naranja', 'verde', 'violeta', 'turquesa', 'rojo'],
  calcomania: ['llama', 'ojo', 'flor', 'estrella', 'rayo'],
  antena: ['antena', 'ojitos', 'lazo', 'banderin', 'cuadros', 'pirata'],
  piloto: ['contento', 'dormilon', 'ciclope', 'enojado', 'robot'],
};

/**
 * "Robot sorpresa N" (N >= 1): a random but valid build, seeded by team + N, tougher as N grows.
 * Difficulty comes from the number of filled slots, a heavier body and extra HP, and earlier SÚPER times.
 * Returns the same shape as a BOTS entry plus `supers` (seconds of fight time for its scripted SÚPER).
 */
export function generateBot(seed, n) {
  n = Math.max(1, Math.floor(n));
  const rnd = seededRng(`${seed}#${n}`);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  // Body weight grows with N: from the plain boxes toward the tank.
  const body = n >= 4 && rnd() < 0.7 ? 'tanque' : pick(GEN_BODIES);
  const filled = Math.min(5, 2 + Math.floor(n / 2)); // weapon/back slots in use
  const optional = ['frenteAbajo', 'techo', 'atras'];
  const order = optional.map((s) => [rnd(), s]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const open = new Set(order.slice(0, Math.max(1, filled - 1)));
  const cfg = {
    cuerpo: body,
    ruedas: n >= 3 && rnd() < 0.5 ? 'orugas' : pick(GEN_WHEELS),
    frenteArriba: pick(GEN_TOP),
    frenteAbajo: open.has('frenteAbajo') ? pick(GEN_BOTTOM) : 'nada',
    techo: open.has('techo') ? pick(GEN_ROOF) : 'nada',
    atras: open.has('atras') ? pick(GEN_BACK) : 'nada',
  };
  if (n >= 6 && cfg.techo === 'nada') cfg.techo = pick(GEN_ROOF);
  cfg.hpBonus = Math.min(36, n * 3);
  const look = {};
  for (const k of COSMETIC_KEYS) look[k] = pick(GEN_LOOKS[k]);
  // Scripted SÚPER: earlier and more of them as N grows (two is the maximum).
  const first = Math.max(5, 14 - n);
  const supers = n >= 3 ? [first, first + 10] : [first + 4];
  return {
    id: `sorpresa${n}`,
    name: `Robot sorpresa ${n}`,
    n,
    cfg,
    look,
    supers,
    hint: n < 3 ? 'Salió de una caja sorpresa' : 'Cada vez más duro',
  };
}

/** The bot behind ladder index `i`: the 7 fixed ones, then endless surprises for a given team. */
export function botAt(i, teamId) {
  return i < BOTS.length ? BOTS[i] : generateBot(teamId || 'x', i - BOTS.length + 1);
}
