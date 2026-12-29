// Small timing helpers. Everything in the film is a pure function of its clock.
export const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
export const soft = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
export const lin = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
export const easeIn = (a, b, x) => lin(a, b, x) ** 2.4;
export const easeOut = (a, b, x) => 1 - (1 - lin(a, b, x)) ** 2.4;
// zoom in log space, so a push reads as one steady move
export const zoom = (a, b, k) => a * (b / a) ** k;
// keyframes: [time, value] pairs (a value may be an array), eased between
export const keys = (...pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t < pts[i][0]) {
      const [t0, a] = pts[i - 1], [t1, b, ease = smooth] = pts[i];
      const k = ease(t0, t1, t);
      return Array.isArray(a) ? a.map((v, j) => mix(v, b[j], k)) : mix(a, b, k);
    }
  }
  return pts[pts.length - 1][1];
};
