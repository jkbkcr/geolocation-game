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
    this.resize();
    addEventListener('resize', () => this.resize());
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
  setFollow(on) { this.follow = on; this.onFollowChange?.(on); this.draw(); }

  toScreen(p) { return [this.w / 2 + (p.x - this.center.x) * this.scale, this.h / 2 - (p.y - this.center.y) * this.scale]; }
  toWorld(sx, sy) { return { x: this.center.x + (sx - this.w / 2) / this.scale, y: this.center.y - (sy - this.h / 2) / this.scale }; }

  bindGestures() {
    const pts = new Map();
    let start = null, moved = false, pinch = null;
    this.c.addEventListener('pointerdown', (e) => {
      this.c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      moved = false;
      start = { x: e.offsetX, y: e.offsetY, cx: this.center.x, cy: this.center.y };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.scale }; }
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
      if (!moved && pts.size === 0 && e.type === 'pointerup') { const w = this.toWorld(e.offsetX, e.offsetY); this.onTap?.(w.x, w.y); }
    };
    this.c.addEventListener('pointerup', up);
    this.c.addEventListener('pointercancel', up);
    this.c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  }

  update(state, view) {
    this.state = state; this.view = view;
    if (this.follow && state.position) this.center = { x: state.position.x, y: state.position.y };
    this.draw();
  }

  draw() {
    const { ctx, w, h } = this;
    if (!w) return;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    this.drawGrid();
    const active = new Set(this.view?.activeZones ?? []);
    for (const z of this.game.zones) this.drawZone(z, active.has(z.id));
    if (!this.state) return;
    this.drawTrail();
    this.drawFound();
    this.drawPosition();
    this.drawScale();
  }

  drawGrid() {
    const { ctx, w, h } = this;
    const step = this.scale < 0.8 ? 200 : 50;
    const tl = this.toWorld(0, 0), br = this.toWorld(w, h);
    ctx.strokeStyle = '#0e0e0e'; ctx.lineWidth = 1; ctx.beginPath();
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
      shape.points.forEach((p, i) => { const [x, y] = this.toScreen(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.closePath();
    }
  }

  drawZone(z, active) {
    const { ctx } = this;
    this.shapePath(z.shape);
    ctx.globalAlpha = active ? 0.35 : 0.1; ctx.fillStyle = z.color ?? '#446'; ctx.fill();
    ctx.globalAlpha = active ? 0.9 : 0.35; ctx.strokeStyle = z.color ?? '#446'; ctx.lineWidth = active ? 2 : 1; ctx.stroke();
    ctx.globalAlpha = 1;
    // Label just inside the top edge, so it doesn't sit under the position dot
    const c = z.shape.type === 'circle' ? z.shape.center : centroid(z.shape.points);
    const top = z.shape.type === 'circle' ? c.y + z.shape.radius : Math.max(...z.shape.points.map((p) => p.y));
    const [x] = this.toScreen(c), [, y] = this.toScreen({ x: 0, y: top });
    ctx.fillStyle = active ? '#9a9a9a' : '#3a3a3a'; ctx.font = '12px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(z.name, x, y + 16);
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

  drawFound() {
    const { ctx } = this;
    const found = new Set((this.view?.found ?? []).map((f) => f.id));
    for (const p of this.game.points) {
      if (!found.has(p.id)) continue;
      const [x, y] = this.toScreen(p.shape.center);
      ctx.fillStyle = '#6f8f6f'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5a6a5a'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(p.title, x, y - 8);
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

  drawScale() {
    const { ctx, h } = this;
    const m = this.scale < 0.8 ? 100 : this.scale < 3 ? 50 : 20;
    const px = m * this.scale;
    ctx.strokeStyle = '#444'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(10, h - 12); ctx.lineTo(10 + px, h - 12); ctx.moveTo(10, h - 16); ctx.lineTo(10, h - 8); ctx.moveTo(10 + px, h - 16); ctx.lineTo(10 + px, h - 8); ctx.stroke();
    ctx.fillStyle = '#444'; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText(`${m} m`, 14 + px, h - 8);
  }
}

function centroid(pts) {
  const s = pts.reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
  return { x: s.x / pts.length, y: s.y / pts.length };
}
