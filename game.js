'use strict';
/* ============================================================
   RICOCHET — The Gilded Vault
   A one-level souls-flavored pixel metroidvania platformer.
   One weapon: six bullets that ricochet. Catch them back.
   ============================================================ */

// ---------------- audio (tiny synth) ----------------
let AC = null, muted = false;
function audioInit() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (AC && AC.state === 'suspended') AC.resume();
}
function beep(f0, f1, dur, type, vol) {
  if (!AC || muted) return;
  const t = AC.currentTime;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol || 0.08, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const SFX = {
  shoot()  { beep(900, 220, .12, 'square', .07); },
  dry()    { beep(200, 150, .06, 'square', .05); },
  bounce() { beep(1300, 700, .05, 'square', .05); },
  clang()  { beep(500, 320, .12, 'sawtooth', .07); beep(1500, 900, .06, 'square', .04); },
  catch()  { beep(600, 1500, .10, 'triangle', .09); },
  pickup() { beep(500, 1000, .08, 'triangle', .07); },
  dash()   { beep(300, 90, .12, 'sawtooth', .05); },
  jump()   { beep(220, 440, .07, 'square', .03); },
  hurt()   { beep(180, 60, .25, 'sawtooth', .12); },
  ehit()   { beep(320, 120, .08, 'square', .06); },
  edie()   { beep(400, 50, .3, 'sawtooth', .09); },
  lantern(){ beep(880, 880, .4, 'sine', .06); beep(1320, 1320, .5, 'sine', .04); },
  sw()     { beep(700, 1200, .15, 'triangle', .07); },
  gate()   { beep(150, 80, .4, 'sawtooth', .08); },
  roar()   { beep(90, 40, .8, 'sawtooth', .14); beep(140, 60, .7, 'square', .08); },
  slam()   { beep(120, 40, .25, 'sawtooth', .12); },
  tele()   { beep(1000, 200, .2, 'sine', .06); },
  brk()    { beep(700, 200, .12, 'square', .07); },
  win()    { beep(523, 523, .3, 'sine', .07); setTimeout(() => beep(659, 659, .3, 'sine', .07), 200); setTimeout(() => beep(784, 1046, .6, 'sine', .08), 420); },
};

// ---------------- constants ----------------
const TILE = 8, VW = 320, VH = 180;
const TW = 304, TH = 44;
const WPX = TW * TILE, HPX = TH * TILE;

const GRAV = 820, MAXFALL = 280;
const RUN = 128, ACC = 1500, AIRACC = 1050, FRIC = 1700;
const JUMPV = -236, COYOTE = .09, JBUF = .1;
const DASHV = 268, DASHT = .13, DASHCD = .22, DASH_IFR = .16;
const WALLSLIDE = 58, WJX = 165, WJY = -222;
const BULLET_SPEED = 335, MAXAMMO = 6, MAXHP = 5;

// ---------------- canvas ----------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VW; canvas.height = VH;
ctx.imageSmoothingEnabled = false;

// ---------------- input ----------------
const keys = {};
const mouse = { x: VW / 2, y: VH / 2, down: false, clicked: false };
window.addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  if (!keys[e.code]) keys[e.code + 'P'] = true; // pressed-this-frame
  keys[e.code] = true;
  audioInit();
  if (e.code === 'KeyM') muted = !muted;
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) / r.width * VW;
  mouse.y = (e.clientY - r.top) / r.height * VH;
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) { mouse.down = true; mouse.clicked = true; } audioInit(); });
window.addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
function kp(c) { return !!keys[c + 'P']; }
function endFrameInput() { for (const k in keys) if (k.endsWith('P')) keys[k] = false; mouse.clicked = false; }

const axisL = () => (keys['ArrowLeft'] || keys['KeyA']) ? 1 : 0;
const axisR = () => (keys['ArrowRight'] || keys['KeyD']) ? 1 : 0;
const axisU = () => (keys['ArrowUp'] || keys['KeyW']) ? 1 : 0;
const axisD = () => (keys['ArrowDown'] || keys['KeyS']) ? 1 : 0;
const jumpP = () => kp('Space') || kp('KeyZ');
const jumpH = () => keys['Space'] || keys['KeyZ'];
const dashP = () => kp('ShiftLeft') || kp('ShiftRight') || kp('KeyC') || kp('KeyK');
const shootP = () => mouse.clicked || kp('KeyX') || kp('KeyJ');

// ---------------- utils ----------------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177; h = h ^ (h >> 16); return (h >>> 0) / 4294967295; }
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// ---------------- world / level ----------------
let grid = [];
function tileAt(tx, ty) { if (tx < 0 || ty < 0 || tx >= TW || ty >= TH) return '#'; return grid[ty][tx]; }
function setTile(tx, ty, c) { if (tx >= 0 && ty >= 0 && tx < TW && ty < TH) grid[ty][tx] = c; }
function isSolidChar(c) { return c === '#' || c === 'B' || c === 'D' || c === 'C'; }
function solidAtPx(px, py) { return isSolidChar(tileAt(Math.floor(px / TILE), Math.floor(py / TILE))); }
function rectHitsSolid(x, y, w, h) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 1) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 1) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
    if (isSolidChar(tileAt(tx, ty))) return true;
  return false;
}
function platRowUnder(x, w, row) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 1) / TILE);
  for (let tx = x0; tx <= x1; tx++) if (tileAt(tx, row) === '=') return true;
  return false;
}
function rectTouchesSpikes(x, y, w, h) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 1) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 1) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
    if (tileAt(tx, ty) === '^') return true;
  return false;
}

const world = {
  bullets: [], enemies: [], orbs: [], hazards: [], particles: [],
  lanterns: [], switches: [], gates: [], signs: [], spawners: [],
  boss: null, fog: false, time: 0, deaths: 0, msg: null, msgT: 0,
  addedCrystals: [], shake: 0, hitstop: 0, slowmo: 0,
};

function carve(x0, y0, x1, y1, ch) {
  ch = ch || '.';
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setTile(x, y, ch);
}
function spawner(t, tx, floorRow, dir) {
  const dims = { hollow: [10, 13], sentinel: [13, 19], wisp: [8, 8], turret: [8, 8] };
  const [w, h] = dims[t];
  world.spawners.push({ t, x: tx * TILE, y: floorRow * TILE - h, dir: dir || -1 });
}
function airSpawner(t, tx, ty, dir) {
  const dims = { wisp: [8, 8], turret: [8, 8] };
  const [w, h] = dims[t];
  world.spawners.push({ t, x: tx * TILE, y: ty * TILE, dir: dir || -1 });
}
function lantern(tx, floorRow) {
  world.lanterns.push({ x: tx * TILE, y: floorRow * TILE - 12, w: 6, h: 12, lit: false, cd: 0 });
}
function sign(tx, floorRow, lines) {
  world.signs.push({ x: tx * TILE, y: floorRow * TILE - 10, w: 6, h: 10, lines });
}
function bswitch(px, py, gid) {
  world.switches.push({ x: px, y: py, w: 6, h: 6, gid, on: false });
}
function gate(id, cells) { world.gates.push({ id, cells, open: false }); for (const [x, y] of cells) setTile(x, y, 'D'); }
function openGate(id) {
  for (const g of world.gates) if (g.id === id && !g.open) {
    g.open = true;
    for (const [x, y] of g.cells) { setTile(x, y, '.'); burst(x * TILE + 4, y * TILE + 4, 4, '#e8c25a'); }
    SFX.gate(); shake(3);
  }
}

function buildLevel() {
  grid = []; for (let y = 0; y < TH; y++) grid.push(new Array(TW).fill('#'));
  world.lanterns = []; world.switches = []; world.gates = []; world.signs = []; world.spawners = [];
  world.addedCrystals = [];

  // --- A: awakening hall (floor row 36) ---
  carve(1, 24, 40, 35);
  lantern(8, 36);
  sign(4, 36,  ['A / D — move', 'SPACE — jump (hold: higher)']);
  sign(14, 36, ['SHIFT — dash-roll', '(brief invulnerability)']);
  sign(22, 36, ['CLICK — fire toward cursor', 'six bullets. no more are given.', 'catch them as they ricochet,', 'or gather them where they fall.']);
  carve(31, 30, 32, 35, 'C'); // practice crystal pillar
  sign(28, 36, ['crystal never dulls a shot.', 'stone always does.']);
  spawner('hollow', 37, 36);

  // --- B: sunken corridor (floor row 38) ---
  carve(40, 26, 77, 37);
  carve(48, 38, 53, 41); for (let x = 48; x <= 53; x++) setTile(x, 41, '^');
  carve(50, 36, 51, 36, '=');
  spawner('hollow', 58, 38); spawner('hollow', 66, 38);
  airSpawner('wisp', 62, 30);
  carve(68, 38, 71, 41); for (let x = 68; x <= 71; x++) setTile(x, 41, '^');
  lantern(74, 38);

  // --- C: the shaft ---
  carve(79, 10, 89, 37);
  const shelves = [[80,83,34],[86,89,31],[80,83,28],[86,89,25],[80,83,22],[86,89,19],[80,83,16],[86,89,13]];
  for (const [a,b,r] of shelves) carve(a, r, b, r, '=');
  bswitch(80 * TILE + 1, 12 * TILE, 1);
  sign(82, 38, ['a sigil seals the high door.', 'lead will wake it.']);
  carve(90, 11, 114, 15);            // high corridor, floor row 16
  gate(1, [[92,11],[92,12],[92,13],[92,14],[92,15]]);
  spawner('hollow', 101, 16);
  airSpawner('turret', 106, 11);
  carve(108, 16, 114, 37);           // drop shaft
  carve(109, 22, 111, 22, '='); carve(112, 27, 114, 27, '='); carve(108, 32, 110, 32, '=');
  airSpawner('wisp', 111, 20);

  // --- D: sentinel gauntlet (floor row 38) ---
  carve(114, 30, 170, 37);
  carve(126, 33, 127, 37, '#');       // floor pillar
  carve(141, 30, 142, 33, '#');       // hanging pillar
  spawner('hollow', 120, 38);
  spawner('sentinel', 133, 38, -1);
  spawner('sentinel', 152, 38, -1);
  sign(130, 38, ['the gilded ones shield their face.', 'strike the back — or bank a shot.']);
  carve(157, 34, 160, 37);            // secret pocket
  for (let y = 34; y <= 37; y++) setTile(156, y, 'B');
  sign(159, 38, ['a mason hid here while the vault', 'sealed itself. he is still hiding.']);
  lantern(164, 38);

  // --- E: crystal cavern (floor row 38, low ceiling) ---
  carve(170, 27, 209, 37);
  for (let x = 178; x <= 195; x++) setTile(x, 37, '^');
  carve(178, 34, 181, 34, '='); carve(184, 31, 186, 31, '='); carve(189, 34, 192, 34, '=');
  carve(183, 27, 183, 28, 'C'); carve(191, 27, 191, 28, 'C');
  airSpawner('turret', 187, 27);
  airSpawner('wisp', 181, 29); airSpawner('wisp', 193, 29);
  carve(204, 23, 206, 25);            // switch pocket above ceiling
  setTile(205, 26, '.');              // slit
  bswitch(205 * TILE + 1, 24 * TILE, 2);
  sign(200, 38, ['the gate answers from above.', 'send a shot through the gap.']);
  carve(210, 27, 213, 37);
  gate(2, (() => { const c = []; for (let y = 27; y <= 37; y++) c.push([210, y]); return c; })());

  // --- F: processional (floor row 38) ---
  carve(211, 28, 247, 37);
  spawner('hollow', 222, 38); spawner('hollow', 227, 38);
  spawner('sentinel', 236, 38, -1);
  airSpawner('wisp', 232, 30);
  lantern(241, 38);
  sign(244, 38, ['beyond waits the GILDED WARDEN,', 'keeper of the vault.', 'rest, knight. count your six.']);

  // --- arena ---
  carve(248, 13, 298, 37);
}

