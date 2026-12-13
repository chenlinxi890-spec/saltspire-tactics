// Saltspire Tactics — static data: board geometry, terrain, unit classes and the
// three missions of the campaign. Everything the rules and the renderer agree on
// lives here so a balance tweak is a one-line change.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 66;
export const BOARD_X = 24;
export const BOARD_Y = 96;
export const VIEW_W = 1280;
export const VIEW_H = 800;

// Terrain keyed by the character used in the mission maps below.
// cost: movement points to enter (Infinity = impassable). cover: hit-chance
// penalty for a defender standing here. high: +1 range and +15 hit from here.
export const TERRAIN = {
  '.': { name: 'Causeway stone', cost: 1, cover: 0, blocksSight: false },
  'B': { name: 'Old bridge', cost: 1, cover: 0, blocksSight: false },
  '~': { name: 'Shallow water', cost: 2, cover: 0, blocksSight: false },
  'R': { name: 'Reed bed', cost: 1, cover: 20, blocksSight: false },
  '^': { name: 'Spire rock', cost: 2, cover: 10, blocksSight: false, high: true },
  '#': { name: 'Broken spire', cost: Infinity, cover: 0, blocksSight: true },
  'S': { name: 'Tide shrine', cost: 1, cover: 10, blocksSight: false, shrine: true },
};

// Unit classes. speed decides the initiative queue (higher acts first).
// range is [min, max] in Manhattan tiles. ability is the class skill,
// usable once, then on cooldown for `cooldown` of that unit's activations.
export const CLASSES = {
  warden: {
    label: 'Warden', glyph: 'W', hp: 32, move: 4, range: [1, 1], damage: 9,
    armor: 2, speed: 5, evade: 0, color: '#e8b34b', dark: '#8a6420',
    ability: { id: 'bulwark', name: 'Bulwark', cooldown: 3,
      text: 'Guard: halve all damage until your next turn.' },
    blurb: 'Armoured anchor of the line. Holds bridges alone.',
  },
  archer: {
    label: 'Lantern Archer', glyph: 'A', hp: 22, move: 4, range: [2, 3], damage: 8,
    armor: 0, speed: 7, evade: 10, color: '#7fd4a8', dark: '#2e6b4c',
    ability: { id: 'flare', name: 'Flare Shot', cooldown: 3,
      text: 'Range +1, always hits, sets the target burning (2/turn).' },
    blurb: 'Shoots lit bolts over the reeds. Deadly from high rock.',
  },
  tidecaller: {
    label: 'Tidecaller', glyph: 'T', hp: 23, move: 4, range: [1, 2], damage: 6,
    armor: 0, speed: 6, evade: 5, color: '#6fc3e7', dark: '#2b5d7d',
    ability: { id: 'mend', name: 'Mend', cooldown: 2,
      text: 'Heal an ally within 3 tiles for 9 HP.' },
    blurb: 'Sings the tide in and out. Keeps the keepers standing.',
  },
  runner: {
    label: 'Skiff Runner', glyph: 'R', hp: 24, move: 6, range: [1, 1], damage: 7,
    armor: 1, speed: 9, evade: 15, color: '#e78fb0', dark: '#7d2b4c',
    ability: { id: 'slipstream', name: 'Slipstream', cooldown: 3,
      text: '+3 movement now; your next strike this turn deals +3.' },
    blurb: 'Fastest feet on the causeway. Strikes, then is gone.',
  },
  husk: {
    label: 'Gloom Husk', glyph: 'h', hp: 14, move: 3, range: [1, 1], damage: 5,
    armor: 0, speed: 4, evade: 0, color: '#9a8fc7', dark: '#463d6e',
    ability: null, blurb: 'Drowned keeper, still walking its patrol.',
  },
  eel: {
    label: 'Spit Eel', glyph: 'e', hp: 11, move: 4, range: [1, 2], damage: 4,
    armor: 0, speed: 8, evade: 10, color: '#8fd47f', dark: '#3d6e2b',
    ability: null, blurb: 'Spits brine that keeps stinging (poison).',
  },
  slinger: {
    label: 'Shade Slinger', glyph: 's', hp: 12, move: 4, range: [2, 3], damage: 5,
    armor: 0, speed: 6, evade: 10, color: '#c7b08f', dark: '#6e583d',
    ability: null, blurb: 'Hurls drowned bells from the dark.',
  },
  brute: {
    label: 'Brine Brute', glyph: 'B', hp: 26, move: 3, range: [1, 1], damage: 8,
    armor: 2, speed: 3, evade: 0, color: '#7f9ac7', dark: '#2b436e',
    ability: null, blurb: 'A wave that learned to walk. Armour 2.',
  },
  herald: {
    label: 'Storm Herald', glyph: 'H', hp: 34, move: 4, range: [1, 3], damage: 7,
    armor: 1, speed: 7, evade: 5, color: '#e76f6f', dark: '#7d2b2b',
    ability: { id: 'chain', name: 'Chain Lightning', cooldown: 3,
      text: 'Lightning arcs between clustered keepers.' },
    blurb: 'The storm wearing a keeper\u2019s shape. End it.',
  },
};

