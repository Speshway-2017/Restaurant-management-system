const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { couponValidateLimiter } = require('../middleware/rateLimiters');
const { validate, objectIdParam } = require('../middleware/validate');
const { getCoupons, createCoupon, updateCoupon, deleteCoupon, validateCoupon } = require('../controllers/couponController');

const validateCouponSchema = z.object({
  code: z.string().trim().min(1).max(64),
  subtotal: z.coerce.number().min(0).max(1000000),
  phone: z.string().trim().max(32).optional()
}).strict();

const couponBodySchema = z.object({
  code: z.string().trim().min(1).max(64),
  discount: z.coerce.number().min(0).max(100000),
  discountType: z.enum(['PERCENTAGE', 'PERCENT', 'FIXED']).optional(),
  minOrder: z.coerce.number().min(0).max(1000000).optional(),
  maxDiscount: z.coerce.number().min(0).max(1000000).optional(),
  validTill: z.string().trim().max(64).optional(),
  expiryDate: z.string().trim().max(64).optional(),
  totalUsageLimit: z.coerce.number().int().min(0).max(1000000).optional(),
  isActive: z.boolean().optional(),
  status: z.enum(['Active', 'Inactive']).optional()
}).strict();

router.post('/validate', couponValidateLimiter, validate({ body: validateCouponSchema }), validateCoupon);
router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), getCoupons);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ body: couponBodySchema }), createCoupon);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam, body: couponBodySchema.partial() }), updateCoupon);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam }), deleteCoupon);

module.exports = router;
