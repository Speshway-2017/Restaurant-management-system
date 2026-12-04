const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, optionalAuth, adminOnly, requireRole, requireWaiterRole } = require('../middleware/authMiddleware');
const { publicWriteLimiter } = require('../middleware/rateLimiters');
const { validate, objectIdParam } = require('../middleware/validate');
const { createPaymentOrder, verifyPayment } = require('../controllers/paymentWebhookController');
const {
  getOrders,
  createOrder,
  updateOrderStatus,
  claimOrder,
  chefAcceptOrder,
  chefUpdateStatus,
  waiterAcceptOrder,
  waiterUpdateStatus,
  confirmWaiterPayment,
  updateOrderItemStatus,
  clearAllOrders,
  callWaiter,
  getAssistanceRequests,
  updateAssistanceStatus,
  requestOrderCancellation
} = require('../controllers/orderController');

const orderItemSchema = z.object({
  id: z.string().max(100).optional(),
  _id: z.string().max(100).optional(),
  menuItemId: z.string().max(100).optional(),
  name: z.string().max(150).optional(),
  dishId: z.string().max(150).optional(),
  quantity: z.coerce.number().int().min(1).max(100).optional(),
  qty: z.coerce.number().int().min(1).max(100).optional(),
  spiceLevel: z.string().max(40).optional(),
  selectedSpiceLevel: z.string().max(40).optional(),
  addOns: z.array(z.union([z.string().max(80), z.object({ name: z.string().max(80), price: z.number().optional() }).strict()])).optional(),
  selectedAddOns: z.array(z.union([z.string().max(80), z.object({ name: z.string().max(80), price: z.number().optional() }).strict()])).optional(),
  customizations: z.array(z.union([z.string().max(80), z.object({ name: z.string().max(80), price: z.number().optional() }).strict()])).optional(),
  // Ignored by server pricing, accepted if sent by legacy clients
  price: z.number().optional(),
  basePrice: z.number().optional(),
  spiceLevelPrice: z.number().optional(),
  unitPrice: z.number().optional(),
  totalPrice: z.number().optional()
}).strict();

const createOrderSchema = z.object({
  orderId: z.string().max(64).optional(),
  table: z.string().max(32).optional(),
  tableNum: z.string().max(32).optional(),
  tableId: z.string().max(64).optional(),
  type: z.enum(['Dine-In', 'Takeaway', 'Delivery']).optional(),
  customer: z.string().max(120).optional(),
  phone: z.string().max(32).optional(),
  sessionId: z.string().max(64).optional(),
  items: z.array(orderItemSchema).min(1).max(100),
  couponCode: z.string().max(64).optional(),
  tip: z.coerce.number().min(0).max(50000).optional(),
  tipAmount: z.coerce.number().min(0).max(50000).optional(),
  notes: z.string().max(500).optional(),
  chefNotes: z.string().max(500).optional(),
  instructions: z.string().max(500).optional(),
  // Legacy client fields ignored by server pricing/status
  total: z.number().optional(),
  subtotal: z.number().optional(),
  grandTotal: z.number().optional(),
  paymentStatus: z.string().optional(),
  payment: z.string().optional()
}).strict();

const verifyPaymentSchema = z.object({
  gatewayOrderId: z.string().trim().min(1).max(120),
  gatewayPaymentId: z.string().trim().min(1).max(120),
  signature: z.string().trim().min(1).max(256),
  amount: z.coerce.number().int().positive().optional()
}).strict();

const callWaiterSchema = z.object({
  table: z.string().trim().min(1).max(32).optional(),
  tableNum: z.string().trim().min(1).max(32).optional(),
  reason: z.string().trim().max(200).optional(),
  message: z.string().trim().max(200).optional()
}).strict();

const statusSchema = z.object({
  status: z.string().trim().min(1).max(64),
  chefStatus: z.string().max(64).optional(),
  waiterStatus: z.string().max(64).optional(),
  notes: z.string().max(300).optional()
}).strict();

const deleteAllSchema = z.object({
  confirm: z.literal('DELETE_ALL_ORDERS')
}).strict();

router.use(optionalAuth);

router.get('/', getOrders);
router.post('/', publicWriteLimiter, validate({ body: createOrderSchema }), createOrder);
router.post('/call-waiter', publicWriteLimiter, validate({ body: callWaiterSchema }), callWaiter);
router.post('/:id/create-payment-order', createPaymentOrder);
router.post('/:id/verify-payment', validate({ body: verifyPaymentSchema }), verifyPayment);
router.get('/assistance', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), getAssistanceRequests);
router.patch('/assistance/:id/status', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), validate({ params: objectIdParam, body: statusSchema }), updateAssistanceStatus);
router.post('/:id/cancel-request', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Chef', 'Head Chef', 'Receptionist'), requestOrderCancellation);
router.patch('/:id/claim', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Chef', 'Head Chef'), claimOrder);
router.patch('/:id/chef-accept', protect, requireRole('Admin', 'Chef', 'Head Chef'), chefAcceptOrder);
router.patch('/:id/chef-status', protect, requireRole('Admin', 'Chef', 'Head Chef'), validate({ body: statusSchema }), chefUpdateStatus);
router.patch('/:id/waiter-accept', protect, requireWaiterRole, waiterAcceptOrder);
router.patch('/:id/waiter-status', protect, requireWaiterRole, validate({ body: statusSchema }), waiterUpdateStatus);
router.patch('/:id/confirm-payment', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), confirmWaiterPayment);
router.patch('/:id/complete', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), confirmWaiterPayment);
router.patch('/:id/status', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter'), validate({ body: statusSchema }), updateOrderStatus);
router.patch('/:id/items/status', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter'), updateOrderItemStatus);
router.delete('/all', protect, adminOnly, validate({ body: deleteAllSchema }), clearAllOrders);

module.exports = router;
