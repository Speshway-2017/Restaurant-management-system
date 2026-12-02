const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { uploadMedia } = require('../controllers/uploadController');

router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist'), uploadMedia);

module.exports = router;
