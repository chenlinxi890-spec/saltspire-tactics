// Saltspire Tactics — game shell: canvas scaling, mouse and keyboard input,
// turn sequencing (player activations and animated enemy turns), combat
// animation (walks, projectiles, floating numbers) and screen flow between
// title, battle and mission results. Rules live in rules.js, drawing in
// render.js, enemy choices in ai.js.

import { BOARD_X, BOARD_Y, CLASSES, COLS, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';
import {
  activeUnit, attackTargets, canAttack, checkEnd, createBattle, dealDamage,
  forecast, healUnit, living, manhattan, missionRating, nextInQueue, pushLog,
  reachableTiles, resolveAttack, startActivation, unitAt, unitById,
} from './rules.js';
import { planEnemyTurn } from './ai.js';
import { drawGame, getButtons, tileCenter } from './render.js';
import { stageShot } from './shots.js';
import { isMuted, setMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 7;

const view = {
  screen: 'title',
  state: createBattle(0, seed),
  hover: null, cursor: null, mode: 'move', showHelp: false,
  reachable: null, targetIds: new Set(), healIds: new Set(),
  pathPreview: null, focusUnit: null, forecastInfo: null,
  floaters: [], projectiles: [], busy: false, time: 0,
  muted: false, rating: '', missionStartHp: null, carriedHp: null,
};

let scale = 1, offsetX = 0, offsetY = 0;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
  offsetX = (canvas.width - VIEW_W * scale) / 2;
  offsetY = (canvas.height - VIEW_H * scale) / 2;
}
addEventListener('resize', resize);
resize();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function announce(text) { statusEl.textContent = text; }

function addFloater(unit, label, color, big = false) {
  const c = tileCenter(unit.px, unit.py);
  view.floaters.push({ x: c.x, y: c.y - 34, label, color, big, t: 0 });
}

function playEvents(events) {
  for (const event of events) {
    const unit = unitById(view.state, event.unitId);
    if (event.type === 'damage' && unit) {
      addFloater(unit, event.label, event.label.startsWith('CRIT') ? '#ffd76b' : '#ff9d9d',
        event.label.startsWith('CRIT'));
      if (event.label.startsWith('CRIT')) sfx.crit(); else sfx.hit();
    } else if (event.type === 'miss' && unit) {
      addFloater(unit, 'MISS', '#cfe8f5');
      sfx.miss();
    } else if (event.type === 'heal' && unit) {
      addFloater(unit, event.label, '#7fe8a8');
      sfx.heal();
    } else if (event.type === 'death' && unit) {
      addFloater(unit, 'DOWN', '#ffffff', true);
      sfx.death();
    }
  }
}

/** Recompute movement overlay, attackable targets and heal targets. */
function refresh() {
  const state = view.state;
  const unit = activeUnit(state);
  view.reachable = null;
  view.targetIds = new Set();
  view.healIds = new Set();
  view.pathPreview = null;
  if (!unit || unit.side !== 'player' || state.phase !== 'player' || state.result) return;
  view.reachable = reachableTiles(state, unit, state.moveLeft);
  if (!state.acted) {
    const flare = view.mode === 'ability' && CLASSES[unit.cls].ability?.id === 'flare';
    for (const target of attackTargets(state, unit, flare)) view.targetIds.add(target.id);
    if (view.mode === 'ability' && CLASSES[unit.cls].ability?.id === 'mend') {
      for (const ally of living(state, 'player')) {
        if (manhattan(unit, ally) <= 3 && ally.hp < ally.maxHp) view.healIds.add(ally.id);
      }
    }
  }
  updateHoverForecast();
}

function updateHoverForecast() {
  const state = view.state;
  const unit = activeUnit(state);
  view.forecastInfo = null;
  if (!unit || unit.side !== 'player' || state.acted || !view.hover) return;
  const target = unitAt(state, view.hover.x, view.hover.y);
  if (!target || target.side !== 'enemy') return;
  const flare = view.mode === 'ability' && CLASSES[unit.cls].ability?.id === 'flare';
  if (canAttack(state, unit, target, flare)) {
    view.forecastInfo = { attacker: unit, defender: target, f: forecast(state, unit, target, flare), flare };
  }
}

function startMission(index, carriedHp = null) {
  view.state = createBattle(index, seed + index * 101, carriedHp);
  view.screen = 'battle';
  view.mode = 'move';
  view.showHelp = false;
  view.focusUnit = null;
  view.hover = null;
  view.cursor = null;
  view.floaters = [];
  view.projectiles = [];
  view.busy = false;
  view.missionStartHp = carriedHp ? [...carriedHp] : null;
  const first = unitById(view.state, view.state.queue[0]);
  beginActivation(first, true);
  announce(view.state.mission.name + '. ' + view.state.mission.objective);
}

async function beginActivation(unit, first = false) {
  const state = view.state;
  if (!unit || state.result) { finishMission(); return; }
  const events = startActivation(state, unit);
  view.mode = 'move';
  view.focusUnit = unit;
  playEvents(events);
  if (checkEnd(state)) { await sleep(500); finishMission(); return; }
  if (unit.side === 'enemy') {
    state.phase = 'enemy';
    refresh();
    await sleep(first ? 350 : 520);
    await runEnemyTurn(unit);
  } else {
    state.phase = 'player';
    sfx.turn();
    refresh();
    announce(unit.name + '\u2019s turn. Move ' + state.moveLeft + ', action ready.');
  }
}

async function endActivation() {
  const state = view.state;
  if (checkEnd(state)) { finishMission(); return; }
  const next = nextInQueue(state);
  await beginActivation(next);
}

function finishMission() {
  const state = view.state;
  if (!state.result) return;
  view.screen = 'over';
  view.rating = missionRating(state);
  view.busy = false;
  if (state.result === 'win') sfx.win(); else sfx.lose();
  announce(state.result === 'win' ? 'Victory! Rating ' + view.rating : 'Defeat.');
}

/** Walk a unit along a tile path, one tile at a time. */
async function animateWalk(unit, path) {
  for (let i = 1; i < path.length; i++) {
    const from = { x: unit.px, y: unit.py };
    const to = path[i];
    unit.facing = to.x >= unit.x ? 1 : -1;
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * (s / steps);
      unit.py = from.y + (to.y - from.y) * (s / steps);
      await sleep(16);
    }
    unit.x = to.x; unit.y = to.y; unit.px = to.x; unit.py = to.y;
    sfx.step();
  }
}