// fog-gate cells for the arena entrance
const FOG_CELLS = (() => { const c = []; for (let y = 13; y <= 37; y++) c.push([249, y]); return c; })();

// ---------------- particles / fx ----------------
function burst(x, y, n, col, spd) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = (spd || 60) * (0.4 + Math.random());
    world.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.35 + Math.random() * 0.4, col, size: Math.random() < 0.4 ? 2 : 1, grav: 220 });
  }
}
function shake(n) { world.shake = Math.max(world.shake, n); }
function hitstop(t) { world.hitstop = Math.max(world.hitstop, t); }
function showMsg(a, b, t) { world.msg = { a, b }; world.msgT = t || 2.2; }

// ---------------- player ----------------
const player = {
  x: 0, y: 0, w: 8, h: 13, vx: 0, vy: 0, rx: 0, ry: 0,
  face: 1, onGround: false, coyote: 0, jbuf: 0, jumping: false,
  dashT: 0, dashCd: 0, dashes: 1, dvx: 0, dvy: 0, ifr: 0, dashIfr: 0,
  hp: MAXHP, ammo: MAXAMMO, dropT: 0, anim: 0, dead: false, deadT: 0,
  wallDir: 0, aimA: 0, muzzle: 0,
};
let checkpoint = { x: 0, y: 0 };

function moveX(e, amount) {
  e.rx += amount; let mv = Math.round(e.rx);
  if (mv !== 0) {
    e.rx -= mv; const s = Math.sign(mv);
    while (mv !== 0) {
      if (!rectHitsSolid(e.x + s, e.y, e.w, e.h)) { e.x += s; mv -= s; }
      else { e.vx = 0; return true; }
    }
  }
  return false;
}
function moveY(e, amount, dropThrough) {
  e.ry += amount; let mv = Math.round(e.ry);
  if (mv !== 0) {
    e.ry -= mv; const s = Math.sign(mv);
    while (mv !== 0) {
      if (s > 0) {
        const bottom = e.y + e.h;
        if (bottom % TILE === 0 && !dropThrough && platRowUnder(e.x, e.w, bottom / TILE)) { e.vy = 0; return true; }
      }
      if (!rectHitsSolid(e.x, e.y + s, e.w, e.h)) { e.y += s; mv -= s; }
      else { e.vy = 0; return true; }
    }
  }
  return false;
}
function grounded(e, dropThrough) {
  if (rectHitsSolid(e.x, e.y + 1, e.w, e.h)) return true;
  const bottom = e.y + e.h;
  return bottom % TILE === 0 && !dropThrough && platRowUnder(e.x, e.w, bottom / TILE);
}
function wallAt(e, dir) { return rectHitsSolid(e.x + dir, e.y, e.w, e.h); }

function hurtPlayer(d, srcx) {
  if (player.ifr > 0 || player.dashIfr > 0 || player.dead || state !== 'play') return;
  player.hp -= d; player.ifr = 1.0;
  player.vx = (player.x + 4 < srcx ? -1 : 1) * 130; player.vy = -130;
  SFX.hurt(); shake(4); hitstop(0.05);
  burst(player.x + 4, player.y + 6, 8, '#d84a4a');
  if (player.hp <= 0) killPlayer();
}
function killPlayer() {
  player.dead = true; player.deadT = 0; world.deaths++;
  showMsg('YOU DIED', null, 2.4);
  SFX.edie(); shake(6);
  burst(player.x + 4, player.y + 6, 20, '#d84a4a', 90);
}

function respawn() {
  player.x = checkpoint.x; player.y = checkpoint.y;
  player.vx = 0; player.vy = 0; player.rx = 0; player.ry = 0;
  player.hp = MAXHP; player.ammo = MAXAMMO; player.dead = false; player.ifr = 1.2;
  player.dashT = 0; player.dashes = 1;
  world.bullets = []; world.orbs = []; world.hazards = [];
  respawnEnemies();
  resetBossIfAlive();
  cam.x = clamp(player.x - VW / 2, 0, WPX - VW);
  cam.y = clamp(player.y - VH / 2, 0, HPX - VH);
}
function respawnEnemies() {
  world.enemies = world.spawners.map(s => makeEnemy(s));
}
function restAtLantern(l) {
  checkpoint = { x: l.x, y: l.y + l.h - player.h };
  player.hp = MAXHP; player.ammo = MAXAMMO;
  world.bullets = []; world.orbs = []; world.hazards = [];
  respawnEnemies();
  l.lit = true;
  showMsg('LANTERN LIT', 'vigor restored — the vault stirs again', 2.4);
  SFX.lantern();
  burst(l.x + 3, l.y + 3, 12, '#f0b840', 40);
}

// ---------------- bullets ----------------
function shoot() {
  if (player.ammo <= 0) { SFX.dry(); return; }
  player.ammo--;
  const cx = player.x + 4, cy = player.y + 5;
  const wx = mouse.x + cam.x, wy = mouse.y + cam.y;
  let dx = wx - cx, dy = wy - cy;
  const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
  world.bullets.push({
    x: cx + dx * 5, y: cy + dy * 5, vx: dx * BULLET_SPEED, vy: dy * BULLET_SPEED,
    state: 'fly', bounces: 0, grace: 0.07, life: 0, rest: false, trail: [],
  });
  player.muzzle = 0.06; player.aimA = Math.atan2(dy, dx);
  player.vx -= dx * 14;
  SFX.shoot();
  burst(cx + dx * 6, cy + dy * 6, 3, '#ffd27a', 40);
}

function reflectOffTile(b, px, py) {
  // decide face using previous position vs tile bounds
  const tx = Math.floor(b.x / TILE), ty = Math.floor(b.y / TILE);
  const x0 = tx * TILE, y0 = ty * TILE;
  const hx = px < x0 || px >= x0 + TILE;
  const hy = py < y0 || py >= y0 + TILE;
  if (hx && !hy) b.vx = -b.vx;
  else if (hy && !hx) b.vy = -b.vy;
  else { b.vx = -b.vx; b.vy = -b.vy; }
}

function updateBullet(b, dt) {
  b.life += dt; if (b.grace > 0) b.grace -= dt;
  b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 6) b.trail.shift();

  if (b.state === 'fly') {
    const spd = Math.hypot(b.vx, b.vy);
    const steps = Math.max(1, Math.ceil(spd * dt / 3));
    for (let i = 0; i < steps; i++) {
      const px = b.x, py = b.y;
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      if (b.x < 2 || b.x > WPX - 2 || b.y < 2 || b.y > HPX - 2) { b.x = px; b.y = py; toDrop(b); return; }
      const tx = Math.floor(b.x / TILE), ty = Math.floor(b.y / TILE);
      const c = tileAt(tx, ty);
      if (isSolidChar(c)) {
        if (c === 'B') {
          setTile(tx, ty, '.');
          burst(tx * TILE + 4, ty * TILE + 4, 8, '#9a8a6a');
          SFX.brk(); shake(2);
          b.vx *= 0.55; b.vy *= 0.55; b.bounces++;
        } else {
          reflectOffTile(b, px, py);
          b.x = px; b.y = py;
          b.bounces++;
          if (c !== 'C') { b.vx *= 0.72; b.vy *= 0.72; SFX.bounce(); }
          else { SFX.sw(); }
          burst(b.x, b.y, 3, c === 'C' ? '#7de0e8' : '#c8b060', 50);
        }
        break;
      }
    }
    const ns = Math.hypot(b.vx, b.vy);
    if (ns < 95 || b.bounces >= 6) toDrop(b);
    // hit enemies
    bulletVsEnemies(b);
    // catch mid-air on reflected path
    if (b.bounces >= 1 && b.grace <= 0 && !player.dead) {
      const pr = { x: player.x - 6, y: player.y - 6, w: player.w + 12, h: player.h + 12 };
      if (b.x > pr.x && b.x < pr.x + pr.w && b.y > pr.y && b.y < pr.y + pr.h) {
        catchBullet(b, true); return;
      }
    }
  } else { // dropped
    b.vy = Math.min(b.vy + GRAV * 0.65 * dt, 240);
    b.vx *= (1 - 2.2 * dt);
    const px = b.x, py = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (solidAtPx(b.x, b.y)) {
      reflectOffTile(b, px, py); // flips velocity away from the surface
      b.x = px; b.y = py;
      b.vx *= 0.5; b.vy *= 0.45;
      if (Math.abs(b.vy) < 35) { b.vy = 0; b.vx = 0; b.rest = true; }
    }
    if (b.y > HPX - 3) { b.y = HPX - 3; b.vy = 0; b.vx = 0; b.rest = true; }
    if (!player.dead) {
      const pr = { x: player.x - 5, y: player.y - 5, w: player.w + 10, h: player.h + 10 };
      if (b.x > pr.x && b.x < pr.x + pr.w && b.y > pr.y && b.y < pr.y + pr.h) { catchBullet(b, false); return; }
    }
  }
}
function toDrop(b) { if (b.state !== 'drop') { b.state = 'drop'; b.vx *= 0.4; b.vy = Math.min(b.vy * 0.3, 40); } }
function catchBullet(b, midair) {
  b.dead = true; player.ammo = Math.min(MAXAMMO, player.ammo + 1);
  if (midair) { SFX.catch(); hitstop(0.03); burst(b.x, b.y, 6, '#8ef0c0', 70); }
  else { SFX.pickup(); burst(b.x, b.y, 4, '#ffd27a', 40); }
}
function bulletDamage(b) { return b.bounces > 0 ? 3 : 2; }

