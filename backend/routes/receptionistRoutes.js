const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validate');
const {
  getReceptionistKPIs,
  getFloorPlan,
  getActiveTableSession,
  vacateTable,
  seatWalkIn,
  mergeTables,
  splitTables,
  transferTable,
  getWaitlist,
  createWaitlistToken,
  callWaitlistToken,
  seatWaitlistToken,
  updateWaitlistStatus,
  getReservations,
  createReservation,
  checkInReservation,
  updateReservationStatus,
  getGuests,
  updateGuestPreferences,
  sendNotification
} = require('../controllers/receptionistController');

const seatSchema = z.object({
  tableNum: z.string().trim().min(1).max(32),
  mergedTableNums: z.array(z.string().trim().max(32)).optional(),
  guestName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(32).optional(),
  partySize: z.coerce.number().int().min(1).max(30).optional(),
  specialOccasion: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional()
}).strict();

const mergeSplitSchema = z.object({
  primaryTable: z.string().trim().min(1).max(32).optional(),
  tableNum: z.string().trim().min(1).max(32).optional(),
  secondaryTables: z.array(z.string().trim().max(32)).optional(),
  mergedTableNums: z.array(z.string().trim().max(32)).optional()
}).strict();

const transferSchema = z.object({
  fromTable: z.string().trim().min(1).max(32),
  toTable: z.string().trim().min(1).max(32)
}).strict();

const vacateSchema = z.object({
  tableNum: z.string().trim().min(1).max(32)
}).strict();

const waitlistSchema = z.object({
  guestName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(32).optional(),
  partySize: z.coerce.number().int().min(1).max(30).optional(),
  notes: z.string().trim().max(300).optional()
}).strict();

const statusUpdateSchema = z.object({
  status: z.string().trim().min(1).max(40),
  tableNo: z.string().trim().max(32).optional()
}).strict();

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist'));

// KPI & Floor Plan
router.get('/kpis', getReceptionistKPIs);
router.get('/floor-plan', getFloorPlan);
router.get('/active-session/:tableNum', getActiveTableSession);

// Walk-in Seating & Table Operations
router.post('/walk-ins/seat', validate({ body: seatSchema }), seatWalkIn);
router.post('/tables/merge', validate({ body: mergeSplitSchema }), mergeTables);
router.post('/tables/split', validate({ body: mergeSplitSchema }), splitTables);
router.post('/tables/transfer', validate({ body: transferSchema }), transferTable);
router.post('/tables/vacate', validate({ body: vacateSchema }), vacateTable);

// Waitlist Queue
router.get('/waitlist', getWaitlist);
router.post('/waitlist', validate({ body: waitlistSchema }), createWaitlistToken);
router.post('/waitlist/:id/call', callWaitlistToken);
router.post('/waitlist/:id/seat', seatWaitlistToken);
router.patch('/waitlist/:id/status', validate({ body: statusUpdateSchema }), updateWaitlistStatus);

// Reservations
router.get('/reservations', getReservations);
router.post('/reservations', createReservation);
router.post('/reservations/:id/check-in', checkInReservation);
router.patch('/reservations/:id/status', validate({ body: statusUpdateSchema }), updateReservationStatus);

// Guests
router.get('/guests', getGuests);
router.patch('/guests/:id', updateGuestPreferences);

// Notifications
router.post('/notifications/send', sendNotification);

module.exports = router;
