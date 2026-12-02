const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const {
  checkIn,
  checkOut,
  getCurrentAvailability,
  getAttendanceHistory,
  getMyStatus,
  triggerAutoCheckout
} = require('../controllers/staffAttendanceController');

router.post('/in', protect, checkIn);
router.post('/check-in', protect, checkIn);
router.post('/out', protect, checkOut);
router.post('/check-out', protect, checkOut);
router.post('/trigger-auto-checkout', protect, requireRole('Admin', 'Manager', 'Resto Manager'), triggerAutoCheckout);
router.get('/current', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist'), getCurrentAvailability);
router.get('/history', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist'), getAttendanceHistory);
router.get('/my-status', protect, getMyStatus);

module.exports = router;
