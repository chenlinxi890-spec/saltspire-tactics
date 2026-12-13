// Saltspire Tactics — enemy decision-making. Each gloom scores every tile it
// can reach against every keeper it could hit from there (expected damage,
// kill bonus, counter risk, cover), then takes the best. With no shot on
// offer it advances on the nearest keeper, preferring reeds and high rock.

import { CLASSES } from './config.js';
import {
  canAttack, forecast, living, manhattan, reachableTiles, terrainAt,
} from './rules.js';

function tileValue(state, unit, x, y) {
  const terrain = terrainAt(state, x, y);
  let value = terrain.cover * 0.04;
  if (terrain.high) value += 1.2;
  // Standing next to several keepers invites counters and focus fire.
  for (const keeper of living(state, 'player')) {
    if (manhattan({ x, y }, keeper) <= 1) value -= 0.7;
  }
  return value;
}

/** Chain Lightning targets: keepers in range 3 with sight, if 2+ cluster. */
export function chainTargets(state, herald) {
  const inRange = living(state, 'player').filter((keeper) =>
    manhattan(herald, keeper) <= 3 && canAttack(state, herald, keeper));
  if (inRange.length < 2) return null;
  const clustered = inRange.some((a) =>
    inRange.some((b) => b !== a && manhattan(a, b) <= 2));
  return clustered ? inRange : null;
}

/**
 * Plan one enemy activation. Returns { path, targetId, chain } where path is
 * the tile list to walk (start included), targetId the keeper to strike from
 * the final tile (or null), and chain an array of keeper ids for the
 * Herald's lightning instead of a normal strike.
 */
export function planEnemyTurn(state, unit) {
  const reach = reachableTiles(state, unit, CLASSES[unit.cls].move);
  const keepers = living(state, 'player');
  let best = null;

  const consider = (node, score, targetId, chain) => {
    if (!best || score > best.score) best = { score, path: node.path, targetId, chain };
  };

  const home = { x: unit.x, y: unit.y };
  for (const node of reach.values()) {
    const ghost = { ...unit, x: node.x, y: node.y };
    const ground = tileValue(state, unit, node.x, node.y) - node.cost * 0.02;

    if (unit.cls === 'herald' && unit.cooldown <= 0) {
      const chain = chainTargets(state, ghost);
      if (chain) consider(node, 6 + chain.length * 4.5 + ground, null, chain.map((k) => k.id));
    }
    for (const keeper of keepers) {
      if (!canAttack(state, ghost, keeper)) continue;
      const f = forecast(state, ghost, keeper);
      let score = (f.hit / 100) * f.damage + ground;
      if (f.damage >= keeper.hp) score += 9;               // finish a keeper
      if (keeper.cls === 'tidecaller') score += 1.4;        // hunt the healer
      if (keeper.hp <= keeper.maxHp / 3) score += 1.2;     // press the wounded
      if (f.counter) score -= (f.counter.hit / 100) * f.counter.damage * 0.8;
      // Ranged glooms keep their distance instead of walking into melee.
      if (CLASSES[unit.cls].range[1] > 1 && manhattan(node, keeper) <= 1) score -= 2;
      consider(node, score, keeper.id, null);
    }
    // No shot: advance toward the nearest keeper, but stop at a sane range.
    const nearest = Math.min(...keepers.map((k) => manhattan(node, k)));
    const wanted = CLASSES[unit.cls].range[1] > 1 ? 2 : 1;
    const approach = -Math.abs(nearest - wanted) * 1.6 + ground;
    consider(node, approach - 3, null, null);
  }

  if (!best) return { path: [home], targetId: null, chain: null };
  return { path: best.path, targetId: best.targetId, chain: best.chain };
}
