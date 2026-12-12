// "Posunuté GPS" for testing away from the game area: your real walking,
// moved so that where you were when it started = the game origin (square).
// Walk 20 m north at home -> you walk 20 m north from the square in the game.
import { GeolocationProvider } from './gps.js';
import { toLocal, toLatLon } from '../core/geo.js';

export class ShiftedGps {
  constructor({ origin, anchorKey = 'geogame-lab:anchor' }) {
    this.name = 'POSUN';
    this.origin = origin;
    this.key = anchorKey;
    this.gps = new GeolocationProvider();
    try { this.anchor = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { this.anchor = null; }
  }

  // Next fix becomes the square again
  recenter() { this.anchor = null; localStorage.removeItem(this.key); }

  start(onFix, onError) {
    this.gps.start((fix) => {
      if (!this.anchor) { this.anchor = { lat: fix.lat, lon: fix.lon }; localStorage.setItem(this.key, JSON.stringify(this.anchor)); }
      const d = toLocal(this.anchor, fix.lat, fix.lon);   // metres from the anchor
      const { lat, lon } = toLatLon(this.origin, d.x, d.y);
      onFix({ ...fix, lat, lon });
    }, onError);
  }

  stop() { this.gps.stop(); }
}
