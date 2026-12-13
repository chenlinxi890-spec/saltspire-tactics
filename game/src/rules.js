// Saltspire Tactics — battle state and the pure rules: movement reach,
// line of sight, damage forecasts, attack resolution and the initiative
// queue. No drawing and no DOM here, so the same code can be unit-tested
// in Node and staged deterministically for screenshots.

import { CLASSES, COLS, KEEPERS, MISSIONS, ROWS, TERRAIN } from './config.js';

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rand() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function makeUnit(id, side, cls, name, x, y) {
  const c = CLASSES[cls];
  return {
    id, side, cls, name, x, y, px: x, py: y, facing: side === 'player' ? 1 : -1,
    hp: c.hp, maxHp: c.hp, alive: true, cooldown: 0,
    guard: false, burn: 0, poison: 0, bonusDamage: 0, flash: 0, actedMark: false,
  };
}

/** Build a fresh battle for a mission. carriedHp (array, KEEPERS order) keeps
 *  keeper wounds between missions; a keeper at 0 returns at half health. */
export function createBattle(missionIndex, seed = 7, carriedHp = null) {
  const mission = MISSIONS[missionIndex];
  const grid = [];
  const units = [];
  let nextId = 1;
  const keeperSpots = [];
  for (let y = 0; y < ROWS; y++) {
    grid.push([]);
    for (let x = 0; x < COLS; x++) {
      let ch = mission.map[y][x];
      if (ch === 'P') { keeperSpots.push({ x, y }); ch = '.'; }
      else if (ch >= '1' && ch <= '9') {
        const spec = mission.enemies[Number(ch) - 1];
        if (spec) units.push(makeUnit(nextId++, 'enemy', spec.cls, spec.name, x, y));
        ch = '.';
      }
      grid[y].push(TERRAIN[ch] ? ch : '.');
    }
  }
  for (const spec of mission.extraEnemies || []) {
    units.push(makeUnit(nextId++, 'enemy', spec.cls, spec.name, spec.x, spec.y));
  }
  KEEPERS.forEach((keeper, i) => {
    const spot = keeperSpots[i] || { x: 1, y: 1 + i };
    const unit = makeUnit(nextId++, 'player', keeper.cls, keeper.name, spot.x, spot.y);
    if (carriedHp && carriedHp[i] != null) {
      unit.hp = carriedHp[i] > 0 ? Math.min(unit.maxHp, carriedHp[i]) : Math.ceil(unit.maxHp / 2);
    }
    units.push(unit);
  });
  const state = {
    missionIndex, mission, grid, units,
    rand: makeRng(seed), round: 1, queue: [], turnIndex: 0,
    activeId: null, moveLeft: 0, acted: false, phase: 'player',
    log: [], result: null, kills: 0, losses: 0, damageDealt: 0,
  };
  state.queue = initiativeOrder(state);
  pushLog(state, mission.intro);
  pushLog(state, 'Objective: ' + mission.objective);
  return state;
}

/** Initiative: speed descending, keepers win ties, then id for stability. */
export function initiativeOrder(state) {
  return state.units.filter((u) => u.alive)
    .sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed
      || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1))
    .map((u) => u.id);
}

export const unitById = (state, id) => state.units.find((u) => u.id === id) || null;
export const activeUnit = (state) => unitById(state, state.activeId);
export const terrainAt = (state, x, y) => TERRAIN[state.grid[y][x]];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const living = (state, side) =>
  state.units.filter((u) => u.alive && (!side || u.side === side));

