/** Reserve stock when an order is created; deduct when payment succeeds. */
export class InventoryService {
  private stock = new Map<string, number>();
  private reserved = new Map<string, number>();

  constructor(seed: Record<string, number>) {
    for (const [sku, qty] of Object.entries(seed)) {
      this.stock.set(sku, qty);
    }
  }

  reserve(sku: string, qty: number): void {
    const available = (this.stock.get(sku) ?? 0) - (this.reserved.get(sku) ?? 0);
    if (qty > available) {
      throw new Error('INSUFFICIENT_STOCK');
    }
    this.reserved.set(sku, (this.reserved.get(sku) ?? 0) + qty);
  }

  deductOnPayment(sku: string, qty: number): void {
    this.reserve(sku, qty); // idempotent if already reserved
    this.stock.set(sku, (this.stock.get(sku) ?? 0) - qty);
    this.reserved.set(sku, (this.reserved.get(sku) ?? 0) - qty);
  }

  release(sku: string, qty: number): void {
    this.reserved.set(sku, Math.max(0, (this.reserved.get(sku) ?? 0) - qty));
  }
}