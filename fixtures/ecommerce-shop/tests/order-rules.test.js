import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, PAYMENT_TIMEOUT_MS } from '../src/order/order-state.ts';

test('order may move from pending to paid', () => {
  assert.equal(canTransition('pending', 'paid'), true);
});

test('payment timeout is 15 minutes', () => {
  assert.equal(PAYMENT_TIMEOUT_MS, 900_000);
});