function bulletVsEnemies(b) {
  if (b.state !== 'fly' || b.dead) return;
  const box = { x: b.x - 2, y: b.y - 2, w: 4, h: 4 };
  for (const e of world.enemies) {
    if (e.dead || !overlap(box, e)) continue;
    const dx = (b.x) - (e.x + e.w / 2), dy = (b.y) - (e.y + e.h / 2);
    const horiz = Math.abs(dx) * e.h > Math.abs(dy) * e.w;
    // sentinel front shield
    if (e.t === 'sentinel' && horiz && Math.sign(b.vx) === -e.dir && e.st !== 'stagger') {
      if (horiz) b.vx = -b.vx; else b.vy = -b.vy;
      b.bounces++; b.vx *= 0.85; b.vy *= 0.85;
      SFX.clang(); burst(b.x, b.y, 4, '#ffe9a0', 60);
      return;
    }
    let dmg = bulletDamage(b);
    if (e.t === 'sentinel' && horiz && Math.sign(b.vx) === e.dir) dmg = Math.round(dmg * 1.5); // back hit
    damageEnemy(e, dmg, b.x);
    if (horiz) b.vx = -b.vx; else b.vy = -b.vy;
    b.vx *= 0.8; b.vy *= 0.8; b.bounces++;
    burst(b.x, b.y, 4, '#ff9a5a', 60);
    return;
  }
  // boss
  const bo = world.boss;
  if (bo && bo.started && !bo.dead && overlap(box, bo)) {
    const dx = b.x - (bo.x + bo.w / 2);
    const horiz = Math.abs(dx) * bo.h > Math.abs(b.y - (bo.y + bo.h / 2)) * bo.w;
    if (bo.shield && horiz && Math.sign(b.vx) === -bo.dir) {
      b.vx = -b.vx; b.bounces++; b.vx *= 0.85; b.vy *= 0.85;
      SFX.clang(); burst(b.x, b.y, 5, '#ffe9a0', 70);
      return;
    }
    let dmg = bulletDamage(b);
    if (horiz && Math.sign(b.vx) === bo.dir) dmg *= 1.5;   // rear armor gap
    if (bo.core) dmg *= 2;                                  // exposed core
    damageBoss(dmg, b.x);
    if (horiz) b.vx = -b.vx; else b.vy = -b.vy;
    b.vx *= 0.8; b.vy *= 0.8; b.bounces++;
    burst(b.x, b.y, 5, '#ffb060', 70);
    return;
  }
  // orbs: bullets pop them and keep flying
  for (const o of world.orbs) {
    if (!o.dead && Math.hypot(o.x - b.x, o.y - b.y) < 6) {
      o.dead = true; burst(o.x, o.y, 5, '#c07ae0', 55); SFX.ehit();
    }
  }
}

// ---------------- enemies ----------------
function makeEnemy(s) {
  const base = { t: s.t, x: s.x, y: s.y, vx: 0, vy: 0, rx: 0, ry: 0, dir: s.dir, hp: 1, flash: 0, dead: false, st: 'idle', tm: 0, home: { x: s.x, y: s.y }, onGround: false };
  if (s.t === 'hollow')   Object.assign(base, { w: 10, h: 13, hp: 4 });
  if (s.t === 'sentinel') Object.assign(base, { w: 13, h: 19, hp: 10 });
  if (s.t === 'wisp')     Object.assign(base, { w: 8, h: 8, hp: 2, ph: Math.random() * 6 });
  if (s.t === 'turret')   Object.assign(base, { w: 8, h: 8, hp: 4, tm: 1 });
  return base;
}
function damageEnemy(e, d, srcx) {
  e.hp -= d; e.flash = 0.12; SFX.ehit(); hitstop(0.02);
  if (e.t === 'sentinel') { e.st = 'stagger'; e.tm = Math.max(e.tm, 0.25); }
  if (e.hp <= 0) {
    e.dead = true; SFX.edie(); burst(e.x + e.w / 2, e.y + e.h / 2, 12, '#b0a080', 80); shake(2);
    if (e.boss && world.boss) world.boss.summons = Math.max(0, world.boss.summons - 1);
  }
}
function updateEnemy(e, dt) {
  if (e.flash > 0) e.flash -= dt;
  const pcx = player.x + 4, pcy = player.y + 6;
  const ecx = e.x + e.w / 2, ecy = e.y + e.h / 2;
  const dist = Math.hypot(pcx - ecx, pcy - ecy);

  if (e.t === 'hollow') {
    e.vy = Math.min(e.vy + GRAV * dt, MAXFALL);
    if (e.st === 'idle') {
      e.vx = e.dir * 22;
      // turn at walls / edges
      if (wallAt(e, e.dir) || !rectHitsSolid(e.x + (e.dir > 0 ? e.w + 1 : -2), e.y + e.h + 1, 1, 1)) e.dir *= -1;
      if (dist < 55 && Math.abs(pcy - ecy) < 22) { e.st = 'wind'; e.tm = 0.38; e.dir = pcx > ecx ? 1 : -1; e.vx = 0; }
    } else if (e.st === 'wind') {
      e.vx = 0; e.tm -= dt;
      if (e.tm <= 0) { e.st = 'lunge'; e.tm = 0.32; e.vx = e.dir * 175; }
    } else if (e.st === 'lunge') {
      e.tm -= dt; if (e.tm <= 0 || wallAt(e, e.dir)) { e.st = 'rest'; e.tm = 0.7; e.vx = 0; }
    } else { e.vx = 0; e.tm -= dt; if (e.tm <= 0) e.st = 'idle'; }
    moveX(e, e.vx * dt); moveY(e, e.vy * dt, true);
  }

  else if (e.t === 'sentinel') {
    e.vy = Math.min(e.vy + GRAV * dt, MAXFALL);
    if (e.st === 'stagger') { e.tm -= dt; e.vx = 0; if (e.tm <= 0) e.st = 'idle'; }
    else if (e.st === 'idle') {
      if (dist < 95) { e.dir = pcx > ecx ? 1 : -1; e.vx = e.dir * 16; } else e.vx = 0;
      if (dist < 24 && Math.abs(pcy - ecy) < 20) { e.st = 'wind'; e.tm = 0.5; e.vx = 0; }
    } else if (e.st === 'wind') {
      e.tm -= dt; if (e.tm <= 0) { e.st = 'swing'; e.tm = 0.18; }
    } else if (e.st === 'swing') {
      e.tm -= dt;
      const hb = { x: e.dir > 0 ? e.x + e.w : e.x - 17, y: e.y + 2, w: 17, h: 15 };
      if (overlap(hb, player)) hurtPlayer(1, ecx);
      if (e.tm <= 0) { e.st = 'rest'; e.tm = 0.8; }
    } else { e.tm -= dt; e.vx = 0; if (e.tm <= 0) e.st = 'idle'; }
    moveX(e, e.vx * dt); moveY(e, e.vy * dt, true);
  }

  else if (e.t === 'wisp') {
    e.ph += dt * 3;
    if (e.st === 'idle') {
      e.x = e.home.x + Math.cos(e.ph * 0.6) * 14;
      e.y = e.home.y + Math.sin(e.ph) * 6;
      if (dist < 70) { e.st = 'wind'; e.tm = 0.4; }
    } else if (e.st === 'wind') {
      e.tm -= dt; e.y += Math.sin(e.ph * 5) * 0.5;
      if (e.tm <= 0) {
        e.st = 'dive'; e.tm = 0.7;
        const d = Math.hypot(pcx - ecx, pcy - ecy) || 1;
        e.vx = (pcx - ecx) / d * 140; e.vy = (pcy - ecy) / d * 140;
      }
    } else if (e.st === 'dive') {
      e.tm -= dt;
      const px = e.x, py = e.y;
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (rectHitsSolid(e.x, e.y, e.w, e.h)) { e.x = px; e.y = py; e.vx *= -0.5; e.vy *= -0.5; e.tm = Math.min(e.tm, 0.15); }
      if (e.tm <= 0) { e.st = 'ret'; }
    } else { // return home
      const d = Math.hypot(e.home.x - e.x, e.home.y - e.y);
      if (d < 4) { e.st = 'idle'; }
      else { e.x += (e.home.x - e.x) / d * 55 * dt; e.y += (e.home.y - e.y) / d * 55 * dt; }
    }
  }

  else if (e.t === 'turret') {
    e.tm -= dt;
    if (dist < 130 && e.tm <= 0) {
      e.tm = 1.7;
      const d = dist || 1;
      world.orbs.push({ x: ecx, y: ecy, vx: (pcx - ecx) / d * 88, vy: (pcy - ecy) / d * 88, r: 3, life: 6, dead: false });
      SFX.sw();
    }
  }

  // contact damage
  if (!e.dead && e.t !== 'turret' && overlap(e, player)) hurtPlayer(1, ecx);
  else if (e.t === 'turret' && overlap(e, player)) hurtPlayer(1, ecx);
}

