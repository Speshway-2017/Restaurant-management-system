const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { validate, objectIdParam } = require('../middleware/validate');
const { getStaff, createStaff, updateStaff, deleteStaff, checkPhoneExists } = require('../controllers/staffController');

const staffCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200).optional(),
  role: z.enum(['Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist']),
  phone: z.string().trim().max(32).optional(),
  branch: z.string().trim().max(120).optional(),
  empId: z.string().trim().max(40).optional(),
  status: z.enum(['Active', 'Blocked', 'Suspended', 'On Leave']).optional(),
  scheduledShift: z.string().trim().max(80).optional(),
  shift: z.string().trim().max(80).optional(),
  checkInTime: z.string().trim().max(40).optional(),
  checkOutTime: z.string().trim().max(40).optional(),
  department: z.string().trim().max(120).optional(),
  avatarUrl: z.string().trim().max(500).optional(),
  documentUrl: z.string().trim().max(500).optional()
}).strict();

const checkPhoneQuery = z.object({
  phone: z.string().trim().min(1).max(32),
  excludeId: z.string().trim().max(64).optional()
}).strict();

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager'));

router.get('/check-phone', validate({ query: checkPhoneQuery }), checkPhoneExists);
router.get('/', getStaff);
router.post('/', validate({ body: staffCreateSchema }), createStaff);
router.put('/:id', validate({ params: objectIdParam, body: staffCreateSchema.partial() }), updateStaff);
router.delete('/:id', validate({ params: objectIdParam }), deleteStaff);

module.exports = router;
