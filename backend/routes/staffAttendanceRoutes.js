const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validate');
const {
  checkIn,
  checkOut,
  getCurrentAvailability,
  getAttendanceHistory,
  getMyStatus,
  triggerAutoCheckout
} = require('../controllers/staffAttendanceController');

const attendanceBodySchema = z.preprocess(
  (val) => (val === undefined || val === null ? {} : val),
  z.object({
    notes: z.string().trim().max(300).optional(),
    branch: z.string().trim().max(120).optional()
  }).strict()
);

router.post('/in', protect, validate({ body: attendanceBodySchema }), checkIn);
router.post('/check-in', protect, validate({ body: attendanceBodySchema }), checkIn);
router.post('/out', protect, validate({ body: attendanceBodySchema }), checkOut);
router.post('/check-out', protect, validate({ body: attendanceBodySchema }), checkOut);
router.post('/trigger-auto-checkout', protect, requireRole('Admin', 'Manager', 'Resto Manager'), triggerAutoCheckout);
router.get('/current', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist'), getCurrentAvailability);
router.get('/history', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist'), getAttendanceHistory);
router.get('/my-status', protect, getMyStatus);

module.exports = router;
