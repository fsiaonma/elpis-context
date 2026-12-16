import { PAYMENT_TIMEOUT_MS } from '../order/order-state.js';

export interface PaymentRequest {
  orderId: string;
  amountCents: number;
  createdAt: number;
}

/** Simulated payment gateway — rejects late payments. */
export function assertPaymentNotExpired(request: PaymentRequest, now: number): void {
  if (now - request.createdAt > PAYMENT_TIMEOUT_MS) {
    throw new Error('PAYMENT_TIMEOUT');
  }
}