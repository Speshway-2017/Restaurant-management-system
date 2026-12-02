const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { getCoupons, createCoupon, updateCoupon, deleteCoupon, validateCoupon } = require('../controllers/couponController');

router.post('/validate', validateCoupon);
router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), getCoupons);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), createCoupon);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), updateCoupon);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), deleteCoupon);

module.exports = router;