async function animateStrike(attacker, defender, flare = false, lightning = false) {
  const ranged = manhattan(attacker, defender) > 1 || flare || lightning;
  if (ranged) {
    if (lightning) sfx.lightning();
    else if (flare) sfx.shot();
    else sfx.shot();
    const shot = {
      from: tileCenter(attacker.px, attacker.py),
      to: tileCenter(defender.px, defender.py),
      t: 0, flare, lightning,
    };
    shot.from.y -= 14; shot.to.y -= 10;
    view.projectiles.push(shot);
    await sleep(lightning ? 420 : 300);
    view.projectiles = view.projectiles.filter((p) => p !== shot);
  } else {
    sfx.swing();
    const dx = Math.sign(defender.x - attacker.x) * 0.28;
    const dy = Math.sign(defender.y - attacker.y) * 0.28;
    attacker.px += dx; attacker.py += dy;
    await sleep(130);
    attacker.px -= dx; attacker.py -= dy;
    await sleep(90);
  }
}

async function performAttack(attacker, defender, flare = false) {
  await animateStrike(attacker, defender, flare);
  const events = resolveAttack(view.state, attacker, defender, flare);
  playEvents(events);
  await sleep(480);
}

async function runEnemyTurn(unit) {
  const state = view.state;
  view.busy = true;
  const plan = planEnemyTurn(state, unit);
  if (plan.path.length > 1) {
    const cost = plan.path.length - 1;
    await animateWalk(unit, plan.path);
    state.moveLeft = Math.max(0, state.moveLeft - cost);
  }
  if (!unit.alive || state.result) { view.busy = false; await endActivation(); return; }
  if (plan.chain && plan.chain.length) {
    unit.cooldown = CLASSES[unit.cls].ability.cooldown;
    pushLog(state, 'The Storm Herald calls Chain Lightning!', 'bad');
    const events = [];
    for (let i = 0; i < plan.chain.length; i++) {
      const target = unitById(state, plan.chain[i]);
      if (!target || !target.alive) continue;
      await animateStrike(unit, target, false, true);
      dealDamage(state, target, i === 0 ? 7 : 5, unit, events, '⚡-' + (i === 0 ? 7 : 5));
      playEvents(events.splice(0));
      await sleep(220);
    }
    checkEnd(state);
  } else if (plan.targetId) {
    const target = unitById(state, plan.targetId);
    if (target && target.alive && canAttack(state, unit, target)) {
      await performAttack(unit, target);
    }
  } else {
    pushLog(state, unit.name + ' advances through the gloom.', '');
    await sleep(260);
  }
  view.busy = false;
  await sleep(240);
  await endActivation();
}

