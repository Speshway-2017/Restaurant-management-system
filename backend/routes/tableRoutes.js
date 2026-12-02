const express = require('express');
const router = express.Router();
const { protect, optionalAuth, requireRole } = require('../middleware/authMiddleware');
const { getTables, createTable, updateTableStatus, updateTableByNumber, deleteTable, generateTableQr, generateQrImage, assignWaiter } = require('../controllers/tableController');

router.use(optionalAuth);

router.get('/', getTables);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), createTable);
router.post('/generate-qr', protect, requireRole('Admin', 'Manager', 'Resto Manager'), generateTableQr);
router.get('/qr-image', generateQrImage);
router.get('/qr/:tableNum', protect, requireRole('Admin', 'Manager', 'Resto Manager'), generateTableQr);
router.patch('/assign-waiter/:tableNum', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist', 'Waiter'), assignWaiter);
router.put('/number/:tableNum', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist', 'Waiter'), updateTableByNumber);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist', 'Waiter'), updateTableStatus);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), deleteTable);

module.exports = router;
