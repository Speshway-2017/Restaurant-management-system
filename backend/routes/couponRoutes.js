const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { couponValidateLimiter } = require('../middleware/rateLimiters');
const { validate } = require('../middleware/validate');
const { getCoupons, createCoupon, updateCoupon, deleteCoupon, validateCoupon } = require('../controllers/couponController');

const validateCouponSchema = z.object({
  code: z.string().trim().min(1).max(64),
  subtotal: z.coerce.number().min(0).max(1000000),
  phone: z.string().trim().max(32).optional()
}).strict();

router.post('/validate', couponValidateLimiter, validate({ body: validateCouponSchema }), validateCoupon);
router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), getCoupons);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), createCoupon);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), updateCoupon);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), deleteCoupon);

module.exports = router;