// ---------------- boss: THE GILDED WARDEN ----------------
function makeBoss() {
  return {
    x: 284 * TILE, y: 38 * TILE - 30, w: 20, h: 30, vx: 0, vy: 0, rx: 0, ry: 0,
    dir: -1, hp: 110, max: 110, phase: 1, started: false, dead: false,
    st: 'idle', t: 1, atk: null, shield: false, core: false, flash: 0,
    summons: 0, deathT: 0, jx: 0, jy: 0, novaT: 0,
  };
}
function resetBossIfAlive() {
  const b = world.boss;
  if (b && b.dead) return;
  world.boss = makeBoss();
  if (world.fog) { for (const [x, y] of FOG_CELLS) setTile(x, y, '.'); world.fog = false; }
  for (const [x, y] of world.addedCrystals) setTile(x, y, '.');
  world.addedCrystals = [];
}
function damageBoss(d, srcx) {
  const b = world.boss;
  if (!b || b.dead || b.st === 'roar') return;
  b.hp -= d; b.flash = 0.12; SFX.ehit(); hitstop(0.02);
  if (b.hp <= b.max * 2 / 3 && b.phase === 1) bossPhase(2);
  else if (b.hp <= b.max / 3 && b.phase === 2) bossPhase(3);
  if (b.hp <= 0) {
    b.dead = true; b.deathT = 0; b.shield = false; b.core = false;
    world.orbs = []; world.hazards = [];
    SFX.roar(); shake(8); world.slowmo = 0.9;
    burst(b.x + b.w / 2, b.y + b.h / 2, 40, '#ffd27a', 120);
    showMsg('THE WARDEN FALLS', 'the vault is still', 3.5);
    for (const [x, y] of FOG_CELLS) setTile(x, y, '.');
    world.fog = false;
    setTimeout(() => SFX.win(), 600);
  }
}
function bossPhase(p) {
  const b = world.boss;
  b.phase = p; b.st = 'roar'; b.t = 1.2; b.shield = false; b.core = false;
  world.orbs = []; world.hazards = [];
  SFX.roar(); shake(6);
  if (p === 2) {
    for (let y = 24; y <= 29; y++) { setTile(258, y, 'C'); setTile(288, y, 'C'); world.addedCrystals.push([258, y], [288, y]); }
    showMsg(null, 'crystal answers gold — use it', 2.2);
  }
  if (p === 3) showMsg(null, 'the Warden burns', 2.2);
}
function bossPick(b, dist) {
  const p = b.phase;
  const pool = [];
  if (dist < 45) pool.push('swipe', 'swipe', 'shield');
  pool.push('slam', 'fan');
  if (p >= 2) { pool.push('dash', 'rain'); if (b.summons < 2) pool.push('summon'); }
  if (p >= 3) { pool.push('nova', 'dash', 'rain'); }
  if (p === 1 && dist >= 45) pool.push('shield');
  return pool[Math.floor(Math.random() * pool.length)];
}
const TELL = { swipe: .32, slam: .42, fan: .5, shield: .25, dash: .45, rain: .5, summon: .4, nova: .6 };
function updateBoss(b, dt) {
  if (b.flash > 0) b.flash -= dt;
  const pcx = player.x + 4, ecx = b.x + b.w / 2, ecy = b.y + b.h / 2;
  const dist = Math.abs(pcx - ecx);

  if (!b.started) {
    if (!player.dead && player.x > 254 * TILE) {
      b.started = true; b.st = 'roar'; b.t = 1.4;
      for (const [x, y] of FOG_CELLS) setTile(x, y, 'D');
      world.fog = true;
      showMsg('THE GILDED WARDEN', 'keeper of the vault', 2.6);
      SFX.roar(); shake(5);
    }
    return;
  }
  if (b.dead) {
    b.deathT += dt;
    if (b.deathT < 2.5 && Math.random() < 0.3) burst(b.x + Math.random() * b.w, b.y + Math.random() * b.h, 3, '#ffd27a', 60);
    b.vy = Math.min(b.vy + GRAV * dt, MAXFALL);
    moveY(b, b.vy * dt, true);
    return;
  }

  const speedMul = b.phase === 3 ? 1.3 : 1;
  b.t -= dt * (b.st === 'tell' ? speedMul : 1);

  if (b.st === 'roar') {
    if (b.t <= 0) { b.st = 'idle'; b.t = 0.6; }
  }
  else if (b.st === 'idle') {
    b.dir = pcx > ecx ? 1 : -1;
    b.vx = b.dir * 26 * speedMul;
    b.vy = Math.min(b.vy + GRAV * dt, MAXFALL);
    moveX(b, b.vx * dt); moveY(b, b.vy * dt, true);
    if (b.t <= 0) { b.atk = bossPick(b, dist); b.st = 'tell'; b.t = TELL[b.atk]; b.vx = 0; if (b.atk === 'shield') b.shield = true; }
  }
  else if (b.st === 'tell') {
    b.vy = Math.min(b.vy + GRAV * dt, MAXFALL); moveY(b, b.vy * dt, true);
    if (b.t <= 0) startAttack(b);
  }
  else if (b.st === 'act') {
    actAttack(b, dt);
  }
  else if (b.st === 'recover') {
    b.shield = false; b.core = b.core && b.t > 0;
    b.vy = Math.min(b.vy + GRAV * dt, MAXFALL); moveY(b, b.vy * dt, true);
    if (b.t <= 0) { b.core = false; b.st = 'idle'; b.t = b.phase === 3 ? 0.35 : b.phase === 2 ? 0.55 : 0.75; }
  }

  // contact damage
  if (overlap(b, player)) hurtPlayer(1, ecx);
}
function startAttack(b) {
  const pcx = player.x + 4, pcy = player.y + 6, ecx = b.x + b.w / 2;
  b.st = 'act'; b.t = 0;
  switch (b.atk) {
    case 'swipe': b.t = 0.2; break;
    case 'slam': {
      const T = 0.55;
      b.jx = clamp((pcx - ecx) / T, -260, 260);
      b.vy = -170; b.vx = b.jx; b.t = 3; SFX.jump(); break;
    }
    case 'fan': {
      const n = b.phase === 1 ? 3 : b.phase === 2 ? 5 : 7;
      const base = Math.atan2(pcy - (b.y + 8), pcx - ecx);
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * 0.22;
        world.orbs.push({ x: ecx, y: b.y + 8, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, r: 3, life: 5, dead: false });
      }
      SFX.sw(); b.st = 'recover'; b.t = 0.6; break;
    }
    case 'shield': b.shield = true; b.t = 1.5; break;
    case 'dash': {
      b.dir = pcx > ecx ? 1 : -1;
      b.vx = b.dir * 290; b.t = 1.1; SFX.dash(); break;
    }
    case 'rain': {
      const n = b.phase === 3 ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const x = (252 + Math.random() * 44) * TILE;
        const tx = i === 0 ? player.x + 4 : x; // one always targets player
        world.hazards.push({ type: 'mark', x: tx, y: 13 * TILE, life: 0.55 });
      }
      b.st = 'recover'; b.t = 0.7; break;
    }
    case 'summon': {
      for (let i = 0; i < 2; i++) {
        const e = makeEnemy({ t: 'wisp', x: (i ? 258 : 288) * TILE, y: 20 * TILE, dir: -1 });
        e.boss = true; world.enemies.push(e); b.summons++;
      }
      burst(258 * TILE, 20 * TILE, 8, '#8ab0f0'); burst(288 * TILE, 20 * TILE, 8, '#8ab0f0');
      SFX.tele(); b.st = 'recover'; b.t = 0.8; break;
    }
    case 'nova': {
      burst(ecx, b.y + b.h / 2, 12, '#ffd27a', 80);
      b.x = 273 * TILE - b.w / 2; b.y = 38 * TILE - b.h; b.rx = 0; b.ry = 0;
      burst(b.x + b.w / 2, b.y + b.h / 2, 12, '#ffd27a', 80);
      SFX.tele(); b.core = true; b.novaT = 0; b.t = 2.2; break;
    }
  }
}
function actAttack(b, dt) {
  const ecx = b.x + b.w / 2;
  b.t -= dt;
  switch (b.atk) {
    case 'swipe': {
      const hb = { x: b.dir > 0 ? b.x + b.w : b.x - 22, y: b.y + 4, w: 22, h: 22 };
      if (overlap(hb, player)) hurtPlayer(1, ecx);
      if (b.t <= 0) { b.st = 'recover'; b.t = 0.5; }
      break;
    }
    case 'slam': {
      b.vy = Math.min(b.vy + GRAV * dt, 340);
      moveX(b, b.vx * dt);
      const landed = moveY(b, b.vy * dt, true) && b.vy >= 0;
      if (grounded(b) && b.vy >= 0) {
        SFX.slam(); shake(6); hitstop(0.04);
        const fy = b.y + b.h - 8;
        world.hazards.push({ type: 'wave', x: b.x - 4, y: fy, vx: -145, w: 6, h: 8, life: 1.3 });
        world.hazards.push({ type: 'wave', x: b.x + b.w - 2, y: fy, vx: 145, w: 6, h: 8, life: 1.3 });
        burst(b.x + b.w / 2, b.y + b.h, 10, '#c8b060', 80);
        b.st = 'recover'; b.t = 0.6; b.vx = 0;
      } else if (b.t <= 0) { b.st = 'recover'; b.t = 0.4; }
      break;
    }
    case 'shield': {
      b.shield = true;
      if (b.t <= 0) { // counter lunge
        b.atk = 'lunge'; b.dir = (player.x + 4) > ecx ? 1 : -1; b.vx = b.dir * 240; b.t = 0.28;
      }
      break;
    }
    case 'lunge': {
      moveX(b, b.vx * dt);
      const hb = { x: b.dir > 0 ? b.x + b.w - 2 : b.x - 16, y: b.y + 4, w: 18, h: 20 };
      if (overlap(hb, player)) hurtPlayer(1, ecx);
      if (b.t <= 0) { b.shield = false; b.st = 'recover'; b.t = 0.5; b.vx = 0; }
      break;
    }
    case 'dash': {
      const hitWall = moveX(b, b.vx * dt);
      b.vy = Math.min(b.vy + GRAV * dt, MAXFALL); moveY(b, b.vy * dt, true);
      const hb = { x: b.dir > 0 ? b.x + b.w - 2 : b.x - 14, y: b.y + 2, w: 16, h: b.h - 2 };
      if (overlap(hb, player)) hurtPlayer(1, ecx);
      if (Math.random() < 0.5) burst(ecx - b.dir * 8, b.y + b.h - 4, 1, '#ffd27a', 20);
      if (hitWall || b.t <= 0) { b.st = 'recover'; b.t = 0.55; b.vx = 0; if (hitWall) { shake(4); SFX.slam(); } }
      break;
    }
    case 'nova': {
      b.novaT += dt;
      if (b.novaT > 1 && !b.fired1) {
        b.fired1 = true;
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * Math.PI * 2;
          world.orbs.push({ x: ecx, y: b.y + 10, vx: Math.cos(a) * 75, vy: Math.sin(a) * 75, r: 3, life: 4, dead: false });
        }
        SFX.sw(); shake(3);
      }
      if (b.novaT > 1.5 && !b.fired2) {
        b.fired2 = true;
        for (let i = 0; i < 10; i++) {
          const a = (i + 0.5) / 10 * Math.PI * 2;
          world.orbs.push({ x: ecx, y: b.y + 10, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, r: 3, life: 4, dead: false });
        }
        SFX.sw();
      }
      if (b.t <= 0) { b.fired1 = b.fired2 = false; b.st = 'recover'; b.t = 0.8; /* core stays open during recover */ b.core = true; }
      break;
    }
    default: b.st = 'recover'; b.t = 0.4;
  }
}

