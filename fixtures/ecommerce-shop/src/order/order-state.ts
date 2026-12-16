/** Order status transitions enforced by the domain. */
export const ORDER_STATES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'] as const;

export type OrderState = (typeof ORDER_STATES)[number];

const ALLOWED: Record<OrderState, OrderState[]> = {
  pending: ['paid', 'cancelled'],
  paid: ['shipped', 'cancelled'],
  shipped: ['completed'],
  completed: [],
  cancelled: [],
};

export function canTransition(from: OrderState, to: OrderState): boolean {
  return ALLOWED[from].includes(to);
}

/** Unpaid orders older than 15 minutes are cancelled (see ADR 001). */
export const PAYMENT_TIMEOUT_MS = 15 * 60 * 1000;