const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { getReservations, createReservation } = require('../controllers/reservationController');

router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Receptionist'), getReservations);
router.post('/', createReservation);

module.exports = router;
