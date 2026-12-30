import test from 'node:test';
import assert from 'node:assert/strict';
import { pointCost, pointsSpent, canRaise, assignStandard, STANDARD_ARRAY } from '../js/pointbuy.js';

test('point buy: costi e punti a disposizione', () => {
  assert.equal(pointCost(8), 0);
  assert.equal(pointCost(13), 5);
  assert.equal(pointCost(15), 9);
  assert.equal(pointCost(16), null);
  // 15, 15, 15, 8, 8, 8 = 27 punti: tutti spesi
  const s = { for: 15, des: 15, cos: 15, int: 8, sag: 8, car: 8 };
  assert.equal(pointsSpent(s), 27);
  assert.equal(canRaise(s, 'int'), false);
  assert.equal(canRaise(s, 'for'), false); // 15 è il massimo
  assert.equal(canRaise({ for: 8, des: 8, cos: 8, int: 8, sag: 8, car: 8 }, 'for'), true);
  assert.equal(canRaise(s, 'int', 28), true); // con più punti si può
});

test('serie standard: ogni valore una volta, con scambio', () => {
  let a = { for: null, des: null };
  a = assignStandard(a, 'for', 15);
  a = assignStandard(a, 'des', 14);
  assert.deepEqual(a, { for: 15, des: 14 });
  a = assignStandard(a, 'des', 15); // 15 era della Forza: si scambiano
  assert.deepEqual(a, { for: 14, des: 15 });
  a = assignStandard(a, 'for', null);
  assert.deepEqual(a, { for: null, des: 15 });
  assert.deepEqual(STANDARD_ARRAY, [15, 14, 13, 12, 10, 8]);
});
