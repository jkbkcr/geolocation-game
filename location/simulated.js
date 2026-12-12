// Simulated walker for desk testing. Walks a route (or towards a tapped
// target) at walking speed and adds GPS-like noise, one fix per second.
import { toLocal, toLatLon } from '../core/geo.js';

export class SimulatedWalker {
  constructor({ origin, route = [], speedMps = 1.4, noiseM = 6, intervalMs = 1000, pauseSec = 8 }) {
    this.name = 'SIM';
    this.origin = origin;
    this.route = route.map(([lat, lon]) => toLocal(origin, lat, lon));
    this.speed = speedMps;
    this.noise = noiseM;
    this.interval = intervalMs;
    this.pos = this.route[0] ? { ...this.route[0] } : { x: 0, y: 0 };
    this.leg = 1;
    this.target = null;   // manual target from a tap overrides the route
    this.paused = false;
    this.pauseSec = pauseSec; // stand still at each route point, like a player would
    this.wait = 0;
    this.timer = null;
  }

  // Walk to a local point (metres) instead of following the route.
  goTo(x, y) { this.target = { x, y }; }
  // Jump straight to a point (teleport), useful for testing.
  jumpTo(x, y) { this.pos = { x, y }; this.target = { x, y }; }
  // Joystick: walk in a direction (m/s, x east, y north); 0,0 = stop.
  setVelocity(vx, vy) { this.vel = (vx || vy) ? { x: vx, y: vy } : null; if (this.vel) this.target = { ...this.pos }; }
  togglePause() { this.paused = !this.paused; return this.paused; }

  start(onFix) {
    const tick = () => {
      if (!this.paused) this.step(this.interval / 1000);
      // Gaussian-ish noise (sum of uniforms)
      const n = () => (Math.random() + Math.random() + Math.random() - 1.5) * this.noise / 1.5;
      const { lat, lon } = toLatLon(this.origin, this.pos.x + n(), this.pos.y + n());
      onFix({ lat, lon, accuracy: Math.round(this.noise + Math.random() * 4), t: Date.now() });
    };
    tick();
    this.timer = setInterval(tick, this.interval);
  }

  stop() { clearInterval(this.timer); this.timer = null; }

  step(dt) {
    if (this.vel) { this.pos = { x: this.pos.x + this.vel.x * dt, y: this.pos.y + this.vel.y * dt }; this.target = { ...this.pos }; return; }
    if (this.wait > 0) { this.wait -= dt; return; }
    let goal = this.target ?? this.route[this.leg];
    if (!goal) return;
    const dx = goal.x - this.pos.x, dy = goal.y - this.pos.y;
    const d = Math.hypot(dx, dy), move = this.speed * dt;
    if (d <= move) {
      this.pos = { ...goal };
      if (!this.target && this.route.length > 1) { this.leg = (this.leg + 1) % this.route.length; this.wait = this.pauseSec; }
    } else {
      this.pos = { x: this.pos.x + (dx / d) * move, y: this.pos.y + (dy / d) * move };
    }
  }
}
