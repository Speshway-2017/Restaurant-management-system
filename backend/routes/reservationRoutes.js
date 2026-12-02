const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { publicWriteLimiter } = require('../middleware/rateLimiters');
const { validate } = require('../middleware/validate');
const { getReservations, createReservation } = require('../controllers/reservationController');

const createReservationSchema = z.object({
  bookingId: z.string().trim().max(64).optional(),
  guestName: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(6).max(32),
  guests: z.coerce.number().int().min(1).max(30).optional(),
  date: z.string().trim().min(4).max(32),
  timeSlot: z.string().trim().min(2).max(32),
  tableNo: z.string().trim().max(32).optional(),
  section: z.string().trim().max(64).optional(),
  specialOccasion: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional()
}).strict();

router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist'), getReservations);
router.post('/', publicWriteLimiter, validate({ body: createReservationSchema }), createReservation);

module.exports = router;
