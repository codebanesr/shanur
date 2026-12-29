// The cut. One story: a lit window, the person awake behind it, and a voice on a telephone.
//
//   from, to   seconds on the film's clock (shots overlap while one gives way to the next)
//   x          seconds this shot takes to arrive; 0 is a hard cut
//   t          the study's own clock, as a function of film time
//   cam        where the camera looks (x, y in picture heights from the middle), z zoom, r roll
//   blur       lens out of focus, as a fraction of the picture's height
//   light: 1   the study as plain form: how the machine keeps it
import { mix, smooth, soft, lin, easeIn, easeOut, zoom, keys, clamp } from './ease.js';
import { TOTAL, HER_VOICE, ITS_VOICE, SWEEP } from '../src/captions.js';
export { TOTAL };

const H = 3.55;                              // the way the valley faces
export const HOME = [-3.855, 6.592];         // where the window is, in km (film/probe.mjs finds places like it)
const HOME_Y = 0.087, GROUND = -0.06;        // its height, and the ground's height under the camera
const EYE = [-3, 0.0, 4];                    // where the camera stands at rest

// ---- the valley's camera: from the ridge down to the window, 0 to 1
export function flight(k, tall) {
  const dx = HOME[0] - EYE[0], dz = HOME[1] - EYE[2], far = Math.hypot(dx, dz);
  const d = k * (far - 0.30);                // stops 300 m short of the window
  const lift = mix(0.9, 0.31, smooth(0, 1, k));
  let toHome = Math.atan2(dx, -dz); if (toHome < 0) toHome += Math.PI * 2;
  const look = smooth(0, 0.8, k);
  return {
    cam: [(dx / far) * d, lift, (dz / far) * d],
    heading: mix(H, toHome, look),
    pitch: mix(tall ? -0.13 : -0.1, (HOME_Y - GROUND - lift) / (far - d), look),
  };
}
const valley = (T, tall, k, more) => ({ el: -0.3, az: H - 0.55, stars: 1, time: T, lit: 0, home: [...HOME, 1, 1], ...flight(k, tall), ...more });

const FLAME = [0.237, 0.105];                // where the flame sits in the candle picture
const candleCam = (z, tall, k = 1) => ({ x: mix(FLAME[0], tall ? 0.16 : 0.03, k), y: mix(FLAME[1], tall ? -0.12 : -0.035, k), z });