// ---------------- hazards & orbs ----------------
function updateHazards(dt) {
  for (const h of world.hazards) {
    h.life -= dt;
    if (h.type === 'wave') {
      h.x += h.vx * dt;
      if (rectHitsSolid(h.x, h.y, h.w, h.h) && rectHitsSolid(h.x, h.y - 2, h.w, 2)) h.life = 0;
      if (overlap(h, player)) { hurtPlayer(1, h.x); h.life = 0; }
      if (Math.random() < 0.4) burst(h.x + 3, h.y + 6, 1, '#c8b060', 20);
    } else if (h.type === 'mark') {
      if (h.life <= 0) {
        world.hazards.push({ type: 'shard', x: h.x - 2, y: 13 * TILE + 2, w: 4, h: 10, vy: 215, life: 4 });
        h.dead = true;
      }
    } else if (h.type === 'shard') {
      h.y += h.vy * dt;
      if (rectHitsSolid(h.x, h.y + h.h, h.w, 1)) { burst(h.x + 2, h.y + h.h, 6, '#e8d0a0', 60); h.life = 0; }
      if (overlap(h, player)) { hurtPlayer(1, h.x); h.life = 0; }
    }
  }
  world.hazards = world.hazards.filter(h => h.life > 0 && !h.dead);

  for (const o of world.orbs) {
    o.life -= dt;
    o.x += o.vx * dt; o.y += o.vy * dt;
    if (solidAtPx(o.x, o.y)) { o.dead = true; burst(o.x, o.y, 4, '#c07ae0', 40); }
    if (Math.hypot(o.x - (player.x + 4), o.y - (player.y + 6)) < 7) { hurtPlayer(1, o.x); o.dead = true; }
  }
  world.orbs = world.orbs.filter(o => !o.dead && o.life > 0);
}

// ---------------- player update ----------------
function updatePlayer(dt) {
  const p = player;
  if (p.dead) { p.deadT += dt; if (p.deadT > 2.2) respawn(); return; }

  const ax = axisR() - axisL();
  const drop = axisD() > 0;
  if (p.ifr > 0) p.ifr -= dt;
  if (p.dashIfr > 0) p.dashIfr -= dt;
  if (p.dashCd > 0) p.dashCd -= dt;
  if (p.muzzle > 0) p.muzzle -= dt;
  if (p.dropT > 0) p.dropT -= dt;

  p.onGround = grounded(p, p.dropT > 0);
  if (p.onGround) { p.coyote = COYOTE; p.dashes = 1; }
  else p.coyote -= dt;

  // wall detection
  p.wallDir = 0;
  if (!p.onGround) {
    if (ax > 0 && wallAt(p, 1)) p.wallDir = 1;
    else if (ax < 0 && wallAt(p, -1)) p.wallDir = -1;
  }

  if (jumpP()) p.jbuf = JBUF; else p.jbuf -= dt;

  // dash
  if (dashP() && p.dashCd <= 0 && p.dashes > 0 && p.dashT <= 0) {
    let dx = ax, dy = axisD() - axisU();
    if (dx === 0 && dy === 0) dx = p.face;
    const l = Math.hypot(dx, dy);
    p.dvx = dx / l * DASHV; p.dvy = dy / l * DASHV;
    p.dashT = DASHT; p.dashCd = DASHCD; p.dashIfr = DASH_IFR; p.dashes--;
    p.vy = 0; SFX.dash(); shake(1);
    burst(p.x + 4, p.y + 7, 5, '#8ef0c0', 30);
  }

  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vx = p.dvx; p.vy = p.dvy;
    if (Math.random() < 0.8) world.particles.push({ x: p.x + 4, y: p.y + 7, vx: 0, vy: 0, life: 0.25, col: '#6ad0a8', size: 2, grav: 0 });
    if (p.dashT <= 0) { p.vx = clamp(p.vx, -150, 150); p.vy = Math.min(p.vy, 80); }
  } else {
    // horizontal
    const acc = p.onGround ? ACC : AIRACC;
    if (ax !== 0) {
      p.vx += ax * acc * dt;
      p.vx = clamp(p.vx, -RUN, RUN);
      p.face = ax;
    } else {
      const f = (p.onGround ? FRIC : FRIC * 0.35) * dt;
      if (Math.abs(p.vx) <= f) p.vx = 0; else p.vx -= Math.sign(p.vx) * f;
    }
    // gravity + wall slide
    p.vy = Math.min(p.vy + GRAV * dt, MAXFALL);
    if (p.wallDir !== 0 && p.vy > WALLSLIDE) {
      p.vy = WALLSLIDE;
      if (Math.random() < 0.3) burst(p.x + (p.wallDir > 0 ? 8 : 0), p.y + 8, 1, '#9a8a6a', 15);
    }
    // jump
    if (p.jbuf > 0) {
      if (p.coyote > 0) {
        p.vy = JUMPV; p.jbuf = 0; p.coyote = 0; p.jumping = true; SFX.jump();
        if (drop && platRowUnder(p.x, p.w, (p.y + p.h) / TILE) && !rectHitsSolid(p.x, p.y + 1, p.w, p.h)) {
          p.vy = 20; p.dropT = 0.25; // drop through platform
        }
      } else if (p.wallDir !== 0) {
        p.vy = WJY; p.vx = -p.wallDir * WJX; p.face = -p.wallDir; p.jbuf = 0; p.jumping = true;
        SFX.jump(); burst(p.x + 4, p.y + 8, 4, '#9a8a6a', 30);
      }
    }
    if (p.jumping && !jumpH() && p.vy < 0) { p.vy *= 0.45; p.jumping = false; }
    if (p.vy >= 0) p.jumping = false;
  }

  moveX(p, p.vx * dt);
  moveY(p, p.vy * dt, p.dropT > 0 || (p.dashT > 0 && p.dvy < 0));

  p.anim += dt * (Math.abs(p.vx) > 10 ? 12 : 4);

  // spikes
  if (rectTouchesSpikes(p.x + 1, p.y + 1, p.w - 2, p.h - 2)) {
    if (p.ifr <= 0 && p.dashIfr <= 0) {
      hurtPlayer(1, p.x + 4 + (p.vx >= 0 ? 1 : -1));
      p.vy = -195; p.vx = -Math.sign(p.vx || 1) * 60;
    }
  }

  // aim
  p.aimA = Math.atan2(mouse.y + cam.y - (p.y + 5), mouse.x + cam.x - (p.x + 4));

  // shoot
  if (shootP() && state === 'play') shoot();

  // lanterns
  for (const l of world.lanterns) {
    if (l.cd > 0) l.cd -= dt;
    if (overlap(l, p) && l.cd <= 0) { l.cd = 2; restAtLantern(l); }
  }
  // signs handled at render
}

// ---------------- switches ----------------
function updateSwitches() {
  for (const s of world.switches) {
    if (s.on) continue;
    for (const b of world.bullets) {
      if (b.dead) continue;
      if (b.x > s.x - 2 && b.x < s.x + s.w + 2 && b.y > s.y - 2 && b.y < s.y + s.h + 2) {
        s.on = true; SFX.sw(); burst(s.x + 3, s.y + 3, 8, '#7de0a8', 60);
        showMsg(null, 'somewhere, gold grinds open', 2);
        openGate(s.gid);
      }
    }
  }
}

// ---------------- camera ----------------
const cam = { x: 0, y: 0 };
function updateCam(dt) {
  const tx = clamp(player.x + 4 - VW / 2 + player.face * 16 + (mouse.x - VW / 2) * 0.12, 0, WPX - VW);
  const ty = clamp(player.y + 6 - VH / 2 - 8 + (mouse.y - VH / 2) * 0.1, 0, HPX - VH);
  cam.x = lerp(cam.x, tx, 1 - Math.pow(0.001, dt));
  cam.y = lerp(cam.y, ty, 1 - Math.pow(0.001, dt));
}

// ---------------- game state ----------------
let state = 'menu'; // menu | play | win
let winT = 0;

function newGame() {
  buildLevel();
  world.bullets = []; world.orbs = []; world.hazards = []; world.particles = [];
  world.boss = makeBoss(); world.fog = false;
  world.time = 0; world.deaths = 0; world.msg = null;
  player.hp = MAXHP; player.ammo = MAXAMMO; player.dead = false;
  player.x = 5 * TILE; player.y = 36 * TILE - player.h;
  player.vx = 0; player.vy = 0; player.rx = 0; player.ry = 0;
  checkpoint = { x: player.x, y: player.y };
  world.lanterns[0].lit = true;
  respawnEnemies();
  cam.x = 0; cam.y = clamp(player.y - VH / 2, 0, HPX - VH);
  showMsg('THE GILDED VAULT', 'six bullets. bring them home.', 3);
}

