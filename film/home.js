// The night behind the home page, on the film's hillside. Its clock is the scroll bar:
//   0 to 1  the sun goes down and the lights come on
//   1 to 2  down the valley to the one lit window, where the film begins
//   2 to 3  back on the ridge, and morning
import { mix, smooth, soft, lin, keys } from './ease.js';
import { flight, HOME } from './cut.js';

const H = 3.55;
const EL = keys([0, 0.05], [0.25, -0.02, lin], [1, -0.27, lin], [2, -0.27], [2.2, -0.2, lin], [3, 0.06, lin]);
export const SHOTS = [
  { key: 'valley', from: 0, to: 1e9, bands: 12, shade: 0.45, vignette: 0.25, shadow: (T) => 0.9 * (1 - smooth(-0.07, -0.17, EL(T))),
    valley: (T, tall) => {
      const el = EL(T), night = smooth(-0.02, -0.2, el);
      return { el, az: T < 1.5 ? H + 0.30 : H - 0.28, stars: smooth(-0.06, -0.2, el), time: 3, machine: 0,
        // the others go dark one by one on the way down, until only hers is left
        lit: T <= 2 ? smooth(0.15, 0.95, T) * (1 - smooth(1.3, 1.85, T)) : 1 - smooth(2.45, 2.95, T), home: [...HOME, night, 1],
        ...flight(T <= 2 ? soft(1, 2, T) : 0, tall) };
    },
    sat: (T) => mix(1.05, 0.72, smooth(0, -0.2, EL(T))), contrast: (T) => mix(1.25, 1.06, smooth(0, -0.2, EL(T))),
    tint: (T) => { const n = smooth(0, -0.2, EL(T)); return [mix(1.14, 1, n), mix(0.95, 1, n), mix(0.96, 1, n)]; },
    gain: (T) => mix(1.35, 0.95, smooth(0.02, -0.2, EL(T))) },
];
