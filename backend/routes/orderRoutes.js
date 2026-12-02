const express = require('express');
const router = express.Router();
const { protect, optionalAuth, adminOnly, requireRole, requireWaiterRole } = require('../middleware/authMiddleware');
const { publicWriteLimiter } = require('../middleware/rateLimiters');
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

router.use(optionalAuth);

router.get('/', getOrders);
router.post('/', publicWriteLimiter, createOrder);
router.post('/call-waiter', publicWriteLimiter, callWaiter);
router.post('/:id/create-payment-order', createPaymentOrder);
router.post('/:id/verify-payment', verifyPayment);
router.get('/assistance', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), getAssistanceRequests);
router.patch('/assistance/:id/status', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), updateAssistanceStatus);
router.post('/:id/cancel-request', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Chef', 'Head Chef', 'Receptionist'), requestOrderCancellation);
router.patch('/:id/claim', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Chef', 'Head Chef'), claimOrder);
router.patch('/:id/chef-accept', protect, requireRole('Admin', 'Chef', 'Head Chef'), chefAcceptOrder);
router.patch('/:id/chef-status', protect, requireRole('Admin', 'Chef', 'Head Chef'), chefUpdateStatus);
router.patch('/:id/waiter-accept', protect, requireWaiterRole, waiterAcceptOrder);
router.patch('/:id/waiter-status', protect, requireWaiterRole, waiterUpdateStatus);
router.patch('/:id/confirm-payment', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), confirmWaiterPayment);
router.patch('/:id/complete', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Waiter', 'Receptionist'), confirmWaiterPayment);
router.patch('/:id/status', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter'), updateOrderStatus);
router.patch('/:id/items/status', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter'), updateOrderItemStatus);
router.delete('/all', protect, adminOnly, clearAllOrders);

module.exports = router;
