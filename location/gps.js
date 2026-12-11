// Real GPS via the browser Geolocation API.
//
// When you stand still, the browser may stop sending new fixes. The geofence
// needs several fixes in a row to unlock, so we repeat the last fix every
// `heartbeatMs` while no new one arrives (only while it is still fresh).
export class GeolocationProvider {
  constructor({ heartbeatMs = 3000, maxRepeatAgeMs = 30000 } = {}) {
    this.name = 'GPS';
    this.watchId = null;
    this.heartbeatMs = heartbeatMs;
    this.maxRepeatAgeMs = maxRepeatAgeMs;
    this.last = null;      // { fix, receivedAt }
    this.timer = null;
  }

  start(onFix, onError) {
    if (!('geolocation' in navigator)) { onError?.(new Error('Geolocation not supported')); return; }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, t: pos.timestamp };
        this.last = { fix, receivedAt: Date.now() };
        onFix(fix);
      },
      (err) => onError?.(err),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    this.timer = setInterval(() => {
      if (!this.last) return;
      const age = Date.now() - this.last.receivedAt;
      if (age >= this.heartbeatMs && age <= this.maxRepeatAgeMs) onFix({ ...this.last.fix, t: Date.now(), repeated: true });
    }, this.heartbeatMs);
  }

  stop() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    clearInterval(this.timer);
    this.watchId = null; this.timer = null; this.last = null;
  }
}
