const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { publicReadLimiter } = require('../middleware/rateLimiters');
const { getMenuItems, createMenuItem, updateMenuItem, deleteMenuItem } = require('../controllers/menuController');

router.get('/', publicReadLimiter, getMenuItems);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), createMenuItem);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), updateMenuItem);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), deleteMenuItem);

module.exports = router;