// ---------------- update ----------------
function update(dt) {
  if (state === 'menu') {
    if (mouse.clicked || kp('Enter') || kp('Space')) { state = 'play'; newGame(); }
    return;
  }
  if (state === 'win') {
    winT += dt;
    if (winT > 1.5 && (mouse.clicked || kp('Enter'))) { state = 'menu'; }
    return;
  }
  if (kp('Escape') || kp('KeyP')) paused = !paused;
  if (paused) return;

  if (world.hitstop > 0) { world.hitstop -= dt; return; }
  if (world.slowmo > 0) { world.slowmo -= dt; dt *= 0.35; }

  world.time += dt;
  if (world.msgT > 0) world.msgT -= dt; else world.msg = null;

  updatePlayer(dt);
  for (const b of world.bullets) updateBullet(b, dt);
  world.bullets = world.bullets.filter(b => !b.dead);
  for (const e of world.enemies) if (!e.dead) updateEnemy(e, dt);
  world.enemies = world.enemies.filter(e => !e.dead);
  if (world.boss) updateBoss(world.boss, dt);
  updateHazards(dt);
  updateSwitches();

  for (const pt of world.particles) {
    pt.life -= dt; pt.vy += (pt.grav || 0) * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
  }
  world.particles = world.particles.filter(pt => pt.life > 0);

  if (world.shake > 0) world.shake = Math.max(0, world.shake - 30 * dt);
  updateCam(dt);

  // victory
  if (world.boss && world.boss.dead && world.boss.deathT > 3.2 && state === 'play') {
    state = 'win'; winT = 0;
  }
}
let paused = false;

// ---------------- render ----------------
const COL = {
  stone: '#3a3a4a', stoneHi: '#4c4c60', stoneDk: '#26262f',
  bg1: '#12121c', bg2: '#1a1a28',
  crystal: '#3ec7d4', crystalHi: '#9df0f5',
  plat: '#6a5a3a', platHi: '#8a7a50',
  spike: '#7a7a8a', gold: '#e8c25a', goldDk: '#a8862e',
};

function render() {
  const sx = (Math.random() - 0.5) * world.shake, sy = (Math.random() - 0.5) * world.shake;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // background
  const grd = ctx.createLinearGradient(0, 0, 0, VH);
  grd.addColorStop(0, '#0b0b14'); grd.addColorStop(1, '#16101c');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, VW, VH);

  // parallax pillars
  for (let layer = 0; layer < 2; layer++) {
    const par = layer === 0 ? 0.25 : 0.5;
    const colr = layer === 0 ? '#151522' : '#1d1d2e';
    ctx.fillStyle = colr;
    const off = -(cam.x * par) % 90;
    for (let i = -1; i < 6; i++) {
      const x = off + i * 90 + layer * 40;
      const h = 90 + (i * 37 % 40) + layer * 30;
      ctx.fillRect(x, VH - h, 14 + layer * 6, h);
      ctx.fillRect(x + 3, VH - h - 6, 8 + layer * 6, 6);
    }
    // hanging chains
    ctx.fillStyle = layer === 0 ? '#1a1a2a' : '#242438';
    for (let i = 0; i < 5; i++) {
      const x = ((i * 73 - cam.x * par) % (VW + 40) + VW + 40) % (VW + 40) - 20;
      ctx.fillRect(x, 0, 1, 30 + (i * 29 % 50));
    }
  }

  ctx.save();
  ctx.translate(Math.round(-cam.x + sx), Math.round(-cam.y + sy));

  drawTiles();
  drawDeco();
  for (const e of world.enemies) drawEnemy(e);
  if (world.boss && world.boss.started) drawBoss(world.boss);
  else if (world.boss && !world.boss.started && !world.boss.dead) drawBoss(world.boss);
  drawPlayer();
  for (const b of world.bullets) drawBullet(b);
  drawHazards();
  for (const pt of world.particles) {
    ctx.globalAlpha = clamp(pt.life * 3, 0, 1);
    ctx.fillStyle = pt.col;
    ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  drawGlows();
  ctx.restore();

  drawHUD();
  drawMessages();
  if (state === 'menu') drawMenu();
  if (state === 'win') drawWin();
  if (paused && state === 'play') {
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, VW, VH);
    ctx.fillStyle = '#e8e0c8'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VW / 2, VH / 2);
    ctx.font = '7px monospace'; ctx.fillText('ESC to resume · M to mute', VW / 2, VH / 2 + 12);
  }
  // vignette
  const vg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.45, VW / 2, VH / 2, VW * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
}

function drawTiles() {
  const x0 = Math.floor(cam.x / TILE) - 1, x1 = Math.floor((cam.x + VW) / TILE) + 1;
  const y0 = Math.floor(cam.y / TILE) - 1, y1 = Math.floor((cam.y + VH) / TILE) + 1;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const c = tileAt(tx, ty); if (c === '.') continue;
    const px = tx * TILE, py = ty * TILE;
    const h = hash2(tx, ty);
    if (c === '#') {
      ctx.fillStyle = h < 0.5 ? COL.stone : (h < 0.8 ? COL.stoneDk : '#42425a');
      ctx.fillRect(px, py, TILE, TILE);
      if (!isSolidChar(tileAt(tx, ty - 1))) { ctx.fillStyle = COL.stoneHi; ctx.fillRect(px, py, TILE, 1); }
      if (!isSolidChar(tileAt(tx, ty + 1))) { ctx.fillStyle = '#1c1c26'; ctx.fillRect(px, py + TILE - 1, TILE, 1); }
      if (h > 0.92) { ctx.fillStyle = COL.stoneDk; ctx.fillRect(px + 2, py + 3, 3, 1); }
    } else if (c === 'C') {
      ctx.fillStyle = '#1e5a66'; ctx.fillRect(px, py, TILE, TILE);
      ctx.fillStyle = COL.crystal; ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      ctx.fillStyle = COL.crystalHi;
      ctx.fillRect(px + 2, py + 2, 2, 2);
      if (h > 0.5) ctx.fillRect(px + 5, py + 4, 1, 2);
    } else if (c === '=') {
      ctx.fillStyle = COL.plat; ctx.fillRect(px, py, TILE, 3);
      ctx.fillStyle = COL.platHi; ctx.fillRect(px, py, TILE, 1);
    } else if (c === '^') {
      ctx.fillStyle = COL.spike;
      ctx.beginPath();
      ctx.moveTo(px, py + TILE); ctx.lineTo(px + 2, py + 1); ctx.lineTo(px + 4, py + TILE);
      ctx.moveTo(px + 4, py + TILE); ctx.lineTo(px + 6, py + 1); ctx.lineTo(px + 8, py + TILE);
      ctx.fill();
    } else if (c === 'B') {
      ctx.fillStyle = '#5a5040'; ctx.fillRect(px, py, TILE, TILE);
      ctx.fillStyle = '#6e6250'; ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      ctx.fillStyle = '#453d30'; ctx.fillRect(px + 2, py + 4, 4, 1); ctx.fillRect(px + 5, py + 2, 1, 3);
    } else if (c === 'D') {
      ctx.fillStyle = '#3a3020'; ctx.fillRect(px, py, TILE, TILE);
      ctx.fillStyle = COL.gold;
      ctx.fillRect(px + 1, py, 2, TILE); ctx.fillRect(px + 5, py, 2, TILE);
      ctx.fillStyle = COL.goldDk; ctx.fillRect(px, py + 3, TILE, 1);
    }
  }
}

function drawDeco() {
  for (const l of world.lanterns) {
    ctx.fillStyle = '#2a2a36'; ctx.fillRect(l.x + 2, l.y + 4, 2, 8);
    ctx.fillStyle = '#4a4a5a'; ctx.fillRect(l.x, l.y + 2, 6, 4);
    if (l.lit) {
      const fl = 1 + Math.sin(world.time * 8 + l.x) * 0.5;
      ctx.fillStyle = '#ffb840'; ctx.fillRect(l.x + 2, l.y + 3 - fl, 2, 2 + fl);
      ctx.fillStyle = '#fff0c0'; ctx.fillRect(l.x + 2, l.y + 3, 2, 1);
    } else {
      ctx.fillStyle = '#556'; ctx.fillRect(l.x + 2, l.y + 3, 2, 2);
    }
  }
  for (const s of world.switches) {
    ctx.fillStyle = '#2a2a36'; ctx.fillRect(s.x - 1, s.y - 1, s.w + 2, s.h + 2);
    ctx.fillStyle = s.on ? '#5ae08a' : '#d84a5a';
    ctx.fillRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
    ctx.fillStyle = s.on ? '#b0ffd0' : '#ff9aa0';
    ctx.fillRect(s.x + 2, s.y + 2, 2, 2);
  }
  for (const s of world.signs) {
    ctx.fillStyle = '#3a3226'; ctx.fillRect(s.x + 2, s.y + 4, 2, 6);
    ctx.fillStyle = '#5a4e38'; ctx.fillRect(s.x, s.y, 6, 5);
    ctx.fillStyle = '#7a6a4a'; ctx.fillRect(s.x + 1, s.y + 1, 4, 1); ctx.fillRect(s.x + 1, s.y + 3, 4, 1);
    // text if near
    if (!player.dead && Math.abs(player.x - s.x) < 26 && Math.abs(player.y - s.y) < 24) {
      ctx.font = '7px monospace'; ctx.textAlign = 'center';
      const cx = s.x + 3;
      const w = Math.max(...s.lines.map(t => t.length)) * 4.2 + 8;
      const hh = s.lines.length * 8 + 6;
      let bx = clamp(cx - w / 2, cam.x + 2, cam.x + VW - w - 2);
      const by = s.y - hh - 4;
      ctx.fillStyle = 'rgba(8,8,14,.88)'; ctx.fillRect(bx, by, w, hh);
      ctx.strokeStyle = '#5a4e38'; ctx.lineWidth = 1; ctx.strokeRect(bx + .5, by + .5, w - 1, hh - 1);
      ctx.fillStyle = '#d8cfa8';
      s.lines.forEach((t, i) => ctx.fillText(t, bx + w / 2, by + 8 + i * 8));
    }
  }
}

