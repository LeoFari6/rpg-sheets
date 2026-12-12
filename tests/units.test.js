import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNum, convert } from '../js/units.js';

test('convertitore: numeri scritti a mano e conversioni', () => {
  assert.equal(parseNum('1,5'), 1.5);
  assert.equal(parseNum(' 30 '), 30);
  assert.equal(parseNum('abc'), null);
  assert.equal(parseNum(''), null);
  // come nei manuali: 5 piedi = 1,5 m = 1 casella
  assert.deepEqual(convert('dist', 'ft', 30), { ft: 30, m: 9, sq: 6 });
  assert.equal(convert('dist', 'm', 9).ft, 30);
  assert.equal(convert('dist', 'sq', 2).m, 3);
  assert.equal(convert('long', 'mi', 2).km, 3);
  assert.equal(convert('peso', 'kg', 5).lb, 10);
  // valori esatti
  assert.ok(Math.abs(convert('dist', 'ft', 30, 'esatto').m - 9.144) < 1e-9);
  assert.ok(Math.abs(convert('peso', 'lb', 1, 'esatto').kg - 0.45359237) < 1e-12);
});