export const KEEPERS = [
  { cls: 'warden', name: 'Mara' },
  { cls: 'archer', name: 'Ivo' },
  { cls: 'tidecaller', name: 'Sella' },
  { cls: 'runner', name: 'Pip' },
];

// Three hand-built maps. P = keeper starts (in KEEPERS order), digits index
// into the mission's enemy list. Terrain characters per TERRAIN above.
export const MISSIONS = [
  {
    name: 'Mission 1 — The Drowned Causeway',
    objective: 'Defeat every gloom on the causeway.',
    intro: 'The tide took the road. Something is walking it back.',
    map: [
      '....~~..R...',
      '.R..~~....#.',
      '....BB..R...',
      '..^..BB.....',
      '.P..P~~..1..',
      '.P..P~~..2..',
      '....BB..R.3.',
      '.R..BB....#.',
      '....~~..R.4.',
    ],
    enemies: [
      { cls: 'husk', name: 'Husk' }, { cls: 'husk', name: 'Husk' },
      { cls: 'eel', name: 'Spit Eel' }, { cls: 'slinger', name: 'Shade Slinger' },
      { cls: 'husk', name: 'Husk' },
    ],
    extraEnemies: [{ cls: 'eel', name: 'Spit Eel', x: 10, y: 1 }],
  },
  {
    name: 'Mission 2 — Reed Ambush',
    objective: 'Defeat the ambush. The shrine mends whoever holds it.',
    intro: 'Reeds hide keepers and glooms alike. Cover cuts both ways.',
    map: [
      'RR...~~..RR.',
      'R..#....#..R',
      '..RR.^..RR..',
      '.P...BB...1.',
      '.P.S.BB..2..',
      '.P...BB...3.',
      '.P.RR....RR.',
      'R..#..^.#..R',
      'RR...~~..4R.',
    ],
    enemies: [
      { cls: 'slinger', name: 'Shade Slinger' }, { cls: 'brute', name: 'Brine Brute' },
      { cls: 'eel', name: 'Spit Eel' }, { cls: 'husk', name: 'Husk' },
    ],
    extraEnemies: [
      { cls: 'husk', name: 'Husk', x: 9, y: 0 },
      { cls: 'slinger', name: 'Shade Slinger', x: 10, y: 7 },
      { cls: 'eel', name: 'Spit Eel', x: 6, y: 8 },
    ],
  },
  {
    name: 'Mission 3 — The Storm Herald',
    objective: 'Destroy the Storm Herald and its court.',
    intro: 'Do not cluster: its lightning loves company.',
    map: [
      '...~~#~~....',
      '.^..~~...^..',
      '....BB..R...',
      '.P..BB...1..',
      '.P..S.......',
      '.P..BB...2..',
      '.P..BB..R...',
      '.^..~~...^..',
      '...~~#~~.3..',
    ],
    enemies: [
      { cls: 'brute', name: 'Brine Brute' }, { cls: 'slinger', name: 'Shade Slinger' },
      { cls: 'eel', name: 'Spit Eel' },
    ],
    extraEnemies: [
      { cls: 'herald', name: 'Storm Herald', x: 9, y: 4 },
      { cls: 'husk', name: 'Husk', x: 8, y: 1 },
      { cls: 'husk', name: 'Husk', x: 8, y: 7 },
    ],
  },
];
