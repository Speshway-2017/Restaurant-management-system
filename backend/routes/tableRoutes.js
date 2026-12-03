const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, optionalAuth, requireRole } = require('../middleware/authMiddleware');
const { validate, objectIdParam } = require('../middleware/validate');
const { getTables, createTable, updateTableStatus, updateTableByNumber, deleteTable, generateTableQr, generateQrImage, assignWaiter, verifyTableQr } = require('../controllers/tableController');

const createTableSchema = z.object({
  number: z.string().trim().min(1).max(32).optional(),
  name: z.string().trim().min(1).max(32).optional(),
  section: z.string().trim().max(64).optional(),
  zone: z.string().trim().max(64).optional(),
  seats: z.coerce.number().int().min(1).max(50).optional(),
  cap: z.coerce.number().int().min(1).max(50).optional(),
  status: z.enum(['Available', 'Occupied', 'Reserved', 'Billing', 'Cleaning']).optional()
}).strict();

const updateTableSchema = z.object({
  status: z.enum(['Available', 'Occupied', 'Reserved', 'Billing', 'Cleaning']).optional(),
  seats: z.coerce.number().int().min(1).max(50).optional(),
  section: z.string().trim().max(64).optional(),
  currentOrder: z.string().trim().max(64).optional(),
  customQrUrl: z.string().trim().max(500).optional()
}).strict();

const generateQrSchema = z.object({
  tableNum: z.string().trim().min(1).max(32).optional(),
  targetUrl: z.string().trim().max(500).optional()
}).strict();

const assignWaiterSchema = z.object({
  waiterId: z.string().trim().max(64).optional(),
  waiterName: z.string().trim().max(120).optional()
}).strict();

router.use(optionalAuth);

router.get('/', getTables);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ body: createTableSchema }), createTable);
router.post('/generate-qr', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ body: generateQrSchema }), generateTableQr);
router.get('/qr-image', generateQrImage);
router.get('/verify-qr', verifyTableQr);
router.get('/qr/:tableNum', protect, requireRole('Admin', 'Manager', 'Resto Manager'), generateTableQr);
router.patch('/assign-waiter/:tableNum', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist', 'Waiter'), validate({ body: assignWaiterSchema }), assignWaiter);
router.put('/number/:tableNum', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist', 'Waiter'), validate({ body: updateTableSchema }), updateTableByNumber);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist', 'Waiter'), validate({ params: objectIdParam, body: updateTableSchema }), updateTableStatus);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam }), deleteTable);

module.exports = router;
