const express = require('express');
const router = express.Router();
const { protect, adminOnly, requireRole } = require('../middleware/authMiddleware');
const paymentController = require('../controllers/paymentController');

router.use(protect);

// Payments Summary & Refunds (Admin & Manager)
router.get('/summary', requireRole('Admin', 'Manager', 'Resto Manager'), paymentController.getSummary);
router.patch('/refunds/:id', requireRole('Admin', 'Manager', 'Resto Manager'), paymentController.updateRefundStatus);

// Payment Gateway Configurations & Keys (Admin only)
router.get('/gateways', adminOnly, paymentController.getGatewayConfigs);
router.put('/gateways/:gatewayId', adminOnly, paymentController.updateGatewayConfig);
router.post('/gateways/:gatewayId/test', adminOnly, paymentController.testGatewayConnection);

module.exports = router;