function drawPlayer() {
  const p = player;
  if (p.dead) return;
  if (p.ifr > 0 && Math.floor(p.ifr * 16) % 2 === 0 && p.dashIfr <= 0) return; // blink
  const x = Math.round(p.x), y = Math.round(p.y), f = p.face;
  const step = Math.floor(p.anim) % 2;
  // scarf
  ctx.fillStyle = '#b03a4a';
  ctx.fillRect(x + (f > 0 ? -2 : 8) - clamp(p.vx * 0.02, -2, 2), y + 3, 3, 2);
  // cloak body
  ctx.fillStyle = p.dashT > 0 ? '#3aa080' : '#2a3550';
  ctx.fillRect(x, y + 4, 8, 7);
  ctx.fillStyle = p.dashT > 0 ? '#57d0a8' : '#3a4a6a';
  ctx.fillRect(x + (f > 0 ? 0 : 1), y + 4, 7, 2);
  // head + hood
  ctx.fillStyle = '#22293e'; ctx.fillRect(x + 1, y, 6, 5);
  ctx.fillStyle = '#d8d0c0'; ctx.fillRect(x + (f > 0 ? 3 : 1), y + 2, 4, 2);
  ctx.fillStyle = '#3ec7d4'; ctx.fillRect(x + (f > 0 ? 5 : 2), y + 2, 1, 2); // eye
  // legs
  ctx.fillStyle = '#1c2233';
  if (p.onGround && Math.abs(p.vx) > 10) {
    ctx.fillRect(x + 1 + (step ? 1 : 0), y + 11, 2, 2);
    ctx.fillRect(x + 5 - (step ? 1 : 0), y + 11, 2, 2);
  } else {
    ctx.fillRect(x + 1, y + 11, 2, 2); ctx.fillRect(x + 5, y + 11, 2, 2);
  }
  // gun toward aim
  const gx = x + 4, gy = y + 5;
  ctx.strokeStyle = '#c8a860'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(gx, gy);
  ctx.lineTo(gx + Math.cos(p.aimA) * 6, gy + Math.sin(p.aimA) * 6); ctx.stroke();
  if (p.muzzle > 0) {
    ctx.fillStyle = '#ffe9a0';
    ctx.fillRect(gx + Math.cos(p.aimA) * 8 - 1, gy + Math.sin(p.aimA) * 8 - 1, 3, 3);
  }
}

function drawEnemy(e) {
  const x = Math.round(e.x), y = Math.round(e.y);
  const fl = e.flash > 0;
  if (e.t === 'hollow') {
    ctx.fillStyle = fl ? '#fff' : (e.st === 'wind' ? '#7a5a4a' : '#4a5245');
    ctx.fillRect(x, y + 3, 10, 8);
    ctx.fillStyle = fl ? '#fff' : '#3a4238'; ctx.fillRect(x + 2, y, 6, 5);
    ctx.fillStyle = e.st === 'wind' ? '#ff5a3a' : '#d8b83a';
    ctx.fillRect(x + (e.dir > 0 ? 5 : 3), y + 2, 2, 1);
    ctx.fillStyle = fl ? '#fff' : '#333b30';
    ctx.fillRect(x + 1, y + 11, 3, 2); ctx.fillRect(x + 6, y + 11, 3, 2);
  } else if (e.t === 'sentinel') {
    ctx.fillStyle = fl ? '#fff' : '#8a7433'; ctx.fillRect(x + 1, y + 2, 11, 15);
    ctx.fillStyle = fl ? '#fff' : '#b89a45'; ctx.fillRect(x + 2, y + 2, 9, 3);
    ctx.fillStyle = fl ? '#fff' : '#6a5a28'; ctx.fillRect(x + 2, y, 9, 4);
    ctx.fillStyle = '#e05a3a'; ctx.fillRect(x + (e.dir > 0 ? 7 : 4), y + 1, 2, 2);
    ctx.fillStyle = fl ? '#fff' : '#55481e';
    ctx.fillRect(x + 2, y + 17, 3, 2); ctx.fillRect(x + 8, y + 17, 3, 2);
    // tower shield (front)
    ctx.fillStyle = e.st === 'stagger' ? '#5a5040' : COL.gold;
    const shx = e.dir > 0 ? x + 11 : x - 2;
    ctx.fillRect(shx, y + 1, 4, 16);
    ctx.fillStyle = e.st === 'stagger' ? '#453d30' : '#fff0b0';
    ctx.fillRect(shx + 1, y + 2, 1, 14);
    // sword windup / swing
    if (e.st === 'wind' || e.st === 'swing') {
      ctx.strokeStyle = e.st === 'swing' ? '#fff' : '#c8c8d8'; ctx.lineWidth = 2;
      ctx.beginPath();
      const sx0 = e.dir > 0 ? x + 12 : x + 1;
      if (e.st === 'wind') { ctx.moveTo(sx0, y + 6); ctx.lineTo(sx0 + e.dir * 4, y - 6); }
      else { ctx.moveTo(sx0, y + 4); ctx.lineTo(sx0 + e.dir * 15, y + 10); }
      ctx.stroke();
    }
  } else if (e.t === 'wisp') {
    const fl2 = 1 + Math.sin(world.time * 10 + e.ph) * 1;
    ctx.fillStyle = fl ? '#fff' : (e.st === 'wind' ? '#ff8a6a' : '#7ab0f0');
    ctx.fillRect(x + 1, y + 1 - fl2 / 2, 6, 6);
    ctx.fillStyle = fl ? '#fff' : '#d8ecff';
    ctx.fillRect(x + 2, y + 2 - fl2 / 2, 3, 3);
  } else if (e.t === 'turret') {
    ctx.fillStyle = fl ? '#fff' : '#3a3a4a'; ctx.fillRect(x - 1, y - 1, 10, 10);
    ctx.fillStyle = fl ? '#fff' : '#7a4ae0'; ctx.fillRect(x + 1, y + 1, 6, 6);
    ctx.fillStyle = '#e0c0ff'; ctx.fillRect(x + 3, y + 3, 2, 2);
  }
}

