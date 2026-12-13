// Saltspire Tactics — screenshot scenes behind ?shot=cover|forecast|boss|victory.
// Each scene stages a real mid-battle state through the same rules the game
// plays by (positions, wounds, initiative, forecasts), so the frame is what
// the game genuinely looks like at that moment, seed for seed.

import { forecast, pushLog, startActivation } from './rules.js';

function place(state, name, x, y, hp) {
  const unit = state.units.find((u) => u.name === name && u.alive);
  if (!unit) return null;
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp != null) unit.hp = hp;
  return unit;
}

function placeEnemy(state, cls, occurrence, x, y, hp) {
  const matches = state.units.filter((u) => u.side === 'enemy' && u.cls === cls);
  const unit = matches[occurrence];
  if (!unit) return null;
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp != null) unit.hp = hp;
  return unit;
}

function activate(state, unit) {
  state.turnIndex = Math.max(0, state.queue.indexOf(unit.id));
  startActivation(state, unit);
  state.phase = 'player';
  return unit;
}

/**
 * Stage `name` on the view main.js owns. helpers.startMission(index) builds a
 * fresh battle; helpers.refresh() recomputes movement/target overlays.
 */
export function stageShot(name, view, helpers) {
  if (name === 'forecast') {
    helpers.startMission(1);
    const state = view.state;
    state.round = 3;
    place(state, 'Mara', 6, 4, 21);
    place(state, 'Ivo', 4, 3, 18);
    place(state, 'Sella', 3, 4, 14);
    place(state, 'Pip', 5, 6, 17);
    const brute = placeEnemy(state, 'brute', 0, 7, 4, 19);
    placeEnemy(state, 'slinger', 0, 9, 3, 12);
    placeEnemy(state, 'eel', 0, 8, 6, 8);
    placeEnemy(state, 'husk', 0, 9, 6, 14);
    placeEnemy(state, 'husk', 1, 10, 1, 11);
    const mara = state.units.find((u) => u.name === 'Mara');
    mara.guard = false;
    activate(state, mara);
    pushLog(state, 'Ivo\u2019s flare set the Brine Brute burning.', 'good');
    pushLog(state, 'Mara holds the bridge. Hover shows the forecast.', '');
    view.hover = { x: brute.x, y: brute.y };
    view.focusUnit = brute;
    view.forecastInfo = { attacker: mara, defender: brute, f: forecast(state, mara, brute), flare: false };
    helpers.refresh();
    view.forecastInfo = { attacker: mara, defender: brute, f: forecast(state, mara, brute), flare: false };
    return;
  }
  if (name === 'boss') {
    helpers.startMission(2);
    const state = view.state;
    state.round = 5;
    place(state, 'Mara', 5, 4, 19);
    place(state, 'Ivo', 5, 3, 12);
    place(state, 'Sella', 3, 5, 16);
    place(state, 'Pip', 6, 6, 9);
    const herald = placeEnemy(state, 'herald', 0, 8, 4, 27);
    placeEnemy(state, 'brute', 0, 7, 3, 22);
    placeEnemy(state, 'slinger', 0, 9, 5, 12);
    placeEnemy(state, 'eel', 0, 8, 7, 11);
    placeEnemy(state, 'husk', 0, 7, 6, 7);
    placeEnemy(state, 'husk', 1, 9, 7, 14);
    const ivo = state.units.find((u) => u.name === 'Ivo');
    activate(state, ivo);
    pushLog(state, 'The Storm Herald crackles \u2014 do not cluster!', 'bad');
    pushLog(state, 'Ivo lines up a Flare Shot on the Herald.', 'good');
    view.hover = { x: herald.x, y: herald.y };
    view.focusUnit = herald;
    helpers.refresh();
    view.mode = 'ability';
    helpers.refresh();
    view.forecastInfo = { attacker: ivo, defender: herald, f: forecast(state, ivo, herald, true), flare: true };
    return;
  }
  if (name === 'victory') {
    helpers.startMission(2);
    const state = view.state;
    state.round = 7;
    state.kills = 6;
    state.losses = 0;
    state.damageDealt = 148;
    place(state, 'Mara', 6, 4, 14);
    place(state, 'Ivo', 5, 3, 11);
    place(state, 'Sella', 5, 5, 16);
    place(state, 'Pip', 7, 5, 8);
    for (const enemy of state.units.filter((u) => u.side === 'enemy')) {
      enemy.alive = false;
      enemy.hp = 0;
    }
    state.result = 'win';
    view.screen = 'over';
    view.rating = 'S';
    pushLog(state, 'The causeway is clear. Mission complete!', 'good');
    return;
  }
  // cover: mission 1, round 2, Ivo on the spire rock with shots lined up.
  helpers.startMission(0);
  const state = view.state;
  state.round = 2;
  place(state, 'Mara', 5, 4, 24);
  place(state, 'Ivo', 2, 3, 18);
  place(state, 'Sella', 4, 5, 19);
  place(state, 'Pip', 5, 6, 20);
  const husk = placeEnemy(state, 'husk', 0, 5, 3, 9);
  placeEnemy(state, 'husk', 1, 7, 5, 14);
  placeEnemy(state, 'eel', 0, 5, 2, 11);
  placeEnemy(state, 'slinger', 0, 9, 3, 12);
  placeEnemy(state, 'husk', 2, 8, 7, 14);
  const mara = state.units.find((u) => u.name === 'Mara');
  mara.guard = true;
  const ivo = state.units.find((u) => u.name === 'Ivo');
  activate(state, ivo);
  pushLog(state, 'Mara used Bulwark on the bridge.', 'good');
  pushLog(state, 'Ivo on high rock \u2014 range 4, targets in sight.', '');
  view.hover = { x: husk.x, y: husk.y };
  view.focusUnit = husk;
  helpers.refresh();
  view.forecastInfo = { attacker: ivo, defender: husk, f: forecast(state, ivo, husk), flare: false };
}
