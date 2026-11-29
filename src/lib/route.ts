/** Small routing helpers for the delivery route (no external services). */
export interface Stop { id: string; latitude: number; longitude: number }

/** Great-circle distance in km. */
export function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Visit order: always go to the nearest stop not visited yet, starting from `start` (or the first stop). */
export function nearestNeighbourRoute<T extends Stop>(stops: T[], start?: { latitude: number; longitude: number } | null): T[] {
  const left = [...stops];
  const out: T[] = [];
  let here = start ?? left[0];
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (distanceKm(here, left[i]) < distanceKm(here, left[best])) best = i;
    here = left[best];
    out.push(left.splice(best, 1)[0]);
  }
  return out;
}

export function routeDistanceKm(stops: Stop[], start?: { latitude: number; longitude: number } | null) {
  let total = 0;
  let here = start ?? stops[0];
  for (const s of stops) { if (here) total += distanceKm(here, s); here = s; }
  return Math.round(total * 10) / 10;
}

/**
 * Google Maps navigation links (one per leg of up to 10 stops: Maps allows 9 waypoints + destination).
 * Without an origin, Maps starts from the phone's current location.
 */
export function googleMapsRouteUrls(stops: Stop[], perLeg = 10): string[] {
  const urls: string[] = [];
  const pt = (s: Stop) => `${s.latitude.toFixed(6)},${s.longitude.toFixed(6)}`;
  for (let i = 0; i < stops.length; i += perLeg) {
    const leg = stops.slice(i, i + perLeg);
    const q = new URLSearchParams({ api: "1", travelmode: "driving", destination: pt(leg[leg.length - 1]) });
    if (i > 0) q.set("origin", pt(stops[i - 1]));
    if (leg.length > 1) q.set("waypoints", leg.slice(0, -1).map(pt).join("|"));
    urls.push(`https://www.google.com/maps/dir/?${q.toString()}`);
  }
  return urls;
}