function drawBoss(b) {
  const x = Math.round(b.x), y = Math.round(b.y);
  const fl = b.flash > 0;
  const p3 = b.phase >= 3;
  if (b.dead && b.deathT > 2.5) {
    ctx.globalAlpha = clamp(1 - (b.deathT - 2.5), 0, 1);
  }
  // cape
  ctx.fillStyle = fl ? '#fff' : (p3 ? '#8a2030' : '#5a2a3a');
  ctx.fillRect(x + (b.dir > 0 ? -3 : b.w - 1), y + 6, 4, 20);
  // body armor
  ctx.fillStyle = fl ? '#fff' : (p3 ? '#b8862e' : '#9a7a2e');
  ctx.fillRect(x + 2, y + 8, 16, 18);
  ctx.fillStyle = fl ? '#fff' : COL.gold;
  ctx.fillRect(x + 3, y + 8, 14, 4);
  // helm with horns
  ctx.fillStyle = fl ? '#fff' : '#6a5a20'; ctx.fillRect(x + 4, y, 12, 9);
  ctx.fillStyle = fl ? '#fff' : COL.gold;
  ctx.fillRect(x + 2, y - 4, 3, 6); ctx.fillRect(x + 15, y - 4, 3, 6);
  // eyes
  ctx.fillStyle = p3 ? '#ff3a2a' : '#ffb03a';
  ctx.fillRect(x + (b.dir > 0 ? 11 : 6), y + 3, 3, 2);
  // legs
  ctx.fillStyle = fl ? '#fff' : '#55481e';
  ctx.fillRect(x + 4, y + 26, 4, 4); ctx.fillRect(x + 12, y + 26, 4, 4);
  // core gem
  if (b.core) {
    const pulse = Math.sin(world.time * 12) * 1;
    ctx.fillStyle = '#ff5a8a'; ctx.fillRect(x + 8 - pulse / 2, y + 14 - pulse / 2, 4 + pulse, 4 + pulse);
    ctx.fillStyle = '#ffd0e0'; ctx.fillRect(x + 9, y + 15, 2, 2);
  } else {
    ctx.fillStyle = '#453d10'; ctx.fillRect(x + 8, y + 14, 4, 4);
  }
  // greatsword
  ctx.strokeStyle = fl ? '#fff' : '#d8d8e8'; ctx.lineWidth = 2;
  ctx.beginPath();
  const sx0 = b.dir > 0 ? x + b.w : x;
  if (b.st === 'tell' && (b.atk === 'swipe' || b.atk === 'dash' || b.atk === 'slam')) {
    ctx.moveTo(sx0, y + 10); ctx.lineTo(sx0 + b.dir * 6, y - 10);
  } else if (b.st === 'act' && (b.atk === 'swipe' || b.atk === 'dash' || b.atk === 'lunge')) {
    ctx.moveTo(sx0, y + 8); ctx.lineTo(sx0 + b.dir * 20, y + 16);
  } else {
    ctx.moveTo(sx0, y + 14); ctx.lineTo(sx0 + b.dir * 6, y + 28);
  }
  ctx.stroke();
  // shield stance
  if (b.shield) {
    ctx.fillStyle = COL.gold;
    const shx = b.dir > 0 ? x + b.w + 1 : x - 6;
    ctx.fillRect(shx, y + 2, 5, 26);
    ctx.fillStyle = '#fff0b0'; ctx.fillRect(shx + 2, y + 4, 1, 22);
  }
  // tell flash
  if (b.st === 'tell') {
    ctx.globalAlpha = 0.5 + Math.sin(world.time * 30) * 0.3;
    ctx.fillStyle = p3 ? '#ff5a3a' : '#ffe9a0';
    ctx.fillRect(x - 1, y - 5, b.w + 2, 2);
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;
}

function drawBullet(b) {
  // trail
  for (let i = 0; i < b.trail.length; i++) {
    ctx.globalAlpha = i / b.trail.length * 0.5;
    ctx.fillStyle = '#c8a860';
    ctx.fillRect(Math.round(b.trail[i].x) - 1, Math.round(b.trail[i].y) - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
  const rest = b.state === 'drop' && b.rest;
  const blink = rest && Math.sin(world.time * 6) > 0;
  ctx.fillStyle = blink ? '#fff0c0' : '#e8c25a';
  ctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 3, 3);
  ctx.fillStyle = '#fff8e0';
  ctx.fillRect(Math.round(b.x), Math.round(b.y) - 1, 1, 1);
}

function drawHazards() {
  for (const h of world.hazards) {
    if (h.type === 'wave') {
      ctx.fillStyle = '#c8b060';
      ctx.fillRect(Math.round(h.x), Math.round(h.y), h.w, h.h);
      ctx.fillStyle = '#ffe9a0'; ctx.fillRect(Math.round(h.x) + 1, Math.round(h.y), h.w - 2, 2);
    } else if (h.type === 'mark') {
      ctx.globalAlpha = 0.25 + Math.sin(world.time * 20) * 0.15;
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(Math.round(h.x) - 2, 13 * TILE, 4, 25 * TILE);
      ctx.globalAlpha = 1;
    } else if (h.type === 'shard') {
      ctx.fillStyle = '#e8d0a0'; ctx.fillRect(Math.round(h.x), Math.round(h.y), h.w, h.h);
      ctx.fillStyle = '#fff8e0'; ctx.fillRect(Math.round(h.x) + 1, Math.round(h.y), 1, h.h - 2);
    }
  }
  for (const o of world.orbs) {
    ctx.fillStyle = '#a05ae0';
    ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0c0ff';
    ctx.fillRect(Math.round(o.x) - 1, Math.round(o.y) - 1, 1, 1);
  }
}

function drawGlows() {
  ctx.globalCompositeOperation = 'lighter';
  function glow(x, y, r, col, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = a; ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (const l of world.lanterns) if (l.lit) glow(l.x + 3, l.y + 4, 26, 'rgba(255,170,60,1)', 0.22 + Math.sin(world.time * 5 + l.x) * 0.04);
  for (const b of world.bullets) glow(b.x, b.y, 8, 'rgba(255,210,110,1)', 0.3);
  for (const o of world.orbs) glow(o.x, o.y, 8, 'rgba(180,90,240,1)', 0.3);
  const bo = world.boss;
  if (bo && bo.core && !bo.dead) glow(bo.x + 10, bo.y + 16, 18, 'rgba(255,80,140,1)', 0.4);
  // visible crystals shimmer
  const x0 = Math.floor(cam.x / TILE), x1 = Math.floor((cam.x + VW) / TILE);
  const y0 = Math.floor(cam.y / TILE), y1 = Math.floor((cam.y + VH) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
    if (tileAt(tx, ty) === 'C' && hash2(tx, ty) > 0.6)
      glow(tx * TILE + 4, ty * TILE + 4, 10, 'rgba(80,220,230,1)', 0.12);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawHUD() {
  if (state !== 'play') return;
  // hearts
  for (let i = 0; i < MAXHP; i++) {
    const x = 6 + i * 9, y = 6;
    ctx.fillStyle = i < player.hp ? '#d84a4a' : '#2a2230';
    ctx.fillRect(x, y + 1, 3, 3); ctx.fillRect(x + 4, y + 1, 3, 3);
    ctx.fillRect(x + 1, y + 3, 5, 3); ctx.fillRect(x + 2, y + 5, 3, 2);
    if (i < player.hp) { ctx.fillStyle = '#ff9a9a'; ctx.fillRect(x + 1, y + 2, 1, 1); }
  }
  // bullet chambers
  for (let i = 0; i < MAXAMMO; i++) {
    const x = 6 + i * 8, y = 18;
    ctx.fillStyle = '#2a2230'; ctx.fillRect(x, y, 6, 6);
    if (i < player.ammo) {
      ctx.fillStyle = '#e8c25a'; ctx.fillRect(x + 1, y + 1, 4, 4);
      ctx.fillStyle = '#fff8e0'; ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  }
  // arrow to nearest loose bullet when low
  if (player.ammo < MAXAMMO && world.bullets.length > 0) {
    let best = null, bd = 1e9;
    for (const b of world.bullets) {
      const d = Math.hypot(b.x - player.x, b.y - player.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      const sxp = best.x - cam.x, syp = best.y - cam.y;
      if (sxp < 0 || sxp > VW || syp < 0 || syp > VH) {
        const a = Math.atan2(best.y - (player.y + 6), best.x - (player.x + 4));
        const cxp = clamp(player.x + 4 - cam.x + Math.cos(a) * 30, 8, VW - 8);
        const cyp = clamp(player.y + 6 - cam.y + Math.sin(a) * 30, 8, VH - 8);
        ctx.save();
        ctx.translate(cxp, cyp); ctx.rotate(a);
        ctx.fillStyle = 'rgba(232,194,90,.8)';
        ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-3, -3); ctx.lineTo(-3, 3); ctx.fill();
        ctx.restore();
      }
    }
  }
  // boss bar
  const bo = world.boss;
  if (bo && bo.started && !bo.dead) {
    const bw = 180, bx = (VW - bw) / 2, by = VH - 16;
    ctx.fillStyle = 'rgba(10,8,6,.8)'; ctx.fillRect(bx - 2, by - 2, bw + 4, 8);
    ctx.fillStyle = '#3a2a20'; ctx.fillRect(bx, by, bw, 4);
    ctx.fillStyle = bo.phase >= 3 ? '#e0483a' : '#e8c25a';
    ctx.fillRect(bx, by, bw * Math.max(0, bo.hp) / bo.max, 4);
    ctx.font = '7px monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = '#d8cfa8';
    ctx.fillText('THE GILDED WARDEN', VW / 2, by - 5);
  }
  // crosshair
  ctx.strokeStyle = 'rgba(232,194,90,.7)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(mouse.x - 3, mouse.y + .5); ctx.lineTo(mouse.x + 4, mouse.y + .5);
  ctx.moveTo(mouse.x + .5, mouse.y - 3); ctx.lineTo(mouse.x + .5, mouse.y + 4);
  ctx.stroke();
  // timer & deaths (subtle)
  ctx.font = '7px monospace'; ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(200,190,160,.5)';
  const m = Math.floor(world.time / 60), s = Math.floor(world.time % 60);
  ctx.fillText(`${m}:${s.toString().padStart(2, '0')}  ☠${world.deaths}`, VW - 6, 12);
}

function drawMessages() {
  if (!world.msg || state !== 'play') return;
  const t = world.msgT;
  const a = clamp(t > 1.8 ? (2.2 - t) * 2.5 : t / 1.2, 0, 1);
  ctx.globalAlpha = a;
  if (world.msg.a === 'YOU DIED') {
    ctx.fillStyle = `rgba(0,0,0,${0.55 * a})`; ctx.fillRect(0, 0, VW, VH);
    ctx.fillStyle = '#a02020';
    ctx.font = 'italic 26px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('YOU DIED', VW / 2, VH / 2 + 8);
  } else {
    if (world.msg.a) {
      ctx.fillStyle = '#e8dfc0';
      ctx.font = 'italic 15px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText(world.msg.a, VW / 2, 54);
      ctx.strokeStyle = 'rgba(232,194,90,.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(VW / 2 - 70, 60); ctx.lineTo(VW / 2 + 70, 60); ctx.stroke();
    }
    if (world.msg.b) {
      ctx.fillStyle = '#b8ae90';
      ctx.font = 'italic 9px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText(world.msg.b, VW / 2, world.msg.a ? 72 : 58);
    }
  }
  ctx.globalAlpha = 1;
}

function drawMenu() {
  ctx.fillStyle = 'rgba(5,5,10,.78)'; ctx.fillRect(0, 0, VW, VH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8c25a';
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('RICOCHET', VW / 2, 52);
  ctx.fillStyle = '#b8ae90';
  ctx.font = 'italic 11px Georgia, serif';
  ctx.fillText('— the gilded vault —', VW / 2, 68);
  ctx.font = '7px monospace';
  ctx.fillStyle = '#d8cfa8';
  const lines = [
    'A/D move · SPACE jump · SHIFT dash-roll (i-frames)',
    'MOUSE aim · CLICK shoot',
    '',
    'you carry SIX bullets and will never be given more.',
    'shots ricochet off stone, crystal, and gilded shields.',
    'catch them on the rebound, or gather them where they fall.',
    'lanterns restore you — and wake the vault again.',
  ];
  lines.forEach((t, i) => ctx.fillText(t, VW / 2, 92 + i * 9));
  ctx.fillStyle = '#e8dfc0';
  ctx.font = 'italic 10px Georgia, serif';
  const bl = Math.sin(performance.now() / 300) > 0;
  if (bl) ctx.fillText('click to descend', VW / 2, 166);
}

function drawWin() {
  ctx.fillStyle = 'rgba(5,5,10,.82)'; ctx.fillRect(0, 0, VW, VH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8c25a';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('THE VAULT IS STILL', VW / 2, 70);
  ctx.fillStyle = '#b8ae90';
  ctx.font = 'italic 10px Georgia, serif';
  const m = Math.floor(world.time / 60), s = Math.floor(world.time % 60);
  ctx.fillText(`the warden sleeps · ${m}:${s.toString().padStart(2, '0')} · ${world.deaths} death${world.deaths === 1 ? '' : 's'}`, VW / 2, 92);
  ctx.font = '7px monospace';
  ctx.fillStyle = '#d8cfa8';
  ctx.fillText('all six bullets, and the knight, went home.', VW / 2, 110);
  if (winT > 1.5 && Math.sin(performance.now() / 300) > 0) {
    ctx.fillStyle = '#e8dfc0';
    ctx.font = 'italic 9px Georgia, serif';
    ctx.fillText('click to return to the surface', VW / 2, 150);
  }
}

// ---------------- main loop ----------------
let last = performance.now(), acc = 0;
const STEP = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  acc += dt;
  let ran = false;
  while (acc >= STEP) { update(STEP); acc -= STEP; ran = true; }
  if (ran) endFrameInput();
  render();
}
buildLevel();
requestAnimationFrame(frame);
