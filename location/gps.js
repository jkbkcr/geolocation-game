// Real GPS via the browser Geolocation API.
export class GeolocationProvider {
  constructor() { this.name = 'GPS'; this.watchId = null; }

  start(onFix, onError) {
    if (!('geolocation' in navigator)) { onError?.(new Error('Geolocation not supported')); return; }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => onFix({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        t: pos.timestamp,
      }),
      (err) => onError?.(err),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }

  stop() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  }
}
