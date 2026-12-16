import { inForestOne } from '../core/mech/forest.js';
// Canvas map in local metres. North up. No basemap.
// Draws: 50 m grid, zones (brighter when you're inside), trail, revealed
// points, accuracy circle and position dot. Investigation points stay hidden
// until revealed.

export class MapView {
  constructor(canvas, game) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.scale = 2;            // px per metre
    this.center = { x: 0, y: 0 };
    this.follow = true;
    this.state = null;
    this.view = null;
    this.onTap = null;         // (x, y) in metres
    this.onFollowChange = null;
    this.basemap = null;
    this.resize();
    // The canvas shrinks when the clue card opens (no window resize event),
    // so watch the element itself; otherwise the drawing gets stretched.
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bindGestures();
  }

  resize() {
    const dpr = devicePixelRatio || 1;
    const r = this.c.getBoundingClientRect();
    this.c.width = Math.round(r.width * dpr);
    this.c.height = Math.round(r.height * dpr);
    this.w = r.width; this.h = r.height;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  zoom(f) { this.scale = Math.min(12, Math.max(0.3, this.scale * f)); this.draw(); }
  setFollow(on) {
    this.follow = on; this.onFollowChange?.(on);
    if (on && this.state?.position) this.center = { x: this.state.position.x, y: this.state.position.y }; // jump back to me now
    this.draw();
  }

  toScreen(p) { return [this.w / 2 + (p.x - this.center.x) * this.scale, this.h / 2 - (p.y - this.center.y) * this.scale]; }
  toWorld(sx, sy) { return { x: this.center.x + (sx - this.w / 2) / this.scale, y: this.center.y - (sy - this.h / 2) / this.scale }; }

  bindGestures() {
    const pts = new Map();
    let start = null, moved = false, pinch = null;
    this.c.addEventListener('pointerdown', (e) => {
      try { this.c.setPointerCapture(e.pointerId); } catch {}
      pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      moved = false;
      start = { x: e.offsetX, y: e.offsetY, cx: this.center.x, cy: this.center.y };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.scale }; moved = true; }
    });
    this.c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        this.scale = Math.min(12, Math.max(0.3, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
        moved = true; this.draw(); return;
      }
      const dx = e.offsetX - start.x, dy = e.offsetY - start.y;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true;
      if (this.follow) this.setFollow(false);
      this.center = { x: start.cx - dx / this.scale, y: start.cy + dy / this.scale };
      this.draw();
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      // After a pinch, keep panning from where the remaining finger is now,
      // instead of from where the first finger went down (that made the view jump).
      if (pts.size === 1) {
        const [r] = [...pts.values()];
        start = { x: r.x, y: r.y, cx: this.center.x, cy: this.center.y };
      }
      if (!moved && pts.size === 0 && e.type === 'pointerup') { const w = this.toWorld(e.offsetX, e.offsetY); this.onTap?.(w.x, w.y); }
    };
    this.c.addEventListener('pointerup', up);
    this.c.addEventListener('pointercancel', up);
    this.c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  }

  update(state, view) {
    this.state = state; this.view = view;
    if (this.follow && state.position && !this.hideMe()) this.center = { x: state.position.x, y: state.position.y };
    this.draw();
  }

  // Event "Výpadek mapy": your own position isn't shown.
  hideMe() { return !!this.view?.lab?.mech?.event?.hideMe; }

  draw() {
    const { ctx, w, h } = this;
    if (!w) return;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    this.drawBasemap();
    this.drawGrid();
    // Before the start the layout preview shows only while the 🎛 panel is
    // open (Jakub); otherwise a blind map: just the streets around you.
    if (this.view?.lab?.status === 'idle' && !document.body.classList.contains('orgopen')) {
      if (this.state) { this.drawStart(); this.drawPosition(); } // no fog yet: it spreads once the game starts
      this.drawScale();
      return;
    }
    const active = new Set(this.view?.activeZones ?? []);
    const dark = new Set(this.view?.lab?.dark ?? []);
    for (const z of this.game.zones) this.drawZone(z, active.has(z.id), dark.has(z.id));
    this.drawHazards();
    this.drawBreadLine();
    this.drawLabAreas();
    this.drawAttribution();
    if (!this.state) return;
    this.drawHints();
    this.drawBeacon();
    this.drawQuest();
    const eclipse = this.view?.lab?.mech?.event?.eclipse; // Zatmění: only a small circle, no trail
    const preview = this.view?.lab?.status === 'idle'; // before the start: the whole layout, no fog
    // The forest and its trolls lie UNDER the fog: you uncover them like the rest of the map
    this.drawForest();
    this.drawMonsters();
    if ((this.view?.lab?.enabled.fog && !preview) || eclipse) { this.drawFog(eclipse); if (this.view.lab.mech?.hintsInFog && !eclipse) this.drawHints(); } // Svítilna
    this.drawRevealed();
    if (!this.hideMe()) this.drawTrail();
    this.drawFound();
    this.drawEndPlace();
    this.drawForestBlind(); // inside the forest you don't see out
    this.drawStart();
    if (this.hideMe()) this.drawForgeArrow(); else this.drawPosition();
    this.drawCompass();
    this.drawScale();
  }

  setBasemap(b) { this.basemap = b; this.draw(); }

  // Dim OpenStreetMap layer: just enough to recognise streets at night.
  drawBasemap() {
    const b = this.basemap;
    if (!b) return;
    const { ctx } = this;
    const poly = (pts, close) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = this.toScreen({ x: pts[i], y: pts[i + 1] });
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      if (close) ctx.closePath();
    };
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // An area is a flat [x,y,…] ring, or { r: [outer, hole, …] } (multipolygon, e.g. the castle courtyard)
    const area = (a) => {
      if (!a.r) { poly(a, true); return; }
      ctx.beginPath();
      for (const ring of a.r) for (let i = 0; i < ring.length; i += 2) {
        const [x, y] = this.toScreen({ x: ring[i], y: ring[i + 1] });
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        if (i === ring.length - 2) ctx.closePath();
      }
    };
    ctx.fillStyle = '#0b1a10'; for (const p of b.green) { area(p); ctx.fill('evenodd'); }
    ctx.fillStyle = '#0c1a2c'; for (const p of b.water) { area(p); ctx.fill('evenodd'); }
    ctx.strokeStyle = '#13263d';
    for (const w of b.waterways) { ctx.lineWidth = Math.max(1, (w.k === 'river' ? 12 : 3) * this.scale); poly(w.p); ctx.stroke(); }
    if (this.scale > 0.6) {
      ctx.fillStyle = '#161616'; ctx.strokeStyle = '#242424'; ctx.lineWidth = 1;
      for (const p of b.buildings) { area(p); ctx.fill('evenodd'); ctx.stroke(); }
    }
    const W = { major: 9, minor: 6, service: 3.5, path: 2 };
    const C = { major: '#3e3e3e', minor: '#343434', service: '#2a2a2a', path: '#2e2e2e' };
    for (const k of ['path', 'service', 'minor', 'major']) {
      ctx.strokeStyle = C[k]; ctx.lineWidth = Math.max(k === 'path' ? 0.7 : 1, W[k] * this.scale);
      if (k === 'path') ctx.setLineDash([2, 3]);
      for (const r of b.roads) if (r.k === k) { poly(r.p); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  drawAttribution() {
    if (!this.basemap?.attribution) return;
    const { ctx, w, h } = this;
    ctx.fillStyle = '#4a4a4a'; ctx.font = '10px system-ui'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(this.basemap.attribution, w - 6, h - 6);
  }

  drawGrid() {
    const { ctx, w, h } = this;
    const step = this.scale < 0.8 ? 200 : 50;
    const tl = this.toWorld(0, 0), br = this.toWorld(w, h);
    ctx.strokeStyle = this.basemap?.roads.length ? '#0a0a0a' : '#0e0e0e'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = Math.floor(tl.x / step) * step; x <= br.x; x += step) { const [sx] = this.toScreen({ x, y: 0 }); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); }
    for (let y = Math.floor(br.y / step) * step; y <= tl.y; y += step) { const [, sy] = this.toScreen({ x: 0, y }); ctx.moveTo(0, sy); ctx.lineTo(w, sy); }
    ctx.stroke();
    // origin cross
    const [ox, oy] = this.toScreen({ x: 0, y: 0 });
    ctx.strokeStyle = '#222'; ctx.beginPath(); ctx.moveTo(ox - 6, oy); ctx.lineTo(ox + 6, oy); ctx.moveTo(ox, oy - 6); ctx.lineTo(ox, oy + 6); ctx.stroke();
  }

  shapePath(shape) {
    const { ctx } = this;
    ctx.beginPath();
    if (shape.type === 'circle') {
      const [x, y] = this.toScreen(shape.center);
      ctx.arc(x, y, shape.radius * this.scale, 0, Math.PI * 2);
    } else {
      for (const part of shape.type === 'multi' ? shape.parts : [shape]) {
        part.points.forEach((p, i) => { const [x, y] = this.toScreen(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.closePath();
      }
    }
  }

  drawZone(z, active, dark) {
    const { ctx } = this;
    if (this.view?.lab?.inactive?.includes(z.id)) return; // sits out this game (only a clue)
    if (dark) z = { ...z, color: '#2a2a2a' };
    const T = this.view?.lab?.mech?.zoneTypes?.byZone?.[z.id];
    this.shapePath(z.shape);
    if (T) {
      // Special zones (Kovárna, Knihovna…): their own colour, thick double edge, big icon + name
      const col = T.color ?? '#ffb040';
      ctx.globalAlpha = active ? 0.4 : 0.25; ctx.fillStyle = col; ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#000'; ctx.lineWidth = 7; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
      const c = z.shape.type === 'circle' ? z.shape.center : centroid(z.shape.points);
      const [x, y] = this.toScreen(c);
      ctx.font = '24px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(T.icon, x, y - 6);
      ctx.font = 'bold 12px system-ui'; ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.strokeText(T.name, x, y + 16); ctx.fillText(T.name, x, y + 16); ctx.textBaseline = 'alphabetic';
      this.drawLooted(z, x + 20, y - 14);
      return;
    }
    // Ordinary zones: a faint fill and the outline, no names (a clean, dark map)
    ctx.globalAlpha = active ? 0.12 : 0.05; ctx.fillStyle = z.color ?? '#446'; ctx.fill();
    ctx.globalAlpha = active ? 1 : 0.6; ctx.strokeStyle = z.color ?? '#446'; ctx.lineWidth = active ? 2.5 : 1.5; ctx.stroke();
    ctx.globalAlpha = 1;
    const sh = z.shape.type === 'multi' ? z.shape.parts[0] : z.shape;
    this.drawLooted(z, ...this.toScreen(sh.type === 'circle' ? sh.center : centroid(sh.points)));
  }

  // Knihovna visited: the special zones show on top of the fog and the forest
  drawRevealed() {
    const Z = this.view?.lab?.mech?.zoneTypes;
    if (!Z?.revealed?.length) return;
    const { ctx } = this;
    ctx.save();
    for (const z of this.game.zones) {
      const T = Z.byZone?.[z.id];
      if (!T || !Z.revealed.includes(z.id) || this.view?.lab?.inactive?.includes(z.id)) continue;
      const col = T.color ?? '#ffb040';
      this.shapePath(z.shape);
      ctx.globalAlpha = 0.9; ctx.setLineDash([6, 4]); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      const c = z.shape.type === 'circle' ? z.shape.center : centroid(z.shape.points);
      const [x, y] = this.toScreen(c);
      ctx.globalAlpha = 0.85; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(x, y - 6, 15, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.font = '20px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(T.icon, x, y - 6);
    }
    ctx.restore();
  }

  // Zone already visited (first-visit points taken): a small ✓
  drawLooted(z, x, y) {
    if (this.state?.lab?.visited?.[z.id] == null) return;
    const { ctx } = this;
    ctx.globalAlpha = 0.9; ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9fe08a'; ctx.fillText('✓', x, y); ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }

  // Lab: the zone with a curse (red, blinking ⚠). See core/mech/.
  drawHazards() {
    const M = this.view?.lab?.mech;
    if (!M || this.view.lab.status !== 'running') return;
    const { ctx } = this;
    const zone = (id) => this.game.zones.find((z) => z.id === id);
    const mark = (z, sym, col) => {
      const c = z.shape.type === 'circle' ? z.shape.center : centroid(z.shape.points);
      const [x, y] = this.toScreen(c);
      ctx.globalAlpha = 0.9; ctx.fillStyle = col; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(sym, x, y); ctx.textBaseline = 'alphabetic';
    };
    ctx.save();
    const O = M.outage;
    if (O?.active) {
      const z = zone(O.zone);
      if (z) {
        const blink = 0.5 + 0.5 * Math.sin(Date.now() / 250);
        this.shapePath(z.shape);
        ctx.globalAlpha = 0.15 + 0.2 * blink; ctx.fillStyle = '#e04020'; ctx.fill();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#ff5a30'; ctx.lineWidth = 4; ctx.setLineDash([10, 6]); ctx.stroke(); ctx.setLineDash([]);
        mark(z, '⚠', '#ff7a50');
      }
    }
    ctx.restore();
  }


  drawTrail() {
    const { ctx } = this;
    const t = this.state.trail;
    if (t.length < 2) return;
    ctx.strokeStyle = '#3d5a6a'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.7;
    ctx.beginPath();
    t.forEach(([x, y], i) => { const [sx, sy] = this.toScreen({ x, y }); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
    ctx.stroke(); ctx.globalAlpha = 1;
  }

  // Dashed search areas for clues not yet found. The true point stays hidden.
  drawHints() {
    const { ctx } = this;
    const found = new Set((this.view?.found ?? []).map((f) => f.id));
    const hidden = new Set(this.view?.hidden ?? []);
    ctx.save();
    ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#8a7a4a'; ctx.fillStyle = '#8a7a4a';
    for (const p of this.game.points) {
      if (!p.hintArea || found.has(p.id) || hidden.has(p.id)) continue;
      const col = '#8a7a4a';
      ctx.strokeStyle = col; ctx.fillStyle = col;
      this.shapePath(p.hintArea);
      ctx.globalAlpha = 0.06; ctx.fill();
      ctx.globalAlpha = 0.55; ctx.stroke();
      const [x, y] = this.toScreen(p.hintArea.center);
      ctx.globalAlpha = 0.6; ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', x, y);
    }
    ctx.restore();
  }

  // Lab: bonus circle that moves on a schedule
  drawBeacon() {
    const b = this.view?.lab?.beacon;
    if (!b) return;
    const { ctx } = this;
    const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 400);
    ctx.save();
    for (const c of b.centers ?? [b.center]) {
      const [x, y] = this.toScreen(c);
      ctx.beginPath(); ctx.arc(x, y, b.radius * this.scale, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200,120,40,${0.08 + 0.08 * pulse})`; ctx.fill();
      ctx.strokeStyle = '#c07828'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#c07828'; ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('✦', x, y);
    }
    // Detector: where it goes next (dashed, faint)
    ctx.setLineDash([4, 5]);
    for (const c of b.next ?? []) {
      const [x, y] = this.toScreen(c);
      ctx.beginPath(); ctx.arc(x, y, b.radius * this.scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(200,120,40,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(200,120,40,.7)'; ctx.font = '13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('📡', x, y);
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // LES: the forest as grid cells. From outside it is solid (you can't see
  // into it); from inside it is see-through and shows the monsters.
  drawForest() {
    const F = this.view?.lab?.mech?.forest;
    if (!F?.forests?.length || !['running', 'idle', 'paused'].includes(this.view.lab.status)) return; // idle: preview of the start
    const { ctx } = this, cell = F.cell ?? 10;
    ctx.save();
    for (const k of F.forests) {
      const G = k.grid;
      if (!G) continue;
      const w = G.cell * this.scale + 0.5;
      const preview = this.view.lab.status === 'idle';
      ctx.globalAlpha = F.inside ? 0.35 : 0.97;
      // Before the start: only the forest's edge (outline), nothing filled
      if (preview) {
        const on = (i, j) => i >= 0 && j >= 0 && i < G.cols && j < G.rows && G.bits[j * G.cols + i] === 1;
        ctx.beginPath();
        for (let j = 0; j < G.rows; j++) for (let i = 0; i < G.cols; i++) {
          if (!on(i, j)) continue;
          const x0 = (G.x0 + i) * G.cell, y0 = (G.y0 + j) * G.cell, x1 = x0 + G.cell, y1 = y0 + G.cell;
          const seg = (a, b) => { const [ax, ay] = this.toScreen(a), [bx, by] = this.toScreen(b); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); };
          if (!on(i - 1, j)) seg({ x: x0, y: y0 }, { x: x0, y: y1 });
          if (!on(i + 1, j)) seg({ x: x1, y: y0 }, { x: x1, y: y1 });
          if (!on(i, j - 1)) seg({ x: x0, y: y0 }, { x: x1, y: y0 });
          if (!on(i, j + 1)) seg({ x: x0, y: y1 }, { x: x1, y: y1 });
        }
        ctx.globalAlpha = 0.95; ctx.strokeStyle = '#5fd36a'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.stroke();
      } else for (let j = 0; j < G.rows; j++) for (let i = 0; i < G.cols; i++) {
        if (!G.bits[j * G.cols + i]) continue;
        const gx = G.x0 + i, gy = G.y0 + j;
        // edge cells lighter: the forest looks like it has a canopy edge
        const edge = !G.bits[j * G.cols + i - 1] || !G.bits[j * G.cols + i + 1] || !G.bits[(j - 1) * G.cols + i] || !G.bits[(j + 1) * G.cols + i];
        const [sx, sy] = this.toScreen({ x: gx * G.cell, y: (gy + 1) * G.cell });
        ctx.fillStyle = edge ? '#1d5226' : (((gx * 73856093) ^ (gy * 19349663)) >>> 0) % 7 < 3 ? '#0f3017' : '#123a1c';
        ctx.fillRect(sx, sy, w, w);
      }
    }
    ctx.restore();
  }

  // Inside the forest: everything outside it is dark (you don't see out).
  drawForestBlind() {
    const F = this.view?.lab?.mech?.forest;
    if (!F?.inside || !['running', 'paused'].includes(this.view.lab.status)) return; // not in the preview before the start
    const { w, h } = this, dpr = devicePixelRatio || 1;
    if (!this.blind) this.blind = document.createElement('canvas');
    const f = this.blind;
    if (f.width !== this.c.width || f.height !== this.c.height) { f.width = this.c.width; f.height = this.c.height; }
    const g = f.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.97)'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (const k of F.forests) {
      const G = k.grid;
      if (!G) continue;
      const cw = G.cell * this.scale + 0.8;
      for (let j = 0; j < G.rows; j++) for (let i = 0; i < G.cols; i++) {
        if (!G.bits[j * G.cols + i]) continue;
        const [sx, sy] = this.toScreen({ x: (G.x0 + i) * G.cell, y: (G.y0 + j + 1) * G.cell });
        g.fillRect(sx - 0.4, sy - 0.4, cw, cw);
      }
    }
    this.ctx.save(); this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.drawImage(f, 0, 0); this.ctx.restore();
  }

  drawMonsters() {
    const F = this.view?.lab?.mech?.forest;
    if (!F?.monsters?.length) return;
    const { ctx } = this;
    ctx.save();
    for (const m of F.monsters) {
      const [x, y] = this.toScreen(m);
      ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.icon, x, y);
      ctx.font = 'bold 11px system-ui'; ctx.fillStyle = '#e0f0c0'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      const label = `${m.name}${m.level ? ` (${m.level})` : ''}`;
      ctx.strokeText(label, x, y + 18); ctx.fillText(label, x, y + 18);
    }
    ctx.restore();
  }

  // Before the start: the line Tržiště → Pekárna with the bread price
  drawBreadLine() {
    const Z = this.view?.lab?.mech?.zoneTypes;
    if (!Z?.breadLine || this.view.lab.started) return;
    const { ctx } = this;
    const [ax, ay] = this.toScreen(Z.breadLine.a), [bx, by] = this.toScreen(Z.breadLine.b);
    ctx.save();
    ctx.strokeStyle = '#e0a860'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const d = Math.round(Math.hypot(Z.breadLine.a.x - Z.breadLine.b.x, Z.breadLine.a.y - Z.breadLine.b.y));
    const txt = `🍞 ${d} m → chléb ${Z.breadBase} b`;
    ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(txt).width + 12;
    ctx.globalAlpha = 0.85; ctx.fillStyle = '#000'; ctx.fillRect(mx - tw / 2, my - 11, tw, 22);
    ctx.globalAlpha = 1; ctx.fillStyle = '#f0c890'; ctx.fillText(txt, mx, my);
    ctx.restore();
  }

  // Lab: quest place (🧭 pulsing).
  drawQuest() {
    const M = this.view?.lab?.mech;
    const { ctx } = this;
    ctx.save();
    const q = M?.quests?.open;
    if (q) {
      const [x, y] = this.toScreen(q.spot), pulse = 0.5 + 0.5 * Math.sin(Date.now() / 300);
      ctx.beginPath(); ctx.arc(x, y, q.r * this.scale, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(90,200,220,${0.12 + 0.12 * pulse})`; ctx.fill();
      ctx.strokeStyle = '#5ac8dc'; ctx.lineWidth = 3; ctx.stroke();
      ctx.font = '20px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🧭', x, y);
      ctx.font = 'bold 12px system-ui'; ctx.fillStyle = '#8ae0f0'; ctx.fillText(`Výprava ${q.k + 1}`, x, y - q.r * this.scale - 10);
    }
    ctx.restore();
  }

  // Event "Výpadek mapy": an arrow in the middle of the screen pointing from
  // you to the Kovárna (your position itself stays hidden).
  drawForgeArrow() {
    const f = this.view?.lab?.mech?.forgeAt, p = this.state?.position;
    if (!f || !p) return;
    const ang = Math.atan2(-(f.y - p.y), f.x - p.x); // screen y goes down
    const cx = this.w / 2, cy = this.h / 2, { ctx } = this;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(-14, -18); ctx.lineTo(-6, 0); ctx.lineTo(-14, 18); ctx.closePath();
    ctx.fillStyle = '#e08a30'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#f0b060'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`📡 Výpadek mapy – ⚒ Kovárna ${Math.round(Math.hypot(f.x - p.x, f.y - p.y))} m`, cx, cy + 50);
  }

  // Lab: game boundary (red dashed line) and the forge (⚒ zone).
  drawLabAreas() {
    const L = this.game.lab;
    if (!L || !this.view?.lab) return;
    const { ctx } = this;
    const E = this.view.lab.enabled ?? {};
    ctx.save();
    if (E.boundary && L.boundary?.shape) {
      this.shapePath(L.boundary.shape);
      ctx.strokeStyle = this.view.lab.mech?.boundary?.outside ? '#ff5040' : 'rgba(220,80,60,.75)';
      ctx.lineWidth = 3; ctx.setLineDash([12, 8]); ctx.stroke(); ctx.setLineDash([]);
    }
    if (E.inventory && L.forge?.shape) {
      const inside = !!this.view.lab.mech?.inventory?.forge?.inside;
      this.shapePath(L.forge.shape);
      ctx.globalAlpha = inside ? 0.45 : 0.25; ctx.fillStyle = '#c06a20'; ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#e08a30'; ctx.lineWidth = inside ? 3 : 2; ctx.stroke();
      const c = centroid(L.forge.shape.points);
      const [x, y] = this.toScreen(c);
      ctx.fillStyle = '#f0b060'; ctx.font = 'bold 18px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚒', x, y);
      ctx.font = 'bold 12px system-ui'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('Kovárna', x, y - 14);
    }
    ctx.restore();
  }

  // Lab: meeting point after the end of the game (pulsing flag)
  drawEndPlace() {
    const E = this.view?.lab?.endPlace;
    if (!E?.show) return;
    const { ctx } = this;
    const [x, y] = this.toScreen(E);
    const t = (Date.now() % 1600) / 1600;
    ctx.save();
    for (const k of [0, 0.5]) {
      const f = (t + k) % 1;
      ctx.beginPath(); ctx.arc(x, y, 10 + f * 40, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(120,220,140,${1 - f})`; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = '#5ad070'; ctx.fill();
    ctx.font = '20px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('🚩', x + 2, y - 14);
    ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#a8f0b8';
    ctx.fillText(E.name, x, y + 26);
    ctx.restore();
  }

  // Lab: compass item: arrow at the map edge pointing to the nearest beacon
  drawCompass() {
    const b = this.view?.lab?.beacon, p = this.state?.position;
    if (!b || !p || !this.view.lab.mech?.compass) return;
    const near = (b.centers ?? [b.center]).reduce((a, c) => (!a || Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? c : a), null);
    const [sx, sy] = this.toScreen(near);
    if (sx > 20 && sy > 20 && sx < this.w - 20 && sy < this.h - 20) return; // on screen already
    const cx = this.w / 2, cy = this.h / 2, ang = Math.atan2(sy - cy, sx - cx);
    const r = Math.min(this.w, this.h) / 2 - 28;
    const ax = cx + Math.cos(ang) * r, ay = cy + Math.sin(ang) * r;
    const { ctx } = this;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-3, 0); ctx.lineTo(-8, 10); ctx.closePath();
    ctx.fillStyle = '#e09030'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#e09030'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`🧭 ${Math.round(Math.hypot(near.x - p.x, near.y - p.y))} m`, ax - Math.cos(ang) * 26, ay - Math.sin(ang) * 26);
  }

  // Lab: fog of war. Black everywhere except 80 m around you and 40 m
  // around every point of your trail.
  drawFog(eclipse = null) {
    const { w, h } = this;
    const dpr = devicePixelRatio || 1;
    if (!this.fog) this.fog = document.createElement('canvas');
    const f = this.fog;
    if (f.width !== this.c.width || f.height !== this.c.height) { f.width = this.c.width; f.height = this.c.height; }
    const g = f.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.96)'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    const hole = (p, r) => {
      const [x, y] = this.toScreen(p), R = r * this.scale;
      if (x < -R || y < -R || x > w + R || y > h + R) return;
      const grad = g.createRadialGradient(x, y, R * 0.6, x, y, R);
      grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
    };
    const t = eclipse ? [] : this.state.trail; // Zatmění: the trail stays dark
    const step = Math.max(1, Math.floor(t.length / 400));
    for (let i = 0; i < t.length; i += step) hole({ x: t[i][0], y: t[i][1] }, this.view.lab.fog?.trail ?? 40);
    if (this.state.position && !this.hideMe()) hole(this.state.position, eclipse ?? this.view.lab.fog?.radius ?? 80);
    this.ctx.save(); this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.drawImage(f, 0, 0); this.ctx.restore();
  }

  drawFound() {
    const { ctx } = this;
    const found = new Set((this.view?.found ?? []).map((f) => f.id));
    for (const p of this.game.points) {
      if (!found.has(p.id)) continue;
      const [x, y] = this.toScreen(p.shape.center);
      ctx.fillStyle = '#6f8f6f'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); // explored: just a dot
    }
  }

  drawPosition() {
    const p = this.state.position;
    if (!p) return;
    const { ctx } = this;
    const [x, y] = this.toScreen(p);
    if (p.accuracy) {
      ctx.beginPath(); ctx.arc(x, y, p.accuracy * this.scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(90,120,160,0.08)'; ctx.fill();
      ctx.strokeStyle = 'rgba(90,120,160,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#6a8cb0'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
  }

  // Start of every game (lab.json start): a safe circle the Les never enters.
  drawStart() {
    // The start zone (lab.json start.zone): blue dashed outline + "Start"
    const id = this.game.lab?.start?.zone, Z = id && this.game.zones.find((z) => z.id === id);
    if (!Z || !this.view?.lab) return;
    const { ctx } = this;
    ctx.save();
    this.shapePath(Z.shape);
    ctx.fillStyle = 'rgba(111,176,255,0.12)'; ctx.fill();
    ctx.strokeStyle = '#6fb0ff'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.globalAlpha = 0.9; ctx.stroke(); ctx.setLineDash([]);
    const c = Z.shape.type === 'circle' ? Z.shape.center : centroid(Z.shape.type === 'multi' ? Z.shape.parts[0].points : Z.shape.points);
    const [x, y] = this.toScreen(c);
    ctx.fillStyle = '#9cc8ff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Start', x, y);
    ctx.restore();
  }

  drawScale() {
    const { ctx, h } = this;
    const m = this.scale < 0.8 ? 100 : this.scale < 3 ? 50 : 20;
    const px = m * this.scale;
    ctx.strokeStyle = '#666'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(10, h - 12); ctx.lineTo(10 + px, h - 12); ctx.moveTo(10, h - 16); ctx.lineTo(10, h - 8); ctx.moveTo(10 + px, h - 16); ctx.lineTo(10 + px, h - 8); ctx.stroke();
    ctx.fillStyle = '#777'; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText(`${m} m`, 14 + px, h - 8);
  }
}

function centroid(pts) {
  const s = pts.reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
  return { x: s.x / pts.length, y: s.y / pts.length };
}
