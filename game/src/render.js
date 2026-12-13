// Saltspire Tactics — all canvas drawing: the flooded causeway board with
// terrain you can read at a glance, distinct unit silhouettes per class,
// movement/range overlays that never hide the board, the initiative queue,
// the damage-forecast panel and the battle log.

import { BOARD_X, BOARD_Y, CLASSES, COLS, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';
import { activeUnit, living, terrainAt, unitAt } from './rules.js';

const PANEL_X = 840;
const PANEL_W = 416;
const INK = '#eaf4f8';
const DIM = '#9db8c4';
const GOLD = '#e8b34b';

export const tileCenter = (x, y) => ({
  x: BOARD_X + x * TILE + TILE / 2,
  y: BOARD_Y + y * TILE + TILE / 2,
});

function hash(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(13,32,44,0.92)') {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,196,231,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size = 16, color = INK, align = 'left', weight = 600) {
  ctx.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight) {
  ctx.font = '600 ' + size + 'px "Segoe UI", system-ui, sans-serif';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, yy, size, color);
      yy += lineHeight;
      line = word;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color);
  return yy + lineHeight;
}

/** Clickable buttons for the current screen; main.js hit-tests the same list. */
export function getButtons(view) {
  const buttons = [];
  if (view.screen === 'title') {
    buttons.push({ id: 'start', label: '▶  Start Campaign', x: 440, y: 470, w: 400, h: 56, primary: true });
    buttons.push({ id: 'mission1', label: 'Mission 1', x: 440, y: 542, w: 126, h: 40 });
    buttons.push({ id: 'mission2', label: 'Mission 2', x: 577, y: 542, w: 126, h: 40 });
    buttons.push({ id: 'mission3', label: 'Mission 3', x: 714, y: 542, w: 126, h: 40 });
    return buttons;
  }
  if (view.screen === 'over') {
    const won = view.state.result === 'win';
    const last = view.state.missionIndex >= 2;
    if (won && !last) buttons.push({ id: 'next', label: '▶  Next Mission', x: 440, y: 520, w: 400, h: 54, primary: true });
    if (won && last) buttons.push({ id: 'again', label: '▶  Play Again', x: 440, y: 520, w: 400, h: 54, primary: true });
    if (!won) buttons.push({ id: 'retry', label: '↻  Retry Mission', x: 440, y: 520, w: 400, h: 54, primary: true });
    buttons.push({ id: 'title', label: 'Title Screen', x: 540, y: 590, w: 200, h: 42 });
    return buttons;
  }
  const unit = activeUnit(view.state);
  const mine = unit && unit.side === 'player' && view.state.phase === 'player' && !view.busy;
  const ability = unit ? CLASSES[unit.cls].ability : null;
  buttons.push({
    id: 'ability',
    label: ability ? '✦ ' + ability.name + (unit.cooldown > 0 ? ' (' + unit.cooldown + ')' : '') : '✦ Ability',
    x: PANEL_X, y: 596, w: 200, h: 48,
    enabled: !!(mine && ability && unit.cooldown <= 0 && !view.state.acted),
    active: view.mode === 'ability',
  });
  buttons.push({
    id: 'end', label: 'End Turn  ⏎', x: PANEL_X + 216, y: 596, w: 200, h: 48,
    enabled: !!mine, primary: true,
  });
  buttons.push({ id: 'help', label: view.showHelp ? 'Hide Help' : '? Help', x: PANEL_X, y: 656, w: 130, h: 40 });
  buttons.push({ id: 'mute', label: view.muted ? '🔇 Sound' : '🔊 Sound', x: PANEL_X + 143, y: 656, w: 130, h: 40 });
  buttons.push({ id: 'restart', label: '↻ Restart', x: PANEL_X + 286, y: 656, w: 130, h: 40 });
  return buttons;
}

function drawButtons(ctx, view) {
  for (const b of getButtons(view)) {
    const enabled = b.enabled !== false;
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.active ? '#7d5a16' : b.primary && enabled ? '#1d6f5a' : 'rgba(24,52,70,0.95)';
    ctx.fill();
    ctx.strokeStyle = b.active ? GOLD : 'rgba(127,196,231,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.h > 50 ? 21 : 16,
      enabled ? '#ffffff' : '#5f7c89', 'center', 700);
  }
}

