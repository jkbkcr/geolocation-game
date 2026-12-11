import { initialState, reduce } from '../core/state.js';

export class LocalTransport {
  constructor(game, { storage = globalThis.localStorage, key = `geogame:${game.id}`, now = () => Date.now() } = {}) {
    this.game = game;
    this.storage = storage;
    this.key = key;
    this.now = now;
    this.listeners = new Set();
    this.state = this.load() ?? initialState(game);
    this.saveTimer = null;
  }

  load() {
    try {
      const raw = this.storage?.getItem(this.key);
      const s = raw && JSON.parse(raw);
      return s && s.gameId === this.game.id ? s : null;
    } catch { return null; }
  }

  save(immediate) {
    const write = () => { try { this.storage?.setItem(this.key, JSON.stringify(this.state)); } catch {} };
    clearTimeout(this.saveTimer);
    // Position updates are frequent: batch them. Investigations save at once.
    if (immediate) write(); else this.saveTimer = setTimeout(write, 3000);
  }

  sendAction(action) {
    const next = reduce(this.state, { ...action, t: action.t ?? this.now() }, this.game);
    if (next === this.state) return;
    this.state = next;
    this.save(action.type !== 'position');
    for (const l of this.listeners) l(this.state);
  }

  onState(listener) {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  getState() { return this.state; }
  flush() { this.save(true); }
}
