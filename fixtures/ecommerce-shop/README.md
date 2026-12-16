# MiniShop — demo ecommerce backend

MiniShop is a teaching ecommerce service: users browse products, place orders, pay, reserve inventory, and ship.

## Domains

- **Users** — registration and roles (`customer`, `admin`)
- **Catalog** — products and pricing
- **Orders** — order lifecycle `pending → paid → shipped → completed | cancelled`
- **Payments** — capture payment within 15 minutes or auto-cancel order
- **Inventory** — stock reservation on order create, deduction on payment success
- **Shipping** — fulfillment after payment

## Payment decision

See `docs/adr/001-payment-timeout.md` for the 15-minute payment window.