/**
 * HTTP routes (documentation only for static analysis):
 * POST /api/users/register
 * POST /api/orders
 * POST /api/orders/:id/pay
 * POST /api/shipments
 */
export const ROUTES = {
  registerUser: '/api/users/register',
  createOrder: '/api/orders',
  payOrder: '/api/orders/:id/pay',
  createShipment: '/api/shipments',
};