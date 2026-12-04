import { describe, it, expect, beforeAll } from 'vitest';
import { loadGlobalModule } from './loadGlobalModule.js';

let ES;

beforeAll(() => {
  ES = loadGlobalModule('EmergentSim.js', 'EmergentSim');
});

/** Total length of a closed tour over `towns` following index order `route`. */
function tourLength(towns, route) {
  let len = 0;
  const n = route.length;
  for (let i = 0; i < n; i++) {
    len += ES.d2d(towns[route[i]], towns[route[(i + 1) % n]]);
  }
  return len;
}

/** Assert `route` is a permutation of [0, n). */
function expectValidPermutation(route, n) {
  expect(route).toHaveLength(n);
  const seen = new Set(route);
  expect(seen.size).toBe(n);
  for (let i = 0; i < n; i++) {
    expect(seen.has(i)).toBe(true);
  }
}

/** Build a random-ish but deterministic-per-seed set of points. */
function makeTowns(n, seed) {
  return ES.mkTowns(n, 1000, 700, seed);
}

describe('EmergentSim TSP algorithms', () => {
  it('exposes the pure TSP functions', () => {
    expect(typeof ES.nn).toBe('function');
    expect(typeof ES.twoOpt).toBe('function');
    expect(typeof ES.mkTowns).toBe('function');
    expect(typeof ES.d2d).toBe('function');
  });

  it('nn() returns a valid permutation of all city indices', () => {
    for (const n of [5, 12, 20, 50]) {
      const towns = makeTowns(n, 1234 + n);
      const route = ES.nn(towns);
      expectValidPermutation(route, n);
      expect(route[0]).toBe(0); // nn starts from city 0
    }
  });

  it('twoOpt() never increases tour length', () => {
    // Many seeds → strong evidence the invariant holds, not just one lucky layout.
    for (let seed = 1; seed <= 40; seed++) {
      const n = 8 + (seed % 18); // sizes 8..25
      const towns = makeTowns(n, seed * 7919);
      const route = ES.nn(towns);
      const before = tourLength(towns, route);

      ES.twoOpt(towns, route); // mutates route in place

      const after = tourLength(towns, route);
      expect(after).toBeLessThanOrEqual(before + 1e-6);
    }
  });

  it('twoOpt() keeps the route a valid permutation', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const n = 10 + (seed % 15);
      const towns = makeTowns(n, seed * 104729);
      const route = ES.nn(towns);
      ES.twoOpt(towns, route);
      expectValidPermutation(route, n);
    }
  });

  it('twoOpt() can improve a deliberately tangled tour', () => {
    // Points on a circle: the optimal tour is the circular order. Start from a
    // shuffled order and confirm 2-opt strictly shortens it.
    const n = 16;
    const towns = [];
    for (let i = 0; i < n; i++) {
      towns.push({ x: 500 + 300 * Math.cos((i / n) * 2 * Math.PI), y: 350 + 300 * Math.sin((i / n) * 2 * Math.PI) });
    }
    // A tangled identity-with-swaps order.
    const route = [0, 8, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
    const before = tourLength(towns, route);
    ES.twoOpt(towns, route);
    const after = tourLength(towns, route);

    expect(after).toBeLessThan(before);
    expectValidPermutation(route, n);
  });
});
