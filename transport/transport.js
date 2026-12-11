// Transport interface between UI and game logic.
//
//   sendAction(action)   UI -> game. action: { type, ...payload }
//   onState(listener)    game -> UI. listener(state) on every change;
//                        returns an unsubscribe function.
//   getState()           latest state (or null before the first one)
//
// LocalTransport runs the reducer on the phone and stores state in
// localStorage. A future WebSocketTransport sends actions to the server,
// which runs the same core/ reducer and broadcasts state back.
export const TRANSPORT_METHODS = ['sendAction', 'onState', 'getState'];