function drawTerrainTile(ctx, state, x, y, time) {
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const ch = state.grid[y][x];
  const checker = (x + y) % 2 === 0;
  const base = {
    '.': checker ? '#3d5a4a' : '#36503f',
    'B': checker ? '#6e5636' : '#634d2f',
    '~': checker ? '#1d4e63' : '#1a4659',
    'R': checker ? '#40663c' : '#385a34',
    '^': checker ? '#5a6274' : '#505868',
    '#': '#2c3444',
    'S': '#2e5a5e',
  }[ch];
  ctx.fillStyle = base;
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(6,18,26,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);

  // Deterministic speckle so stone and grass do not look flat.
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + hash(x, y, i) * (TILE - 12);
    const sy = py + 6 + hash(x, y, i + 9) * (TILE - 12);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(sx, sy, 3, 2);
  }
  if (ch === '~') {
    ctx.strokeStyle = 'rgba(160,220,245,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const wy = py + 18 + i * 26 + Math.sin(time * 1.6 + x + i * 2) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 8, wy);
      ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 8, wy);
      ctx.stroke();
    }
    text(ctx, 'move 2', px + TILE / 2, py + TILE - 9, 10, 'rgba(190,230,250,0.75)', 'center', 600);
  } else if (ch === 'B') {
    ctx.strokeStyle = 'rgba(40,26,12,0.6)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(px + 4, py + i * TILE / 4); ctx.lineTo(px + TILE - 4, py + i * TILE / 4); ctx.stroke();
    }
  } else if (ch === 'R') {
    ctx.strokeStyle = '#8fce6a';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 7; i++) {
      const rx = px + 8 + hash(x, y, i + 20) * (TILE - 16);
      const sway = Math.sin(time * 1.3 + rx * 0.05) * 3;
      ctx.beginPath();
      ctx.moveTo(rx, py + TILE - 6);
      ctx.quadraticCurveTo(rx + sway, py + TILE / 2, rx + sway * 1.6, py + 10 + hash(x, y, i) * 12);
      ctx.stroke();
    }
    text(ctx, 'cover', px + TILE / 2, py + TILE - 9, 10, 'rgba(200,245,180,0.85)', 'center', 700);
  } else if (ch === '^') {
    ctx.fillStyle = '#7c869c';
    ctx.beginPath();
    ctx.moveTo(px + 10, py + TILE - 10); ctx.lineTo(px + TILE / 2, py + 12);
    ctx.lineTo(px + TILE - 10, py + TILE - 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#aeb8cc';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 12); ctx.lineTo(px + TILE - 10, py + TILE - 10);
    ctx.lineTo(px + TILE / 2 + 8, py + TILE - 10); ctx.closePath(); ctx.fill();
    text(ctx, 'high', px + TILE / 2, py + TILE - 9, 10, '#dfe8f5', 'center', 700);
  } else if (ch === '#') {
    ctx.fillStyle = '#454f63';
    ctx.beginPath();
    ctx.moveTo(px + 8, py + TILE - 4); ctx.lineTo(px + 16, py + 16);
    ctx.lineTo(px + 34, py + 6); ctx.lineTo(px + 50, py + 22);
    ctx.lineTo(px + TILE - 8, py + TILE - 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(160,220,245,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 30, py + 10); ctx.lineTo(px + 26, py + 34); ctx.lineTo(px + 38, py + 48); ctx.stroke();
  } else if (ch === 'S') {
    const glow = 0.5 + Math.sin(time * 2.2) * 0.18;
    ctx.fillStyle = 'rgba(127,232,216,' + glow + ')';
    ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b8fff2'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 17, 0, Math.PI * 2); ctx.stroke();
    text(ctx, '✚', px + TILE / 2, py + TILE / 2 + 1, 20, '#eafffb', 'center', 800);
    text(ctx, 'shrine', px + TILE / 2, py + TILE - 9, 10, '#b8fff2', 'center', 700);
  }
}

// Distinct silhouettes: shield wall, bow + lantern, wave staff, scarf runner,
// hunched husk, serpent eel, hooded slinger, hulking brute, crowned herald.
function drawUnitFigure(ctx, unit, cx, cy, scale, time) {
  const c = CLASSES[unit.cls];
  const bob = Math.sin(time * 2.4 + unit.id * 1.7) * 1.6;
  const s = scale;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(unit.facing * s, s);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 24, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  const flash = unit.flash > 0;
  const body = flash ? '#ffffff' : c.color;
  const dark = flash ? '#ffd9d9' : c.dark;

  if (unit.cls === 'eel') {
    ctx.strokeStyle = body; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-18, 18);
    ctx.quadraticCurveTo(-4, 2 + Math.sin(time * 4) * 3, 8, 12);
    ctx.quadraticCurveTo(16, 18, 18, 2);
    ctx.stroke();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(19, -2, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#12242e';
    ctx.beginPath(); ctx.arc(22, -4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  const bulk = unit.cls === 'brute' ? 1.35 : unit.cls === 'herald' ? 1.18 : 1;
  // cloak / body
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-13 * bulk, 24); ctx.lineTo(-9 * bulk, -8); ctx.lineTo(9 * bulk, -8);
  ctx.lineTo(13 * bulk, 24); ctx.closePath(); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-10 * bulk, 24); ctx.lineTo(-7 * bulk, -6); ctx.lineTo(7 * bulk, -6);
  ctx.lineTo(10 * bulk, 24); ctx.closePath(); ctx.fill();
  // head
  ctx.fillStyle = unit.side === 'player' ? '#f2c99a' : '#c9c2e8';
  ctx.beginPath(); ctx.arc(0, -14, 8 * bulk, 0, Math.PI * 2); ctx.fill();
  if (unit.side === 'enemy') { // gloom eyes
    ctx.fillStyle = '#ffdf6b';
    ctx.beginPath(); ctx.arc(-3, -14, 1.8, 0, Math.PI * 2); ctx.arc(3, -14, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = dark; ctx.fillStyle = dark; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  if (unit.cls === 'warden') {
    ctx.fillStyle = '#c8d4de'; // great shield
    roundRect(ctx, 8, -8, 15, 30, 5); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(15.5, 7, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 3.5; // sword
    ctx.beginPath(); ctx.moveTo(-10, 4); ctx.lineTo(-20, -14); ctx.stroke();
    ctx.fillStyle = GOLD; ctx.fillRect(-9, -24, 18, 5); // helm crest
  } else if (unit.cls === 'archer') {
    ctx.strokeStyle = '#8a6420'; ctx.lineWidth = 3.5; // bow
    ctx.beginPath(); ctx.arc(13, 0, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = '#eaf4f8'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(18.5, -15); ctx.lineTo(18.5, 15); ctx.stroke();
    ctx.fillStyle = '#ffd76b'; // lantern
    ctx.beginPath(); ctx.arc(-15, 8, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,215,107,0.3)';
    ctx.beginPath(); ctx.arc(-15, 8, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); // hood
    ctx.arc(0, -16, 9.5, Math.PI, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'tidecaller') {
    ctx.strokeStyle = '#8a6420'; ctx.lineWidth = 3.5; // staff
    ctx.beginPath(); ctx.moveTo(14, 22); ctx.lineTo(14, -24); ctx.stroke();
    ctx.strokeStyle = '#b8fff2'; ctx.lineWidth = 3; // wave crest
    ctx.beginPath(); ctx.arc(14, -26, 7, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();
    ctx.fillStyle = '#b8fff2'; ctx.beginPath(); ctx.arc(14, -26, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(-9, -23, 18, 4); // circlet
  } else if (unit.cls === 'runner') {
    ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 3; // dagger
    ctx.beginPath(); ctx.moveTo(10, 6); ctx.lineTo(21, -2); ctx.stroke();
    ctx.strokeStyle = '#ffd76b'; ctx.lineWidth = 5; // scarf streaming
    ctx.beginPath(); ctx.moveTo(-4, -10);
    ctx.quadraticCurveTo(-18, -12 + Math.sin(time * 5) * 2, -26, -4); ctx.stroke();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, -17, 9, Math.PI, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'husk') {
    ctx.strokeStyle = dark; ctx.lineWidth = 5; // dragging arms
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-17, 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(17, 18); ctx.stroke();
    ctx.fillStyle = 'rgba(160,220,245,0.6)'; // drips
    ctx.beginPath(); ctx.arc(-6, -4, 2.2, 0, Math.PI * 2); ctx.arc(7, 2, 2.2, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'slinger') {
    ctx.fillStyle = dark; ctx.beginPath(); // deep hood
    ctx.arc(0, -13, 11, Math.PI * 0.85, Math.PI * 2.15); ctx.fill();
    ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 2.5; // sling arc
    ctx.beginPath(); ctx.arc(15, -8, 10, -0.6, 2.4); ctx.stroke();
    ctx.fillStyle = '#e8dfc8'; ctx.beginPath(); ctx.arc(23, -14, 3.5, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'brute') {
    ctx.strokeStyle = dark; ctx.lineWidth = 8; // massive arms
    ctx.beginPath(); ctx.moveTo(-13, -2); ctx.lineTo(-21, 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, -2); ctx.lineTo(21, 16); ctx.stroke();
    ctx.fillStyle = 'rgba(190,230,250,0.75)'; // foam crest
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.arc(i * 7, -23 - Math.abs(i) * -2, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (unit.cls === 'herald') {
    ctx.fillStyle = GOLD; // storm crown
    ctx.beginPath();
    ctx.moveTo(-10, -20); ctx.lineTo(-10, -30); ctx.lineTo(-4, -23); ctx.lineTo(0, -33);
    ctx.lineTo(4, -23); ctx.lineTo(10, -30); ctx.lineTo(10, -20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffe66b'; ctx.lineWidth = 3; // lightning in hand
    ctx.beginPath();
    ctx.moveTo(16, -16); ctx.lineTo(11, -2); ctx.lineTo(16, -2); ctx.lineTo(10, 12); ctx.stroke();
  }
  ctx.restore();
}

function drawUnit(ctx, state, unit, view) {
  const c = tileCenter(unit.px, unit.py);
  const isActive = state.activeId === unit.id && !state.result;
  if (isActive) {
    const pulse = 3 + Math.sin(view.time * 4) * 1.5;
    ctx.strokeStyle = unit.side === 'player' ? GOLD : '#ff7b7b';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 24, 24 + pulse, 9 + pulse / 2, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (view.targetIds && view.targetIds.has(unit.id)) {
    ctx.strokeStyle = '#ff5252';
    ctx.lineWidth = 3;
    roundRect(ctx, BOARD_X + unit.x * TILE + 3, BOARD_Y + unit.y * TILE + 3, TILE - 6, TILE - 6, 8);
    ctx.stroke();
    text(ctx, '⚔', BOARD_X + unit.x * TILE + TILE - 12, BOARD_Y + unit.y * TILE + 13, 17, '#ff8a8a', 'center', 800);
  }
  if (view.healIds && view.healIds.has(unit.id)) {
    ctx.strokeStyle = '#7fe8a8';
    ctx.lineWidth = 3;
    roundRect(ctx, BOARD_X + unit.x * TILE + 3, BOARD_Y + unit.y * TILE + 3, TILE - 6, TILE - 6, 8);
    ctx.stroke();
  }
  drawUnitFigure(ctx, unit, c.x, c.y - 2, 1, view.time);
  // name + hp bar
  text(ctx, unit.name, c.x, c.y - 34, 12.5, unit.side === 'player' ? '#ffffff' : '#e6ddff', 'center', 800);
  const bw = 46;
  ctx.fillStyle = 'rgba(4,14,20,0.8)';
  roundRect(ctx, c.x - bw / 2, c.y + 27, bw, 8, 4); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#5fd47f' : frac > 0.25 ? '#e8b34b' : '#e75a5a';
  if (frac > 0) { roundRect(ctx, c.x - bw / 2 + 1, c.y + 28, (bw - 2) * frac, 6, 3); ctx.fill(); }
  text(ctx, unit.hp + '', c.x, c.y + 31.5, 9.5, '#ffffff', 'center', 800);
  // status pips
  let pip = '';
  if (unit.guard) pip += '🛡';
  if (unit.burn > 0) pip += '🔥';
  if (unit.poison > 0) pip += '☠';
  if (pip) text(ctx, pip, c.x + 26, c.y - 24, 13, '#fff', 'center');
}

function drawTopBar(ctx, view) {
  const state = view.state;
  panel(ctx, 16, 12, VIEW_W - 32, 68, 'rgba(10,26,38,0.95)');
  text(ctx, '⚜ SALTSPIRE TACTICS', 36, 36, 24, GOLD, 'left', 800);
  text(ctx, state.mission.name, 36, 62, 14.5, DIM);
  text(ctx, 'Round ' + state.round, 470, 36, 22, '#ffffff', 'center', 800);
  const unit = activeUnit(state);
  const phaseText = state.result ? (state.result === 'win' ? 'Mission complete!' : 'Defeat')
    : unit && unit.side === 'player' ? unit.name + '\u2019s turn — move ' + view.state.moveLeft +
      (view.state.acted ? ' · action spent' : ' · action ready')
    : unit ? unit.name + ' (enemy) is moving…' : '';
  text(ctx, phaseText, 470, 62, 14.5, unit && unit.side === 'player' ? '#b8fff2' : '#ffb3b3', 'center', 700);
  text(ctx, 'Objective: ' + state.mission.objective, 1244, 36, 15.5, INK, 'right', 700);
  text(ctx, 'Enemies left: ' + living(state, 'enemy').length +
    '   Keepers standing: ' + living(state, 'player').length + '/4',
    1244, 62, 14.5, DIM, 'right');
}

function drawQueue(ctx, view) {
  const state = view.state;
  text(ctx, 'TURN ORDER', PANEL_X + 4, 112, 13, DIM, 'left', 800);
  const ids = state.queue;
  const chipW = Math.min(46, (PANEL_W - 4) / Math.max(1, ids.length));
  ids.forEach((id, i) => {
    const unit = state.units.find((u) => u.id === id);
    if (!unit) return;
    const x = PANEL_X + i * chipW;
    const isActive = id === state.activeId && !state.result;
    const done = i < state.turnIndex;
    roundRect(ctx, x + 1, 126, chipW - 3, 52, 8);
    ctx.fillStyle = isActive ? (unit.side === 'player' ? '#7d5a16' : '#6e2b2b')
      : unit.alive ? 'rgba(24,52,70,0.95)' : 'rgba(30,36,44,0.7)';
    ctx.fill();
    ctx.strokeStyle = isActive ? GOLD : 'rgba(127,196,231,0.35)';
    ctx.lineWidth = isActive ? 2.5 : 1;
    ctx.stroke();
    if (unit.alive) drawUnitFigure(ctx, unit, x + chipW / 2, 146, 0.52, view.time);
    else text(ctx, '✕', x + chipW / 2, 148, 18, '#5f7c89', 'center', 800);
    text(ctx, unit.alive ? unit.hp + '' : '', x + chipW / 2, 170, 10.5,
      done ? DIM : '#ffffff', 'center', 800);
    if (done && unit.alive) text(ctx, '✓', x + chipW - 8, 134, 11, '#7fe8a8', 'center', 800);
  });
}

function unitCardLines(unit) {
  const c = CLASSES[unit.cls];
  return [
    c.label + '  ·  HP ' + unit.hp + '/' + unit.maxHp,
    'Move ' + c.move + ' · Range ' + c.range[0] + '–' + c.range[1] +
      ' · Dmg ' + c.damage + ' · Armour ' + c.armor + ' · Spd ' + c.speed,
  ];
}

function drawSidePanel(ctx, view) {
  const state = view.state;
  drawQueue(ctx, view);
  panel(ctx, PANEL_X, 190, PANEL_W, 150);
  const focus = view.focusUnit || activeUnit(state);
  if (focus) {
    const c = CLASSES[focus.cls];
    drawUnitFigure(ctx, focus, PANEL_X + 42, 238, 1.05, view.time);
    text(ctx, focus.name, PANEL_X + 84, 214, 22, focus.side === 'player' ? '#ffffff' : '#e6ddff', 'left', 800);
    const lines = unitCardLines(focus);
    text(ctx, lines[0], PANEL_X + 84, 240, 15, GOLD, 'left', 700);
    text(ctx, lines[1], PANEL_X + 84, 262, 13.5, DIM);
    const terrain = terrainAt(state, focus.x, focus.y);
    text(ctx, 'Standing: ' + terrain.name +
      (terrain.cover ? ' (cover ' + terrain.cover + ')' : '') +
      (terrain.high ? ' (+1 range)' : ''), PANEL_X + 84, 284, 13.5, DIM);
    if (c.ability) {
      text(ctx, '✦ ' + c.ability.name + (focus.cooldown > 0 ? ' — cooldown ' + focus.cooldown : ' — ready'),
        PANEL_X + 20, 310, 14.5, focus.cooldown > 0 ? DIM : '#b8fff2', 'left', 700);
    } else {
      wrapText(ctx, c.blurb, PANEL_X + 20, 310, PANEL_W - 40, 13.5, DIM, 18);
    }
  }

  panel(ctx, PANEL_X, 352, PANEL_W, 132);
  if (view.forecastInfo) {
    const { attacker, defender, f, flare } = view.forecastInfo;
    text(ctx, '⚔ FORECAST' + (flare ? ' — FLARE SHOT' : ''), PANEL_X + 20, 374, 15, '#ff9d9d', 'left', 800);
    text(ctx, attacker.name + ' → ' + defender.name, PANEL_X + 20, 400, 19, '#ffffff', 'left', 800);
    text(ctx, f.hit + '% hit · ' + f.damage + ' dmg' +
      (f.lethal ? ' · LETHAL' : ' · leaves ' + (defender.hp - f.damage) + ' HP'),
      PANEL_X + 20, 426, 16, f.lethal ? '#7fe8a8' : INK, 'left', 700);
    text(ctx, 'Crit ' + f.critChance + '% for ' + f.critDamage +
      (f.counter ? '   ·   Counter: ' + f.counter.hit + '% for ' + f.counter.damage : '   ·   No counter'),
      PANEL_X + 20, 450, 14, DIM);
    if (f.notes.length) text(ctx, f.notes.join(' · '), PANEL_X + 20, 470, 12.5, '#8fb6c9');
  } else if (view.mode === 'ability' && activeUnit(state)) {
    const ability = CLASSES[activeUnit(state).cls].ability;
    text(ctx, '✦ ' + ability.name, PANEL_X + 20, 378, 17, '#b8fff2', 'left', 800);
    wrapText(ctx, ability.text + ' Click a highlighted target, or press Esc to cancel.',
      PANEL_X + 20, 408, PANEL_W - 40, 15, INK, 21);
  } else {
    text(ctx, 'HOW A TURN WORKS', PANEL_X + 20, 374, 14, DIM, 'left', 800);
    const tips = [
      'Blue tiles: where the active keeper can move.',
      'Red ⚔: enemies in range — hover for the forecast.',
      'Reeds give cover, high rock extends range,',
      'water slows you, spires block sight. Then End Turn.',
    ];
    tips.forEach((tip, i) => text(ctx, tip, PANEL_X + 20, 400 + i * 21, 14.5, INK));
  }

  panel(ctx, PANEL_X, 496, PANEL_W, 88);
  text(ctx, 'BATTLE LOG', PANEL_X + 20, 514, 12.5, DIM, 'left', 800);
  const recent = state.log.slice(-3);
  let logY = 534;
  for (const entry of recent) {
    const color = entry.tone === 'good' ? '#7fe8a8' : entry.tone === 'bad' ? '#ff9d9d'
      : entry.tone === 'round' ? GOLD : INK;
    logY = wrapText(ctx, entry.text, PANEL_X + 20, logY, PANEL_W - 40, 12.5, color, 15);
    if (logY > 578) break;
  }

  drawButtons(ctx, view);
  text(ctx, 'Click move/attack · Space end turn · F ability · M mute',
    PANEL_X + PANEL_W / 2, 716, 12.5, DIM, 'center');
  text(ctx, 'Reeds cover 20 · rock high ground · water move 2 · shrine heal 4',
    PANEL_X + PANEL_W / 2, 738, 12.5, DIM, 'center');
}

function drawBoard(ctx, view) {
  const state = view.state;
  // sea backdrop + board frame
  const sea = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sea.addColorStop(0, '#0d2436');
  sea.addColorStop(1, '#081826');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.strokeStyle = 'rgba(127,196,231,0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const y = 720 + i * 11 + Math.sin(view.time * 1.2 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.quadraticCurveTo(420, y - 7, 824, y);
    ctx.stroke();
  }
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 14);
  ctx.fillStyle = '#122f42';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, state, x, y, view.time);
  }

  // movement overlay: translucent blue + cost dots, board stays readable
  if (view.reachable && view.state.phase === 'player' && !view.busy) {
    for (const node of view.reachable.values()) {
      if (node.cost === 0) continue;
      ctx.fillStyle = 'rgba(84,172,255,0.30)';
      ctx.fillRect(BOARD_X + node.x * TILE + 2, BOARD_Y + node.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.fillStyle = 'rgba(220,242,255,0.9)';
      ctx.beginPath();
      ctx.arc(BOARD_X + node.x * TILE + TILE / 2, BOARD_Y + node.y * TILE + TILE / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // hovered path preview
  if (view.pathPreview && view.pathPreview.length > 1) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([2, 7]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    view.pathPreview.forEach((p, i) => {
      const c = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // hover / keyboard cursor
  const cursor = view.cursor || view.hover;
  if (cursor && view.screen === 'battle') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    roundRect(ctx, BOARD_X + cursor.x * TILE + 2, BOARD_Y + cursor.y * TILE + 2, TILE - 4, TILE - 4, 8);
    ctx.stroke();
    const occupant = unitAt(state, cursor.x, cursor.y);
    if (!occupant) {
      const terrain = terrainAt(state, cursor.x, cursor.y);
      text(ctx, terrain.name, BOARD_X + cursor.x * TILE + TILE / 2,
        BOARD_Y + cursor.y * TILE + 13, 11, 'rgba(255,255,255,0.9)', 'center', 700);
    }
  }

  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const unit of sorted) drawUnit(ctx, state, unit, view);

  // projectiles / lightning arcs
  for (const shot of view.projectiles || []) {
    const t = Math.min(1, shot.t);
    const x = shot.from.x + (shot.to.x - shot.from.x) * t;
    const y = shot.from.y + (shot.to.y - shot.from.y) * t - Math.sin(t * Math.PI) * 26;
    if (shot.lightning) {
      ctx.strokeStyle = 'rgba(255,230,107,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(shot.from.x, shot.from.y);
      const mx = (shot.from.x + shot.to.x) / 2, my = (shot.from.y + shot.to.y) / 2;
      ctx.lineTo(mx + 14, my - 18);
      ctx.lineTo(mx - 8, my + 6);
      ctx.lineTo(shot.to.x, shot.to.y);
      ctx.stroke();
    } else {
      ctx.fillStyle = shot.flare ? '#ffd76b' : '#eaf4f8';
      ctx.beginPath(); ctx.arc(x, y, shot.flare ? 6 : 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (shot.to.x - shot.from.x) * 0.08, y + 4); ctx.stroke();
    }
  }
  // floating combat text
  for (const floater of view.floaters || []) {
    const alpha = Math.max(0, 1 - floater.t / 1.15);
    ctx.globalAlpha = alpha;
    text(ctx, floater.label, floater.x, floater.y - floater.t * 44,
      floater.big ? 26 : 20, floater.color, 'center', 800);
    ctx.globalAlpha = 1;
  }
}

function drawHelp(ctx, view) {
  ctx.fillStyle = 'rgba(4,14,22,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 290, 120, 700, 540, 'rgba(10,28,40,0.98)');
  text(ctx, 'HOW TO PLAY — SALTSPIRE TACTICS', 640, 162, 26, GOLD, 'center', 800);
  const lines = [
    'Four keepers hold a flooded causeway against the gloom,',
    'over three missions. Wounds carry between missions.',
    '',
    '• Units act in initiative order (the strip, top right).',
    '• On a keeper\u2019s turn: move (blue tiles), then attack or use',
    '  an ability — in any order, move may be split around the action.',
    '• Hover a red ⚔ enemy for the forecast: hit %, damage,',
    '  crit, and whether it counters. The log explains every roll.',
    '• Reeds: cover 20. High rock: +1 range, +15 hit. Water costs',
    '  2 movement. Broken spires block sight. Shrines heal 4.',
    '• Classes combine: Mara walls a bridge, Ivo burns from the',
    '  rocks, Sella mends, Pip darts in with Slipstream.',
    '• Win by clearing the map; lose if every keeper falls.',
    '',
    'Mouse: click to move / attack.  Arrows + Enter: keyboard cursor.',
    'Space: end turn · F: ability · Esc: cancel · M: mute.',
  ];
  lines.forEach((line, i) => text(ctx, line, 350, 206 + i * 26, 17, INK));
  text(ctx, 'Click ? Help again to close.', 640, 624, 15, DIM, 'center');
}

function drawTitle(ctx, view) {
  drawBoard(ctx, { ...view, screen: 'battle', reachable: null, targetIds: null, cursor: null, hover: null });
  ctx.fillStyle = 'rgba(4,16,26,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 300, 96, 680, 560, 'rgba(9,26,38,0.94)');
  text(ctx, '⚜', 640, 150, 40, GOLD, 'center', 800);
  text(ctx, 'SALTSPIRE TACTICS', 640, 206, 54, '#ffffff', 'center', 800);
  text(ctx, 'Hold the drowned causeway. Four keepers, three missions, one storm.',
    640, 248, 18, '#b8fff2', 'center', 600);
  const lines = [
    'Grid tactics with initiative order, terrain cover, high ground,',
    'damage forecasts and counters — every miss explained in the log.',
    'Mara the Warden · Ivo the Lantern Archer ·',
    'Sella the Tidecaller · Pip the Skiff Runner',
  ];
  lines.forEach((line, i) => text(ctx, line, 640, 296 + i * 27, 17, INK, 'center'));
  // keeper parade
  const keepers = view.state.units.filter((u) => u.side === 'player');
  keepers.forEach((unit, i) => {
    drawUnitFigure(ctx, unit, 500 + i * 94, 416, 1.25, view.time);
    text(ctx, unit.name, 500 + i * 94, 450, 14, '#ffffff', 'center', 700);
  });
  drawButtons(ctx, view);
  text(ctx, 'Keyboard + mouse · Space ends turn · F ability · M mute', 640, 622, 14, DIM, 'center');
}

function drawOver(ctx, view) {
  drawBoard(ctx, { ...view, reachable: null, targetIds: null });
  drawTopBar(ctx, view);
  drawSidePanel(ctx, view);
  const state = view.state;
  const won = state.result === 'win';
  ctx.fillStyle = 'rgba(4,16,26,0.58)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 330, 170, 620, 480, 'rgba(9,26,38,0.96)');
  text(ctx, won ? '★ VICTORY ★' : 'THE TIDE PREVAILS', 640, 238, 46,
    won ? GOLD : '#ff9d9d', 'center', 800);
  text(ctx, won
    ? (state.missionIndex >= 2
      ? 'The Storm Herald breaks. The causeway bells ring again.'
      : state.mission.name + ' — cleared!')
    : 'The keepers fall back to the spire. Regroup and retry.',
    640, 284, 18, INK, 'center');
  const stats = [
    ['Rounds', state.round],
    ['Enemies defeated', state.kills],
    ['Keepers lost', state.losses],
    ['Damage dealt', state.damageDealt],
    ['Keepers standing', living(state, 'player').length + ' / 4'],
  ];
  stats.forEach(([label, value], i) => {
    text(ctx, label, 480, 332 + i * 30, 17, DIM, 'left', 600);
    text(ctx, String(value), 800, 332 + i * 30, 17, '#ffffff', 'right', 800);
  });
  if (won) {
    text(ctx, 'Rating:  ' + view.rating, 640, 488, 26, GOLD, 'center', 800);
  }
  drawButtons(ctx, view);
}

/** Draw one frame. view carries the state plus transient UI (hover, mode,
 *  overlays, floaters); main.js owns and mutates it. */
export function drawGame(ctx, view) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (view.screen === 'title') { drawTitle(ctx, view); return; }
  if (view.screen === 'over') { drawOver(ctx, view); return; }
  drawBoard(ctx, view);
  drawTopBar(ctx, view);
  drawSidePanel(ctx, view);
  if (view.showHelp) drawHelp(ctx, view);
}