export const SHOTS = [
  // ---- I. one light
  { key: 'valley', from: 0, to: 10.6, bands: 12, shade: 0.3, vignette: 0.5,
    valley: (T, tall) => valley(T, tall, soft(1.5, 11.6, T), { lit: 0 }),
    gain: (T) => 0.78 * smooth(0, 2.4, T), blur: (T) => 0.02 * easeIn(9.2, 10.6, T), sat: 0.62, contrast: 1.12 },
  { key: 'candle', from: 9.4, to: 19.4, x: 1.2, t: (T) => 0.2 + (T - 9.4) * 0.42, open: () => 0.55, set: { uFlame: 1, uMoth: 0 },
    cam: (T, tall) => { const near = lin(9.4, 13.4, T) ** 0.55, back = easeIn(16.8, 19.4, T), z = zoom(zoom(0.085, 1.02, near), 0.085, back) * (1 + 0.06 * lin(12, 19, T)); return candleCam(z, tall, smooth(0.35, 1.0, z)); },
    blur: (T) => 0.010 * (1 - smooth(9.4, 11.4, T)) + 0.010 * smooth(17.8, 19.2, T) },
  { key: 'valley', from: 18.4, to: 26.0, x: 1.0, bands: 12, shade: 0.35, vignette: 0.4,
    valley: (T, tall) => valley(T, tall, 1 - smooth(18.2, 24.8, T), { lit: smooth(19.6, 24.4, T) }),
    gain: 0.8, blur: (T) => 0.015 * (1 - easeOut(18.4, 19.8, T)) + 0.045 * easeIn(24.6, 26.0, T), sat: 0.66, contrast: 1.08 },
  { key: 'web', from: 25.0, to: 31.0, x: 1.0, t: (T) => (T < 30.5 ? mix(0.2, 1.84, smooth(25, 30.7, T)) : 1.84 + (T - 30.5) * 0.62),
    cam: (T, tall) => ({ x: tall ? 0.05 : 0.02, y: 0.02 - 0.10 * easeIn(30.2, 31, T), z: zoom(1.0, 1.22, smooth(25, 31, T)) }),
    blur: (T) => 0.045 * (1 - easeOut(25, 27.0, T)), shade: 0.6 },
  // ---- II. what we did about it
  { key: 'hand', from: 31.0, to: 36.75, t: (T) => 0.66 + (T - 31) * 0.085, sat: 0.12, tint: [1.45, 0.72, 0.36],
    cam: (T, tall) => ({ x: tall ? 0.0 : 0.02, y: tall ? 0.02 : -0.05, z: 1.0 + 0.09 * Math.exp(-(T - 31) * 7) + 0.012 * (T - 31), r: 0 }),
    gain: (T) => 0.62 + 0.5 * Math.exp(-(T - 31) * 2.6), shade: 0.75 },
  { key: 'foot', from: 36.75, to: 42.2, bands: 24, t: () => 0.6, light: 2, sat: 0, tint: [0.96, 0.98, 1.04], contrast: 1.35,
    cam: (T, tall) => { const z = 0.80 + 0.015 * (T - 36.75); return { x: 0, y: -0.06 + (1.15 * soft(39.9, 42.2, T)) / z, z }; },
    gain: (T) => 0.42 + 0.25 * Math.exp(-(T - 36.75) * 3), shade: 0.75 },
  { key: 'earth', from: 39.9, to: 47.3, bands: 8, t: (T) => 1.02 + (T - 40) * 0.012, seam: (T) => 1.06 - 1.15 * soft(39.9, 42.2, T),
    cam: (T, tall) => ({ x: tall ? -0.16 : -0.04, y: 0.12 * (1 - soft(39.9, 42.6, T)) - (tall ? 0.02 : 0.05), z: zoom(0.96, 1.06, lin(40, 47, T)) }),
    gain: (T) => 1.25 * (1 - smooth(45.2, 47.2, T)), shade: 0.2, fade: 0 },
  { key: 'trace', from: 46.2, to: 53.8, x: 1.1, t: (T) => (T - HER_VOICE) / SWEEP, set: { uWarm: 1, uGhost: 0 },
    cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.05, z: zoom(tall ? 0.86 : 1.1, tall ? 0.92 : 1.2, lin(46, 54, T)) }), gain: (T) => 1 - smooth(52.7, 53.5, T), shade: 0.35 },
  { key: 'bowl', from: 53.0, to: 58.1, x: 1.1, bands: 40, t: () => 1.2, open: (T) => 0.8 * (1 - soft(53.6, 56.2, T)),
    cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.07, z: zoom(tall ? 0.70 : 0.93, tall ? 0.74 : 0.98, lin(52.8, 58, T)) }), shade: 0.55, gain: 1.15 },
  // ---- III. the thing that learned
  { key: 'wafer', from: 57.1, to: 61.9, x: 1.0, t: (T) => 0.1 + (T - 57.1) * 0.34, sat: 0.82,
    cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.07, z: zoom(tall ? 0.67 : 0.90, tall ? 0.72 : 0.99, lin(57.1, 61.9, T)) }), shade: 0.6 },
  // a book in the sun, and then the same book as the machine keeps it
  { key: 'page', from: 61.9, to: 65.7, t: (T) => 0.15 + (T - 61.9) * 0.36, cold: (T) => smooth(63.6, 65.3, T),
    cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.06, z: (tall ? 0.72 : 1.0) * (1 + 0.02 * (T - 61.9)) }), shade: 0.6 },
  { key: 'hand', from: 65.7, to: 66.65, t: (T) => 0.7 + (T - 65.7) * 0.06, light: 1, cold: 1, cam: (T, tall) => ({ x: 0.02, y: tall ? 0.02 : -0.05, z: 1.02 + 0.05 * (T - 65.7) }), gain: 0.8, shade: 0.8 },
  { key: 'candle', from: 66.65, to: 67.6, t: (T) => 1.2 + (T - 66.65) * 0.42, light: 1, cold: 1, open: () => 0.55, set: { uFlame: 1, uMoth: 0 }, cam: (T, tall) => candleCam(1.06 + 0.05 * (T - 66.65), tall), gain: 1.5, shade: 0.6 },
  { key: 'bowl', from: 67.6, to: 68.55, bands: 40, t: () => 1.2, light: 1, cold: 1, cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.07, z: (tall ? 0.72 : 0.96) + 0.05 * (T - 67.6) }), gain: 0.6, shade: 0.7 },
  { key: 'web', from: 68.55, to: 69.55, t: (T) => 0.6 + (T - 68.55) * 0.3, light: 1, cold: 1, cam: (T) => ({ x: 0.02, y: 0.02, z: 1.1 + 0.05 * (T - 68.55) }), gain: 0.9, shade: 0.7 },
  { key: 'trace', from: 69.55, to: 77.0, t: (T) => (T - ITS_VOICE) / SWEEP, set: { uWarm: 0, uGhost: (T) => 0.9 * smooth(69.6, 70.6, T) * (1 - smooth(75.2, 76.4, T)) }, tint: [0.92, 1, 1.08],
    cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.05, z: zoom(tall ? 0.86 : 1.1, tall ? 0.96 : 1.3, lin(69.5, 77, T)) }), shade: 0.35 },
  { key: 'valley', from: 76.0, to: 89.2, x: 1.0, bands: 12, shade: 0.35, vignette: 0.45,
    valley: (T, tall) => valley(T, tall, 0.86 * soft(80.0, 89.2, T), { lit: 1 - smooth(81.4, 87.6, T), scan: keys([76, 0.2], [80.4, 38, lin])(T), machine: 1,
      home: [...HOME, 1, 1 - smooth(85.8, 87.0, T)], stars: 1 - 0.8 * smooth(82, 88, T) }),
    gain: (T) => 0.85 * (1 - 0.75 * smooth(87.2, 89.0, T)) },
  { key: 'hole', from: 87.9, to: 92.9, x: 0.8, bands: 8, t: (T) => 12 + (T - 88),
    cam: (T) => ({ x: 0, y: 0, z: Math.exp(keys([87.9, Math.log(0.02), lin], [89.6, Math.log(0.62), easeOut], [92.8, Math.log(7), easeIn])(T)) }), gain: (T) => 1 - easeIn(91.6, 92.7, T), shade: 0, vignette: 0.2 },
  // ---- IV. after
  { key: 'cushion', from: 97.6, to: 106.2, x: 1.8, t: (T) => mix(0.36, 2.3, lin(98.2, 106, T)), sat: 0.14, tint: [0.88, 0.97, 1.12],
    cam: (T, tall) => ({ x: 0, y: tall ? 0 : -0.045, z: zoom(tall ? 0.72 : 0.96, tall ? 0.68 : 0.9, lin(97.6, 106.2, T)) }), gain: 0.42, shade: 0.6 },
  { key: 'carpet', from: 105.2, to: 112.6, x: 1.0, aspect: 51 / 47, t: (T) => mix(0.72, 2.75, lin(105.2, 112.4, T)), sat: 0.45, tint: [0.88, 0.95, 1.1],
    cam: (T, tall) => ({ x: 0.0, y: 0.0, z: (tall ? 0.98 : 1.32) * (1 + 0.012 * (T - 105)), r: 0 }), gain: 0.62, shade: 0.7 },
  { key: 'candle', from: 111.6, to: 118.35, x: 1.0, t: (T) => 0.2 + (T - 111.6) * 0.1, set: { uFlame: 0, uMoth: 0 },
    cam: (T, tall) => candleCam(1.05, tall), gain: (T) => 1.7 * (1 - smooth(117.2, 118.3, T)), sat: 0.5, tint: [0.92, 0.98, 1.1], shade: 0.3 },
  // ---- V. not yet
  { key: 'candle', from: 118.9, to: 123.97, t: (T) => 0.35 + (T - 118.9) * 0.42, open: () => 0.55,
    set: { uFlame: (T) => smooth(118.92, 119.5, T) * (1 - 0.22 * Math.exp(-(((T - 119.75) / 0.12) ** 2))), uMoth: 0 },
    cam: (T, tall) => candleCam(zoom(tall ? 1.5 : 1.9, 9.0, easeIn(119.2, 123.97, T)), tall, 0),
    blur: (T) => 0.10 * easeIn(122.2, 123.97, T), gain: (T) => 1 + 1.6 * easeIn(122.6, 123.97, T), shade: 0.1, vignette: 0.1 },
  { key: 'valley', from: 123.97, to: 1e9, bands: 12, shade: 0.4, vignette: 0.25, shadow: (T) => 0.8 * (1 - smooth(144, 152, T)),
    valley: (T, tall) => {
      const night = smooth(141, 155, T);
      return valley(T, tall, 0, { el: mix(mix(0.045, 0.115, lin(124, 141, T)), -0.27, night), az: mix(H - 0.10, H + 0.12, lin(124, 141, T)) + 0.4 * night, lit: 1, stars: night, home: [...HOME, 1, 1] });
    },
    sat: (T) => mix(1.08, 0.72, smooth(143, 152, T)), contrast: (T) => mix(1.3, 1.08, smooth(143, 152, T)), tint: (T) => keys([124, [1.17, 0.96, 0.90]], [143, [1.14, 0.96, 0.94]], [152, [1, 1, 1]])(T),
    gain: (T) => mix(1.55, 0.85, smooth(143, 152, T)) + 1.5 * Math.exp(-(T - 123.97) * 2.6) - 0.5 * smooth(134.6, 136.2, T) * (1 - smooth(144, 147, T)), blur: (T) => 0.035 * (1 - easeOut(123.97, 125.2, T)) },
];
export { clamp };