async function playerMove(node) {
  const state = view.state;
  const unit = activeUnit(state);
  view.busy = true;
  await animateWalk(unit, node.path);
  state.moveLeft -= node.cost;
  sfx.move();
  view.busy = false;
  refresh();
  maybeAutoEnd();
}

async function playerAttack(defender, flare = false) {
  const state = view.state;
  const unit = activeUnit(state);
  view.busy = true;
  state.acted = true;
  if (flare) unit.cooldown = CLASSES[unit.cls].ability.cooldown;
  view.mode = 'move';
  refresh();
  await performAttack(unit, defender, flare);
  view.busy = false;
  refresh();
  if (checkEnd(state)) { await sleep(420); finishMission(); return; }
  maybeAutoEnd();
}

function maybeAutoEnd() {
  const state = view.state;
  if (state.phase === 'player' && state.acted && state.moveLeft <= 0 && !state.result) {
    setTimeout(() => { if (!view.busy && view.screen === 'battle') endActivation(); }, 420);
  }
}

function useAbility() {
  const state = view.state;
  const unit = activeUnit(state);
  if (!unit || unit.side !== 'player' || state.acted || view.busy) return;
  const ability = CLASSES[unit.cls].ability;
  if (!ability || unit.cooldown > 0) return;
  if (ability.id === 'bulwark') {
    unit.guard = true;
    unit.cooldown = ability.cooldown;
    state.acted = true;
    addFloater(unit, 'GUARD', '#ffd76b', true);
    pushLog(state, unit.name + ' raises Bulwark \u2014 damage halved.', 'good');
    sfx.guard();
    refresh();
    maybeAutoEnd();
  } else if (ability.id === 'slipstream') {
    unit.cooldown = ability.cooldown;
    state.moveLeft += 3;
    unit.bonusDamage = 3;
    addFloater(unit, '+3 MOVE', '#b8fff2', true);
    pushLog(state, unit.name + ' rides the Slipstream (+3 move, +3 damage).', 'good');
    sfx.move();
    refresh();
  } else {
    view.mode = view.mode === 'ability' ? 'move' : 'ability';
    sfx.select();
    refresh();
  }
}

async function abilityTarget(target) {
  const state = view.state;
  const unit = activeUnit(state);
  const ability = CLASSES[unit.cls].ability;
  if (ability.id === 'flare' && target.side === 'enemy' && canAttack(state, unit, target, true)) {
    await playerAttack(target, true);
  } else if (ability.id === 'mend' && target.side === 'player' &&
      manhattan(unit, target) <= 3 && target.hp < target.maxHp) {
    view.busy = true;
    state.acted = true;
    unit.cooldown = ability.cooldown;
    view.mode = 'move';
    const events = [];
    const healed = healUnit(state, target, 9, events);
    playEvents(events);
    pushLog(state, unit.name + ' mends ' + target.name + ' (+' + healed + ').', 'good');
    await sleep(420);
    view.busy = false;
    refresh();
    maybeAutoEnd();
  }
}

function handleButton(id) {
  const state = view.state;
  if (id === 'start') startMission(0);
  else if (id === 'mission1') startMission(0);
  else if (id === 'mission2') startMission(1);
  else if (id === 'mission3') startMission(2);
  else if (id === 'next') {
    const carried = state.units.filter((u) => u.side === 'player')
      .sort((a, b) => a.id - b.id).map((u) => u.hp);
    // Keepers were created after enemies; sort by class order instead.
    const order = ['warden', 'archer', 'tidecaller', 'runner'];
    const byClass = order.map((cls) => state.units.find((u) => u.cls === cls).hp);
    startMission(state.missionIndex + 1, byClass.length ? byClass : carried);
  } else if (id === 'retry' || id === 'restart') {
    startMission(state.missionIndex, view.missionStartHp);
  } else if (id === 'again') startMission(0);
  else if (id === 'title') {
    view.screen = 'title';
    view.state = createBattle(0, seed);
  } else if (id === 'ability') useAbility();
  else if (id === 'end') {
    if (!view.busy && state.phase === 'player') endActivation();
  } else if (id === 'help') view.showHelp = !view.showHelp;
  else if (id === 'mute') {
    setMuted(!isMuted());
    view.muted = isMuted();
  }
}

function tileFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const dpr = canvas.width / rect.width;
  const vx = ((event.clientX - rect.left) * dpr - offsetX) / scale;
  const vy = ((event.clientY - rect.top) * dpr - offsetY) / scale;
  return { vx, vy };
}

