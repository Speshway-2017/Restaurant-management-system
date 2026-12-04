const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, adminOnly, requireRole } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validate');
const paymentController = require('../controllers/paymentController');

const refundSchema = z.object({
  action: z.enum(['approve', 'reject', 'Approve', 'Reject', 'Approved', 'Rejected'])
}).strict();

const gatewaySchema = z.object({
  enabled: z.boolean().optional(),
  mode: z.enum(['test', 'live']).optional(),
  keyId: z.string().trim().max(200).optional(),
  displayName: z.string().trim().max(100).optional()
}).strict();

router.use(protect);

// Payments Summary & Refunds (Admin & Manager)
router.get('/summary', requireRole('Admin', 'Manager', 'Resto Manager'), paymentController.getSummary);
router.patch('/refunds/:id', requireRole('Admin', 'Manager', 'Resto Manager'), validate({ body: refundSchema }), paymentController.updateRefundStatus);

// Payment Gateway Configurations & Keys (Admin only)
router.get('/gateways', adminOnly, paymentController.getGatewayConfigs);
router.put('/gateways/:gatewayId', adminOnly, validate({ body: gatewaySchema }), paymentController.updateGatewayConfig);
router.post('/gateways/:gatewayId/test', adminOnly, paymentController.testGatewayConnection);

module.exports = router;
