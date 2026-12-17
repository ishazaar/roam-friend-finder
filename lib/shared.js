export const distance = (a, b) => {
  if (!a || !b) return null;
  const rad = Math.PI / 180,
    h =
      Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) *
        Math.cos(b.lat * rad) *
        Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
};
export function activity(kmh, steps = false) {
  if (kmh == null) return "Unknown";
  return kmh < 1.2
    ? "Stationary"
    : kmh < 7
      ? "Walking"
      : kmh < (steps ? 18 : 12)
        ? "Running"
        : kmh < 28
          ? "Cycling"
          : "In a vehicle";
}
export function smooth(p, old, steps = false) {
  let v = p.speed,
    d = distance(p, old),
    dt = old ? (p.t - old.t) / 1000 : 0;
  if (old && dt > 0 && dt < 100) {
    const noise = Math.max(3, Math.min(55, (p.acc + old.acc) * 0.35));
    if (p.acc > 3 * old.acc && d < p.acc && dt < 25) return old;
    if (v == null && dt >= 2) v = d < noise ? 0 : (3.6 * d) / dt;
    if (d < noise && (v == null || v < 1.2) && p.acc >= 0.7 * old.acc) {
      p.lat = old.lat;
      p.lon = old.lon;
      p.acc = Math.max(p.acc, old.acc);
    } else if (d < 2 * noise && v != null && v < 7 && p.acc >= old.acc) {
      p.lat = 0.25 * old.lat + 0.75 * p.lat;
      p.lon = 0.25 * old.lon + 0.75 * p.lon;
    }
    if (v != null && old.speed != null && v > 1 && dt < 10)
      v = v * 0.75 + old.speed * 0.25;
  }
  if (v != null && (v > 600 || v < 0)) v = null;
  p.speed = v == null ? null : Math.round(v * 10) / 10;
  p.activity = activity(p.speed, steps);
  return p;
}
export const active = (p, t) =>
  !!p?.fix && t < (p.until || Infinity) && t - p.fix.t < 90000;
export const formatDistance = (d) =>
  d == null
    ? "—"
    : d < 1000
      ? Math.round(d) + " m"
      : (d / 1000).toFixed(d < 10000 ? 1 : 0) + " km";
export const age = (t, now) => {
  let n = Math.floor((now - t) / 1000);
  return n < 10
    ? "Just now"
    : n < 60
      ? n + "s ago"
      : n < 3600
        ? Math.floor(n / 60) + "m ago"
        : n < 86400
          ? Math.floor(n / 3600) + "h ago"
          : Math.floor(n / 86400) + "d ago";
};