function boardTile(vx, vy) {
  const x = Math.floor((vx - BOARD_X) / TILE);
  const y = Math.floor((vy - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

async function clickTile(tile) {
  const state = view.state;
  if (view.screen !== 'battle' || view.busy || state.phase !== 'player' || state.result) return;
  const unit = activeUnit(state);
  if (!unit || unit.side !== 'player') return;
  const occupant = unitAt(state, tile.x, tile.y);
  if (view.mode === 'ability' && occupant) { await abilityTarget(occupant); return; }
  if (occupant && occupant.side === 'enemy' && !state.acted && canAttack(state, unit, occupant)) {
    await playerAttack(occupant);
    return;
  }
  if (occupant) {
    view.focusUnit = occupant;
    sfx.select();
    return;
  }
  const node = view.reachable?.get(tile.x + ',' + tile.y);
  if (node && node.cost > 0) await playerMove(node);
}

canvas.addEventListener('pointermove', (event) => {
  const { vx, vy } = tileFromEvent(event);
  const tile = boardTile(vx, vy);
  view.hover = tile;
  if (tile && view.screen === 'battle') {
    const occupant = unitAt(view.state, tile.x, tile.y);
    if (occupant) view.focusUnit = occupant;
    const node = view.reachable?.get(tile.x + ',' + tile.y);
    view.pathPreview = node && node.cost > 0 ? node.path : null;
    updateHoverForecast();
  } else {
    view.pathPreview = null;
    view.forecastInfo = null;
  }
});

canvas.addEventListener('pointerdown', (event) => {
  const { vx, vy } = tileFromEvent(event);
  for (const button of getButtons(view)) {
    if (vx >= button.x && vx <= button.x + button.w && vy >= button.y && vy <= button.y + button.h) {
      if (button.enabled !== false) handleButton(button.id);
      return;
    }
  }
  if (view.showHelp) { view.showHelp = false; return; }
  const tile = boardTile(vx, vy);
  if (tile) clickTile(tile);
});

addEventListener('keydown', (event) => {
  const keyName = event.key.toLowerCase();
  if (keyName === 'm') { handleButton('mute'); return; }
  if (view.screen === 'title' && (keyName === 'enter' || keyName === ' ')) {
    event.preventDefault(); startMission(0); return;
  }
  if (view.screen !== 'battle') return;
  const unit = activeUnit(view.state);
  if (!view.cursor && unit) view.cursor = { x: unit.x, y: unit.y };
  const cursor = view.cursor;
  if (keyName === 'arrowleft' || keyName === 'a') cursor.x = Math.max(0, cursor.x - 1);
  else if (keyName === 'arrowright' || keyName === 'd') cursor.x = Math.min(COLS - 1, cursor.x + 1);
  else if (keyName === 'arrowup' || keyName === 'w') cursor.y = Math.max(0, cursor.y - 1);
  else if (keyName === 'arrowdown' || keyName === 's') cursor.y = Math.min(ROWS - 1, cursor.y + 1);
  else if (keyName === 'enter') { view.hover = { ...cursor }; clickTile({ ...cursor }); }
  else if (keyName === ' ') {
    event.preventDefault();
    if (!view.busy && view.state.phase === 'player') endActivation();
  } else if (keyName === 'f') useAbility();
  else if (keyName === 'h') view.showHelp = !view.showHelp;
  else if (keyName === 'escape') { view.mode = 'move'; view.showHelp = false; refresh(); }
  else return;
  event.preventDefault();
  view.hover = { ...cursor };
  const occupant = unitAt(view.state, cursor.x, cursor.y);
  if (occupant) view.focusUnit = occupant;
  const node = view.reachable?.get(cursor.x + ',' + cursor.y);
  view.pathPreview = node && node.cost > 0 ? node.path : null;
  updateHoverForecast();
});

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  view.time += dt;
  for (const floater of view.floaters) floater.t += dt;
  view.floaters = view.floaters.filter((f) => f.t < 1.15);
  for (const shot of view.projectiles) shot.t += dt * 3.2;
  for (const unit of view.state.units) {
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt * 3);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#081826';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  drawGame(ctx, view);
  requestAnimationFrame(frame);
}

// Screenshot staging (?shot=cover|forecast|boss|victory) uses the real game.
const shot = params.get('shot');
if (shot) {
  stageShot(shot, view, { startMission, refresh });
  if (shot !== 'victory') view.screen = 'battle';
}
requestAnimationFrame(frame);