export function pushLog(state, text, tone = '') {
  state.log.push({ text, tone });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

/** Dijkstra reach: every tile `unit` can stop on with `points` movement.
 *  Enemies block passage entirely; allies may be passed through, not shared.
 *  Returns a Map "x,y" -> {x, y, cost, path:[{x,y}...]} including the start. */
export function reachableTiles(state, unit, points) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const terrain = terrainAt(state, x, y);
      if (!isFinite(terrain.cost)) continue;
      const occupant = unitAt(state, x, y);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + terrain.cost;
      if (cost > points) continue;
      const seen = best.get(key(x, y));
      if (seen && seen.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      frontier.push(node);
    }
  }
  for (const [k, node] of [...best]) {
    const occupant = unitAt(state, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

/** Bresenham line of sight: broken spires block, endpoints never do. */
export function hasLineOfSight(state, a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 64; guard++) {
    if (x === b.x && y === b.y) return true;
    if (!(x === a.x && y === a.y) && terrainAt(state, x, y).blocksSight) return false;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return true;
}

/** Effective [min, max] attack range, with high ground and Flare bonuses. */
export function rangeOf(state, unit, flare = false) {
  const [min, max] = CLASSES[unit.cls].range;
  let bonus = flare ? 1 : 0;
  if (terrainAt(state, unit.x, unit.y).high && max > 1) bonus += 1;
  return [min, max + bonus];
}

export function canAttack(state, attacker, defender, flare = false) {
  if (!attacker.alive || !defender.alive || attacker.side === defender.side) return false;
  const [min, max] = rangeOf(state, attacker, flare);
  const dist = manhattan(attacker, defender);
  if (dist < min || dist > max) return false;
  return dist <= 1 || hasLineOfSight(state, attacker, defender);
}

/** Every enemy `unit` could attack from where it stands. */
export function attackTargets(state, unit, flare = false) {
  return living(state).filter((u) => canAttack(state, unit, u, flare));
}

/** The forecast panel's numbers, with the reasons spelled out so a miss
 *  never feels arbitrary: base 90, minus cover, minus evasion, plus height. */
export function forecast(state, attacker, defender, flare = false) {
  const atk = CLASSES[attacker.cls], def = CLASSES[defender.cls];
  const notes = [];
  let hit = 90;
  const cover = terrainAt(state, defender.x, defender.y).cover;
  if (cover) { hit -= cover; notes.push(terrainAt(state, defender.x, defender.y).name + ' cover \u2212' + cover); }
  if (def.evade) { hit -= def.evade; notes.push(def.label + ' evasion \u2212' + def.evade); }
  if (terrainAt(state, attacker.x, attacker.y).high && atk.range[1] > 1) {
    hit += 15; notes.push('high ground +15');
  }
  if (flare) { hit = 100; notes.length = 0; notes.push('Flare Shot always hits'); }
  hit = Math.max(35, Math.min(100, hit));
  let damage = Math.max(1, atk.damage + (attacker.bonusDamage || 0) - def.armor);
  if (defender.guard) damage = Math.max(1, Math.ceil(damage / 2));
  if (def.armor) notes.push('armour \u2212' + def.armor);
  if (defender.guard) notes.push('Bulwark halves damage');
  const critChance = 10;
  const critDamage = Math.ceil(damage * 1.5);
  let counter = null;
  if (canAttack(state, defender, attacker)) {
    const cHit = Math.max(35, Math.min(100,
      90 - terrainAt(state, attacker.x, attacker.y).cover - atk.evade));
    let cDmg = Math.max(1, Math.ceil((CLASSES[defender.cls].damage - atk.armor) * 0.6));
    if (attacker.guard) cDmg = Math.max(1, Math.ceil(cDmg / 2));
    counter = { hit: cHit, damage: cDmg };
  }
  return { hit, damage, critChance, critDamage, counter, notes,
    lethal: damage >= defender.hp };
}

export function dealDamage(state, target, amount, source, events, label) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 1;
  events.push({ type: 'damage', unitId: target.id, amount, label: label || ('-' + amount) });
  if (source && source.side === 'player' && target.side === 'enemy') state.damageDealt += amount;
  if (target.hp <= 0 && target.alive) {
    target.alive = false;
    events.push({ type: 'death', unitId: target.id });
    if (target.side === 'enemy') state.kills += 1; else state.losses += 1;
    pushLog(state, target.name + ' (' + CLASSES[target.cls].label + ') is down.',
      target.side === 'enemy' ? 'good' : 'bad');
  }
}

/** Resolve one attack (and the defender's counter). Returns animation events;
 *  the log explains every roll so the player learns the odds by reading. */
export function resolveAttack(state, attacker, defender, flare = false) {
  const events = [];
  const f = forecast(state, attacker, defender, flare);
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  events.push({ type: 'strike', fromId: attacker.id, toId: defender.id, flare });
  const roll = Math.floor(state.rand() * 100) + 1;
  if (roll > f.hit) {
    events.push({ type: 'miss', unitId: defender.id, label: 'MISS' });
    pushLog(state, attacker.name + ' misses ' + defender.name + ' \u2014 rolled ' + roll +
      ' vs ' + f.hit + '% hit' + (f.notes.length ? ' (' + f.notes.join(', ') + ')' : '') + '.', 'bad');
  } else {
    const crit = state.rand() * 100 < f.critChance;
    const amount = crit ? f.critDamage : f.damage;
    dealDamage(state, defender, amount, attacker, events, (crit ? 'CRIT -' : '-') + amount);
    pushLog(state, attacker.name + ' hits ' + defender.name + ' for ' + amount +
      (crit ? ' (critical!)' : '') + '.', attacker.side === 'player' ? 'good' : 'bad');
    if (defender.alive && attacker.cls === 'eel') {
      defender.poison = Math.max(defender.poison, 2);
      pushLog(state, defender.name + ' is poisoned by brine (2/turn).', 'bad');
    }
    if (defender.alive && flare) {
      defender.burn = Math.max(defender.burn, 2);
      pushLog(state, defender.name + ' catches fire (2/turn).', 'good');
    }
  }
  attacker.bonusDamage = 0;
  if (defender.alive && f.counter) {
    const cRoll = Math.floor(state.rand() * 100) + 1;
    events.push({ type: 'strike', fromId: defender.id, toId: attacker.id, counter: true });
    if (cRoll > f.counter.hit) {
      events.push({ type: 'miss', unitId: attacker.id, label: 'MISS' });
      pushLog(state, defender.name + '\u2019s counter misses (rolled ' + cRoll +
        ' vs ' + f.counter.hit + '%).', '');
    } else {
      dealDamage(state, attacker, f.counter.damage, defender, events, '-' + f.counter.damage);
      pushLog(state, defender.name + ' counters ' + attacker.name + ' for ' +
        f.counter.damage + '.', defender.side === 'player' ? 'good' : 'bad');
    }
  }
  checkEnd(state);
  return events;
}

export function healUnit(state, target, amount, events) {
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  events.push({ type: 'heal', unitId: target.id, amount: healed, label: '+' + healed });
  return healed;
}

/** Begin a unit's activation: status ticks, shrine mending, fresh budgets. */
export function startActivation(state, unit) {
  const events = [];
  state.activeId = unit.id;
  state.moveLeft = CLASSES[unit.cls].move;
  state.acted = false;
  unit.guard = false;
  if (unit.cooldown > 0) unit.cooldown -= 1;
  if (unit.burn > 0) {
    unit.burn -= 1;
    dealDamage(state, unit, 2, null, events, 'burn -2');
    pushLog(state, unit.name + ' burns for 2.', unit.side === 'player' ? 'bad' : 'good');
  }
  if (unit.alive && unit.poison > 0) {
    unit.poison -= 1;
    dealDamage(state, unit, 2, null, events, 'poison -2');
    pushLog(state, unit.name + ' suffers brine poison (2).', 'bad');
  }
  if (unit.alive && terrainAt(state, unit.x, unit.y).shrine && unit.hp < unit.maxHp) {
    const healed = healUnit(state, unit, 4, events);
    if (healed) pushLog(state, 'The tide shrine mends ' + unit.name + ' (+' + healed + ').', 'good');
  }
  checkEnd(state);
  return events;
}

/** Move the queue to the next living unit; wraps into a new round. */
export function nextInQueue(state) {
  for (let steps = 0; steps < state.queue.length + 1; steps++) {
    state.turnIndex += 1;
    if (state.turnIndex >= state.queue.length) {
      state.turnIndex = 0;
      state.round += 1;
      state.queue = initiativeOrder(state);
      pushLog(state, '\u2014 Round ' + state.round + ' \u2014', 'round');
    }
    const unit = unitById(state, state.queue[state.turnIndex]);
    if (unit && unit.alive) return unit;
  }
  return null;
}

export function checkEnd(state) {
  if (state.result) return state.result;
  if (living(state, 'enemy').length === 0) {
    state.result = 'win';
    pushLog(state, 'The causeway is clear. Mission complete!', 'good');
  } else if (living(state, 'player').length === 0) {
    state.result = 'lose';
    pushLog(state, 'The last keeper falls. The tide keeps the road.', 'bad');
  }
  return state.result;
}

/** Campaign rating from rounds, losses and remaining health. */
export function missionRating(state) {
  const hpLeft = living(state, 'player').reduce((sum, u) => sum + u.hp / u.maxHp, 0);
  const score = 100 - (state.round - 4) * 4 - state.losses * 18 + hpLeft * 4;
  if (score >= 92) return 'S';
  if (score >= 76) return 'A';
  if (score >= 58) return 'B';
  return 'C';
}
