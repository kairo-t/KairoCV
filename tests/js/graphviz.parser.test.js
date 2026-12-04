import { describe, it, expect, beforeAll } from 'vitest';
import { loadGlobalModule } from './loadGlobalModule.js';

let GraphViz;

beforeAll(() => {
  GraphViz = loadGlobalModule('GraphViz.js', 'GraphViz');
});

/** Compile `src` and evaluate it at the given variable bindings. */
function evalExpr(src, vars = {}) {
  const { ast, err } = GraphViz.compile(src);
  expect(err, `compile error for "${src}": ${err}`).toBeNull();
  expect(ast).not.toBeNull();
  return GraphViz.evalSafe(ast, vars);
}

describe('GraphViz expression parser', () => {
  it('exposes the pure parser functions', () => {
    expect(typeof GraphViz.compile).toBe('function');
    expect(typeof GraphViz.evalSafe).toBe('function');
  });

  it('evaluates sin(x)', () => {
    expect(evalExpr('sin(x)', { x: 0 })).toBeCloseTo(0, 12);
    expect(evalExpr('sin(x)', { x: Math.PI / 2 })).toBeCloseTo(1, 12);
  });

  it('evaluates cos(x)', () => {
    expect(evalExpr('cos(x)', { x: 0 })).toBeCloseTo(1, 12);
    expect(evalExpr('cos(x)', { x: Math.PI })).toBeCloseTo(-1, 12);
  });

  it('evaluates x^2 (exponentiation)', () => {
    expect(evalExpr('x^2', { x: 3 })).toBeCloseTo(9, 12);
    expect(evalExpr('x^2', { x: -4 })).toBeCloseTo(16, 12);
  });

  it('evaluates 1/x', () => {
    expect(evalExpr('1/x', { x: 4 })).toBeCloseTo(0.25, 12);
    expect(evalExpr('1/x', { x: -2 })).toBeCloseTo(-0.5, 12);
  });

  it('respects operator precedence in 2+3*4', () => {
    expect(evalExpr('2+3*4')).toBe(14);
  });

  it('evaluates abs(-5)', () => {
    expect(evalExpr('abs(-5)')).toBe(5);
  });

  it('evaluates nested / unary expressions', () => {
    expect(evalExpr('-(2+3)')).toBe(-5);
    expect(evalExpr('sqrt(16)')).toBeCloseTo(4, 12);
    expect(evalExpr('2*(3+4)')).toBe(14);
  });

  it('treats ^ as right-associative', () => {
    // 2^3^2 = 2^(3^2) = 2^9 = 512, not (2^3)^2 = 64.
    expect(evalExpr('2^3^2')).toBe(512);
  });

  it('resolves built-in constants', () => {
    expect(evalExpr('pi')).toBeCloseTo(Math.PI, 12);
    expect(evalExpr('e')).toBeCloseTo(Math.E, 12);
    expect(evalExpr('tau')).toBeCloseTo(2 * Math.PI, 12);
  });

  it('evaluates two-argument functions', () => {
    expect(evalExpr('max(2,7)')).toBe(7);
    expect(evalExpr('min(2,7)')).toBe(2);
    expect(evalExpr('pow(2,10)')).toBe(1024);
  });

  it('returns NaN for division by zero (via evalSafe)', () => {
    expect(evalExpr('1/0')).toBeNaN();
  });

  it('returns NaN for unknown variables (via evalSafe)', () => {
    const { ast } = GraphViz.compile('y');
    expect(GraphViz.evalSafe(ast, { x: 1 })).toBeNaN();
  });

  it('reports a compile error for malformed input', () => {
    const { ast, err } = GraphViz.compile('2 +* 3');
    expect(ast).toBeNull();
    expect(err).toBeTruthy();
  });

  it('binds unary minus looser than ^ (-x^2 is a downward parabola)', () => {
    expect(evalExpr('-x^2', { x: 2 })).toBe(-4);
    expect(evalExpr('-x^2', { x: -2 })).toBe(-4);
    expect(evalExpr('-2^2')).toBe(-4);
  });

  it('still squares the negation when parenthesised', () => {
    expect(evalExpr('(-x)^2', { x: 2 })).toBe(4);
  });

  it('supports negative exponents (2^-3)', () => {
    expect(evalExpr('2^-3')).toBeCloseTo(0.125, 12);
    expect(evalExpr('2^-3^2', {})).toBeCloseTo(Math.pow(2, -9), 12);
  });

  it('keeps unary minus in products and sums correct', () => {
    expect(evalExpr('-x*3', { x: 2 })).toBe(-6);
    expect(evalExpr('5+-x^2', { x: 3 })).toBe(-4);
  });

  it('rejects numbers with multiple decimal points (1.2.3)', () => {
    const { ast, err } = GraphViz.compile('1.2.3');
    expect(ast).toBeNull();
    expect(err).toBeTruthy();
  });
});
