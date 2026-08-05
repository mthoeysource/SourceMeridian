/* Realms of the Meridian — an original Ultima-style tile RPG (PWA)
 * Single-file engine: world, rendering, movement, NPCs, turn-based combat,
 * journal, save/load, and touch + keyboard input. No external assets. */
(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // World map. Legend:
  //  . grass   , brush   T forest(x)   M mountain(x)   ~ water(x)   = road
  //  # wall(x)  D door    S shrine      C cave          B bridge     ^ mtn pass
  // ---------------------------------------------------------------------------
  const MAP = [
    'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM',
    'M....,,....TTT......MM......,,,....~~~..M',
    'M..,,,,..TTTTTT....MM^M....,,,,,..~~~~~.M',
    'M..,,......TTT.....M==M.....,,....~~~~~~M',
    'M....====================D####D...~~~~..M',
    'M...=,,,=...........=....#....#....~~...M',
    'M..=,,S,,=..........=....#....#.....~...M',
    'M..=,,,,,=..........=....D....#......~..M',
    'M...=====...TTT.....=....#....#.........M',
    'M.........TTTTT.....=....######.........M',
    'M.,,,.....TTTTT.....=...................M',
    'M.,,,,.....TTT......=..........,,,,,....M',
    'M.,,,,,............=======B====,,C,,....M',
    'M..,,,..~~~~~~~....=...........,,,,,....M',
    'M......~~~~~~~~~~..=....................M',
    'M.....~~~~~~~~~~~..=.......MMMM.........M',
    'M....~~~~~~B~~~~...=......MM^^MM........M',
    'M....~~~~~~=~~~~...=......M====M........M',
    'M.....~~~~~=~~.....=......M=SS=M........M',
    'M.......,,,=,,,....=......M=SS=M........M',
    'M.......,,,======================,,.....M',
    'M...TTT.,,,,....,,,,,......,,,....,,....M',
    'M..TTTTT......TTT....TTT.....,,,,,,.....M',
    'M..TTTTT.....TTTTT..TTTTT....,,,,,,.....M',
    'M...TTT......TTTTT..TTTTT.....,,,.......M',
    'M.......,,......TTT..TTT......,,....CC..M',
    'M....,,,,,,..............,,,,,,,,...CC..M',
    'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM',
  ];
  const MAP_H = MAP.length;
  const MAP_W = MAP[0].length;

  const BLOCKED = new Set(['T', 'M', '~', '#']);
  const isBlocked = (x, y) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return true;
    return BLOCKED.has(MAP[y][x]);
  };
  const tileAt = (x, y) => (MAP[y] ? MAP[y][x] : 'M');

  // ---------------------------------------------------------------------------
  // Entities: NPCs (talk) and monsters (fight). Base definitions.
  // ---------------------------------------------------------------------------
  const NPC_DEFS = [
    { id: 'elder', x: 27, y: 6, glyph: 'E', color: '#9fe6ff', name: 'Elder Wystan',
      lines: ['Welcome, seeker. The land of Meridian has lost its virtue.',
              'Prove thyself an Avatar: aid the folk, and face the shadows in the caves.',
              'Raise thy Avatarhood to 8, and the realm shall know peace.'],
      virtue: 1 },
    { id: 'healer', x: 27, y: 8, glyph: 'H', color: '#8affc0', name: 'Healer Mirren',
      lines: ['Rest a moment, traveller. I shall mend thy wounds.'],
      heal: true, virtue: 0 },
    { id: 'smith', x: 24, y: 5, glyph: 'S', color: '#ffd58a', name: 'Smith Dcovan',
      lines: ['A sharp blade keeps an honest heart, hah!', 'Take this potion — thou wilt need it.'],
      givePotion: true, virtue: 1 },
    { id: 'child', x: 30, y: 11, glyph: 'c', color: '#ffa8d8', name: 'A lost child',
      lines: ['I cannot find my way home! Wilt thou walk with me?', 'Thank you, kind stranger! You are surely an Avatar.'],
      virtue: 2 },
    { id: 'hermit', x: 3, y: 6, glyph: 'h', color: '#c9b8ff', name: 'Shrine Hermit',
      lines: ['This is the Shrine of Honesty. Speak truth, and it answers.',
              'Meditate here, and thy spirit is restored.'],
      shrine: true, virtue: 1 },
  ];

  const MONSTER_DEFS = [
    { id: 'rat',     glyph: 'r', color: '#c8a06a', name: 'Giant Rat',   hp: 8,  atk: 3,  def: 0, xp: 4,  gp: 3 },
    { id: 'slime',   glyph: 's', color: '#7fe08a', name: 'Green Slime', hp: 12, atk: 4,  def: 1, xp: 7,  gp: 5 },
    { id: 'skeleton',glyph: 'k', color: '#e8ecff', name: 'Skeleton',    hp: 18, atk: 6,  def: 2, xp: 12, gp: 10 },
    { id: 'orc',     glyph: 'o', color: '#9ad16a', name: 'Orc Raider',  hp: 24, atk: 8,  def: 3, xp: 18, gp: 16 },
    { id: 'wraith',  glyph: 'w', color: '#b98aff', name: 'Shadow Wraith',hp: 34, atk: 11, def: 4, xp: 30, gp: 28 },
  ];

  const START_MONSTERS = [
    { def: 'rat', x: 11, y: 9 }, { def: 'rat', x: 13, y: 22 },
    { def: 'slime', x: 8, y: 14 }, { def: 'slime', x: 33, y: 12 },
    { def: 'skeleton', x: 27, y: 18 }, { def: 'skeleton', x: 20, y: 24 },
    { def: 'orc', x: 34, y: 25 }, { def: 'orc', x: 5, y: 24 },
    { def: 'wraith', x: 36, y: 26 }, { def: 'wraith', x: 27, y: 17 },
  ];

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  const SAVE_KEY = 'meridian.save.v1';
  let VIEW_W = 11, VIEW_H = 9; // recomputed from the device viewport in resize()

  let state;

  function newGame() {
    state = {
      player: {
        x: 26, y: 7, hp: 30, maxHp: 30, lv: 1, xp: 0, gp: 20,
        food: 100, atk: 5, def: 1, potions: 1, virtue: 0,
      },
      npcs: NPC_DEFS.map(n => ({ id: n.id, done: 0 })),
      monsters: START_MONSTERS.map((m, i) => {
        const def = MONSTER_DEFS.find(d => d.id === m.def);
        return { uid: i, def: m.def, x: m.x, y: m.y, hp: def.hp, alive: true };
      }),
      log: ['Thou awakenest in the town of Meridian.'],
      turns: 0,
    };
  }

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      state = JSON.parse(raw);
      return !!(state && state.player);
    } catch (e) { return false; }
  }
  function hasSave() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('map-canvas');
  const ctx = canvas.getContext('2d');
  let TILE = 32;

  function resize() {
    const vp = document.getElementById('viewport');
    const w = vp.clientWidth, h = vp.clientHeight;
    // Aim for ~42px tiles, then fit a whole number of tiles to the viewport so
    // the map fills the screen (odd counts keep the player perfectly centred).
    let cols = Math.max(9, Math.min(15, Math.round(w / 42)));
    if (cols % 2 === 0) cols++;
    TILE = Math.max(18, Math.floor(w / cols));
    let rows = Math.max(7, Math.floor(h / TILE));
    if (rows % 2 === 0) rows--;
    VIEW_W = cols; VIEW_H = rows;
    canvas.width = TILE * VIEW_W;
    canvas.height = TILE * VIEW_H;
    if (state) draw();
  }
  window.addEventListener('resize', resize);

  const TERRAIN_BG = {
    '.': '#3a6b3a', ',': '#417a3f', '=': '#8a7a50', 'B': '#8a6a44',
    '~': '#274b8a', 'T': '#2f5a2f', 'M': '#5a5a66', '#': '#3a3145',
    'D': '#6a4a30', 'S': '#4a3a6a', 'C': '#20232e', '^': '#6a6a55',
  };

  function drawTile(px, py, ch) {
    const bg = TERRAIN_BG[ch] || '#3a6b3a';
    ctx.fillStyle = bg;
    ctx.fillRect(px, py, TILE, TILE);
    const t = TILE;
    ctx.save();
    ctx.translate(px, py);
    switch (ch) {
      case ',':
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(t*0.2, t*0.6, t*0.12, t*0.2);
        ctx.fillRect(t*0.6, t*0.4, t*0.12, t*0.2);
        break;
      case 'T':
        ctx.fillStyle = '#6a4a28';
        ctx.fillRect(t*0.45, t*0.6, t*0.1, t*0.3);
        ctx.fillStyle = '#2f7a3a';
        ctx.beginPath();
        ctx.moveTo(t*0.5, t*0.1); ctx.lineTo(t*0.85, t*0.65); ctx.lineTo(t*0.15, t*0.65);
        ctx.closePath(); ctx.fill();
        break;
      case 'M': case '^':
        ctx.fillStyle = ch === '^' ? '#8a8a70' : '#767688';
        ctx.beginPath();
        ctx.moveTo(t*0.5, t*0.12); ctx.lineTo(t*0.9, t*0.88); ctx.lineTo(t*0.1, t*0.88);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.moveTo(t*0.5, t*0.12); ctx.lineTo(t*0.63, t*0.4); ctx.lineTo(t*0.37, t*0.4);
        ctx.closePath(); ctx.fill();
        break;
      case '~': case 'B':
        if (ch === 'B') {
          ctx.fillStyle = '#8a6a44'; ctx.fillRect(0,0,t,t);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          for (let i=0;i<4;i++) ctx.fillRect(0, i*t/4, t, 2);
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(t*0.15, t*0.4); ctx.quadraticCurveTo(t*0.35, t*0.28, t*0.55, t*0.4);
          ctx.moveTo(t*0.4, t*0.7); ctx.quadraticCurveTo(t*0.6, t*0.58, t*0.8, t*0.7);
          ctx.stroke();
        }
        break;
      case '#':
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1;
        ctx.strokeRect(1,1,t-2,t/2-1); ctx.strokeRect(1,t/2,t-2,t/2-1);
        break;
      case 'D':
        ctx.fillStyle = '#3a2818';
        ctx.fillRect(t*0.28, t*0.2, t*0.44, t*0.7);
        ctx.fillStyle = '#c8a15a';
        ctx.beginPath(); ctx.arc(t*0.62, t*0.55, 2, 0, 7); ctx.fill();
        break;
      case 'S':
        ctx.fillStyle = '#b9a6ff';
        ctx.fillRect(t*0.42, t*0.25, t*0.16, t*0.55);
        ctx.beginPath(); ctx.arc(t*0.5, t*0.28, t*0.14, Math.PI, 0); ctx.fill();
        break;
      case 'C':
        ctx.fillStyle = '#0a0b10';
        ctx.beginPath(); ctx.arc(t*0.5, t*0.62, t*0.3, Math.PI, 0); ctx.fill();
        ctx.fillRect(t*0.2, t*0.62, t*0.6, t*0.25);
        break;
      case '=':
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(t*0.3, t*0.3, t*0.12, t*0.12);
        ctx.fillRect(t*0.6, t*0.55, t*0.12, t*0.12);
        break;
    }
    ctx.restore();
  }

  function drawGlyph(px, py, glyph, color, bg) {
    const t = TILE;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(px + t/2, py + t/2, t*0.36, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.font = `bold ${Math.floor(t*0.7)}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, px + t/2, py + t/2 + 1);
  }

  function monsterAt(x, y) {
    return state.monsters.find(m => m.alive && m.x === x && m.y === y);
  }
  function npcAt(x, y) {
    for (const def of NPC_DEFS) if (def.x === x && def.y === y) return def;
    return null;
  }

  function draw() {
    const p = state.player;
    const camX = p.x - (VIEW_W >> 1);
    const camY = p.y - (VIEW_H >> 1);
    ctx.fillStyle = '#05060c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let ry = 0; ry < VIEW_H; ry++) {
      for (let rx = 0; rx < VIEW_W; rx++) {
        const wx = camX + rx, wy = camY + ry;
        const px = rx * TILE, py = ry * TILE;
        if (wx < 0 || wy < 0 || wx >= MAP_W || wy >= MAP_H) {
          ctx.fillStyle = '#05060c'; ctx.fillRect(px, py, TILE, TILE);
          continue;
        }
        drawTile(px, py, tileAt(wx, wy));
        const npc = npcAt(wx, wy);
        if (npc) drawGlyph(px, py, npc.glyph, '#05060c', npc.color);
        const mon = monsterAt(wx, wy);
        if (mon) {
          const def = MONSTER_DEFS.find(d => d.id === mon.def);
          drawGlyph(px, py, def.glyph, '#fff', def.color);
        }
      }
    }
    // player at centre
    drawGlyph((VIEW_W >> 1) * TILE, (VIEW_H >> 1) * TILE, '@', '#ffe08a', '#1a1330');
  }

  // ---------------------------------------------------------------------------
  // Message log
  // ---------------------------------------------------------------------------
  function log(msg) {
    state.log.push(msg);
    if (state.log.length > 6) state.log.shift();
    renderLog();
  }
  function renderLog() {
    const el = document.getElementById('message-log');
    el.innerHTML = state.log.map(m => `<div class="m">${m}</div>`).join('');
  }

  // ---------------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------------
  function updateHud() {
    const p = state.player;
    document.getElementById('hud-hp').textContent = `${p.hp}/${p.maxHp}`;
    document.getElementById('hud-lv').textContent = p.lv;
    document.getElementById('hud-gp').textContent = p.gp;
    document.getElementById('hud-food').textContent = Math.max(0, Math.floor(p.food));
    document.getElementById('hud-virtue').textContent = p.virtue;
  }

  // ---------------------------------------------------------------------------
  // Turn logic — movement, monster AI, food, saving
  // ---------------------------------------------------------------------------
  let busy = false; // blocks input during modals

  function tryMove(dx, dy) {
    if (busy) return;
    const p = state.player;
    const nx = p.x + dx, ny = p.y + dy;

    const mon = monsterAt(nx, ny);
    if (mon) { startCombat(mon); return; }

    const npc = npcAt(nx, ny);
    if (npc) { talk(npc); return; } // walking into an NPC talks to them

    if (isBlocked(nx, ny)) {
      const ch = tileAt(nx, ny);
      if (ch === 'M' || ch === '#') log('Blocked.');
      else if (ch === '~') log('The water is too deep.');
      else if (ch === 'T') log('The forest is too dense.');
      return;
    }
    p.x = nx; p.y = ny;
    endTurn();
  }

  function endTurn() {
    const p = state.player;
    state.turns++;
    // hunger
    p.food -= 0.4;
    if (p.food <= 0) {
      p.food = 0;
      p.hp -= 1;
      if (state.turns % 3 === 0) log('Thou art starving!');
      if (p.hp <= 0) return playerDied('starvation');
    }
    moveMonsters();
    updateHud();
    draw();
    save();
  }

  function moveMonsters() {
    const p = state.player;
    for (const m of state.monsters) {
      if (!m.alive) continue;
      const dist = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
      if (dist > 6) continue; // dormant until near
      // step toward player
      let dx = Math.sign(p.x - m.x), dy = Math.sign(p.y - m.y);
      // prefer larger axis
      if (Math.abs(p.x - m.x) < Math.abs(p.y - m.y)) { const t = dx; dx = 0; if (t && !dy) dx = t; }
      const opts = Math.abs(p.x - m.x) >= Math.abs(p.y - m.y)
        ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
      for (const [ox, oy] of opts) {
        if (!ox && !oy) continue;
        const tx = m.x + ox, ty = m.y + oy;
        if (tx === p.x && ty === p.y) { /* adjacent: bump-attack handled on player turn */ break; }
        if (!isBlocked(tx, ty) && !monsterAt(tx, ty) && !npcAt(tx, ty)) { m.x = tx; m.y = ty; break; }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Combat (turn-based modal)
  // ---------------------------------------------------------------------------
  const rand = (n) => Math.floor(Math.random() * n);

  function startCombat(mon) {
    const def = MONSTER_DEFS.find(d => d.id === mon.def);
    busy = true;
    const render = () => {
      const p = state.player;
      openModal(`Battle: ${def.name}`, `
        <div class="enemy">
          <div class="stat-row"><span>${def.name}</span><span>${mon.hp} HP</span></div>
          <div class="hp-bar"><i style="width:${Math.max(0, mon.hp/def.hp*100)}%"></i></div>
        </div>
        <div style="margin-top:14px">
          <div class="stat-row"><span>Thy health</span><span>${p.hp}/${p.maxHp}</span></div>
          <div class="hp-bar"><i style="width:${p.hp/p.maxHp*100}%"></i></div>
        </div>`,
        [
          { label: 'Attack', fn: () => combatAttack(mon, def, render) },
          { label: `Use Potion (${state.player.potions})`, fn: () => { if (usePotion()) render(); } },
          { label: 'Flee', ghost: true, fn: () => combatFlee(mon, def) },
        ]);
    };
    log(`A ${def.name} bars thy path!`);
    render();
  }

  function combatAttack(mon, def, render) {
    const p = state.player;
    const dmg = Math.max(1, p.atk + rand(4) - def.def);
    mon.hp -= dmg;
    log(`Thou strikest the ${def.name} for ${dmg}.`);
    if (mon.hp <= 0) return combatWin(mon, def);
    // monster retaliates
    const back = Math.max(1, def.atk + rand(3) - p.def);
    p.hp -= back;
    log(`The ${def.name} hits thee for ${back}.`);
    if (p.hp <= 0) { closeModal(); return playerDied(def.name); }
    updateHud();
    render();
  }

  function combatFlee(mon, def) {
    const p = state.player;
    if (rand(10) < 6) {
      log('Thou fleest to safety.');
      closeModal(); busy = false;
      // hop back one tile if possible
      draw(); updateHud(); save();
    } else {
      const back = Math.max(1, def.atk + rand(3) - p.def);
      p.hp -= back;
      log(`Thou canst not escape! The ${def.name} hits thee for ${back}.`);
      if (p.hp <= 0) { closeModal(); return playerDied(def.name); }
      updateHud();
      startCombat(mon);
    }
  }

  function combatWin(mon, def) {
    const p = state.player;
    mon.alive = false;
    p.xp += def.xp; p.gp += def.gp; p.virtue += 1;
    log(`The ${def.name} is vanquished! +${def.xp} XP, +${def.gp} gold.`);
    checkLevel();
    checkVictory();
    closeModal(); busy = false;
    updateHud(); draw(); save();
  }

  function checkLevel() {
    const p = state.player;
    const need = p.lv * 20;
    if (p.xp >= need) {
      p.xp -= need; p.lv += 1;
      p.maxHp += 8; p.hp = p.maxHp; p.atk += 2; p.def += 1;
      log(`Thou hast reached level ${p.lv}! Thy vigour swells.`);
    }
  }

  function usePotion() {
    const p = state.player;
    if (p.potions <= 0) { log('Thou hast no potions.'); return false; }
    if (p.hp >= p.maxHp) { log('Thou art already hale.'); return false; }
    p.potions -= 1;
    const heal = Math.min(p.maxHp - p.hp, 20);
    p.hp += heal;
    log(`Thou quaffest a potion. +${heal} HP.`);
    updateHud(); save();
    return true;
  }

  // ---------------------------------------------------------------------------
  // NPC interaction
  // ---------------------------------------------------------------------------
  function talk(def) {
    busy = true;
    const rec = state.npcs.find(n => n.id === def.id);
    const idx = Math.min(rec.done, def.lines.length - 1);
    let body = `<p class="npc">${def.name}</p><p>&ldquo;${def.lines[idx]}&rdquo;</p>`;
    const actions = [];

    if (def.heal) {
      actions.push({ label: 'Rest & be healed (5 gp)', fn: () => {
        const p = state.player;
        if (p.gp < 5) { log('Thou hast not the gold.'); return; }
        p.gp -= 5; p.hp = p.maxHp; p.food = Math.min(100, p.food + 40);
        log('Thou art fully restored.'); closeModal(); busy = false; updateHud(); draw(); save();
      }});
    }
    if (def.shrine) {
      actions.push({ label: 'Meditate (restore spirit)', fn: () => {
        const p = state.player;
        p.hp = Math.min(p.maxHp, p.hp + 15); p.virtue += 1;
        log('A calm washes over thee. +Avatarhood.'); closeModal(); busy = false; updateHud(); draw(); save();
      }});
    }

    actions.push({ label: 'Farewell', ghost: true, fn: () => {
      // one-time rewards on first meeting
      if (rec.done === 0) {
        if (def.virtue) { state.player.virtue += def.virtue; log(`(+${def.virtue} Avatarhood)`); }
        if (def.givePotion) { state.player.potions += 1; log('Thou receivest a healing potion.'); }
        checkVictory();
      }
      rec.done = Math.min(rec.done + 1, def.lines.length);
      closeModal(); busy = false; updateHud(); draw(); save();
    }});

    openModal('', body, actions);
  }

  // ---------------------------------------------------------------------------
  // A / B buttons
  // ---------------------------------------------------------------------------
  function actionButton() {
    if (busy) return;
    const p = state.player;
    // interact with adjacent NPC / cave / shrine tile
    const around = [[0,-1],[0,1],[-1,0],[1,0]];
    for (const [dx, dy] of around) {
      const npc = npcAt(p.x + dx, p.y + dy);
      if (npc) return talk(npc);
    }
    const here = tileAt(p.x, p.y);
    if (here === 'C') { log('The cave mouth yawns dark. Beasts lurk within...'); return; }
    if (here === 'S') { log('A shrine hums faintly. Meditate at the hermit nearby.'); return; }
    // search
    if (rand(4) === 0) {
      const found = rand(6) + 1;
      p.gp += found; log(`Thou searchest and findest ${found} gold.`);
      updateHud(); save();
    } else {
      log('Thou findest nothing of note.');
    }
  }

  function openJournal() {
    if (busy && !document.getElementById('modal').classList.contains('hidden')) return;
    busy = true;
    const p = state.player;
    const body = `
      <div class="stat-row"><span>Level</span><span>${p.lv}</span></div>
      <div class="stat-row"><span>Experience</span><span>${p.xp} / ${p.lv*20}</span></div>
      <div class="stat-row"><span>Health</span><span>${p.hp} / ${p.maxHp}</span></div>
      <div class="stat-row"><span>Attack / Defence</span><span>${p.atk} / ${p.def}</span></div>
      <div class="stat-row"><span>Gold</span><span>${p.gp}</span></div>
      <div class="stat-row"><span>Food</span><span>${Math.floor(p.food)}</span></div>
      <div class="stat-row"><span>Potions</span><span>${p.potions}</span></div>
      <div class="stat-row"><span>Avatarhood</span><span>${p.virtue} / 8</span></div>
      <p style="margin-top:12px;color:var(--muted);font-size:12px">Quest: raise thy Avatarhood to 8 by aiding folk and vanquishing the shadows.</p>`;
    openModal('Journal', body, [
      { label: `Quaff Potion (${p.potions})`, fn: () => { if (usePotion()) openJournal(); } },
      { label: 'Close', ghost: true, fn: () => { closeModal(); busy = false; } },
    ]);
  }

  // ---------------------------------------------------------------------------
  // Death & victory
  // ---------------------------------------------------------------------------
  function playerDied(cause) {
    busy = true;
    const p = state.player;
    const lost = Math.floor(p.gp / 2);
    p.gp -= lost;
    p.hp = Math.floor(p.maxHp / 2);
    p.food = Math.max(p.food, 40);
    p.x = 26; p.y = 7; // wake in town
    log(`Thou hast fallen to ${cause}...`);
    openModal('Thou hast fallen', `
      <p>Darkness takes thee — but the shrines will not let a would-be Avatar perish.</p>
      <p style="margin-top:10px;color:var(--muted)">Thou wakest in Meridian, ${lost} gold poorer.</p>`,
      [{ label: 'Rise again', fn: () => { closeModal(); busy = false; updateHud(); draw(); save(); } }]);
  }

  function checkVictory() {
    if (state.player.virtue >= 8 && !state.won) {
      state.won = true;
      busy = true;
      openModal('An Avatar Rises', `
        <p>Light returns to the Realms of the Meridian. The folk sing thy name.</p>
        <p style="margin-top:10px;color:var(--gold)">Thou hast become an Avatar. Thy quest is complete.</p>
        <p style="margin-top:10px;color:var(--muted);font-size:12px">Thou mayst wander on, or begin anew.</p>`,
        [{ label: 'Continue wandering', ghost: true, fn: () => { closeModal(); busy = false; } }]);
      save();
    }
  }

  // ---------------------------------------------------------------------------
  // Modal helpers
  // ---------------------------------------------------------------------------
  const modal = document.getElementById('modal');
  function openModal(title, bodyHtml, actions) {
    document.getElementById('modal-title').textContent = title || '';
    document.getElementById('modal-title').style.display = title ? '' : 'none';
    document.getElementById('modal-body').innerHTML = bodyHtml;
    const act = document.getElementById('modal-actions');
    act.innerHTML = '';
    (actions || []).forEach(a => {
      const b = document.createElement('button');
      b.className = 'menu-btn' + (a.ghost ? ' ghost' : '');
      b.textContent = a.label;
      b.addEventListener('click', a.fn);
      act.appendChild(b);
    });
    modal.classList.remove('hidden');
  }
  function closeModal() { modal.classList.add('hidden'); }

  // ---------------------------------------------------------------------------
  // Input — touch D-pad + action buttons, keyboard
  // ---------------------------------------------------------------------------
  function bindHold(el, fn) {
    let timer = null;
    const start = (e) => {
      e.preventDefault();
      fn();
      timer = setTimeout(function rep() { fn(); timer = setTimeout(rep, 140); }, 260);
    };
    const stop = () => { if (timer) { clearTimeout(timer); timer = null; } };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('mousedown', start);
    ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(ev => el.addEventListener(ev, stop));
  }

  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  document.querySelectorAll('.dbtn[data-dir]').forEach(btn => {
    bindHold(btn, () => { const d = DIRS[btn.dataset.dir]; tryMove(d[0], d[1]); });
  });

  document.getElementById('btn-a').addEventListener('click', (e) => { e.preventDefault(); actionButton(); });
  document.getElementById('btn-b').addEventListener('click', (e) => { e.preventDefault(); openJournal(); });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const map = {
      arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
      arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
    };
    if (map[k]) { e.preventDefault(); const dir = DIRS[map[k]]; tryMove(dir[0], dir[1]); }
    else if (k === ' ' || k === 'enter') { e.preventDefault(); actionButton(); }
    else if (k === 'i' || k === 'tab') { e.preventDefault(); openJournal(); }
    else if (k === 'escape') { closeModal(); busy = false; }
  });

  // prevent iOS double-tap zoom / scroll on the game surface
  ['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
  document.getElementById('viewport').addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  // ---------------------------------------------------------------------------
  // Screen navigation & boot
  // ---------------------------------------------------------------------------
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  }

  function startGame() {
    show('game-screen');
    // defer so layout is settled before measuring the viewport
    requestAnimationFrame(() => { resize(); updateHud(); renderLog(); draw(); });
  }

  document.getElementById('btn-new').addEventListener('click', () => {
    if (hasSave() && !confirm('Start a new quest? This overwrites your saved game.')) return;
    newGame(); save(); startGame();
  });
  document.getElementById('btn-continue').addEventListener('click', () => {
    if (load()) startGame(); else { newGame(); startGame(); }
  });
  document.getElementById('btn-help').addEventListener('click', () => show('help-screen'));
  document.getElementById('btn-help-back').addEventListener('click', () => show('title-screen'));

  if (hasSave()) document.getElementById('btn-continue').hidden = false;
})();
