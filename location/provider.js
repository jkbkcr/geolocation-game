// Location provider interface (documentation + shared helpers).
//
// A provider is an object with:
//   start(onFix, onError)  begin delivering fixes
//   stop()                 stop delivering fixes
//   name                   short label shown in the UI
// A fix is: { lat, lon, accuracy (metres), t (ms epoch) }
//
// Implementations: GeolocationProvider (real GPS), SimulatedWalker (desk testing).
export const PROVIDER_EVENTS = ['fix', 'error'];
