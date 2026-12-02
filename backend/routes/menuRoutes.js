const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { getMenuItems, createMenuItem, updateMenuItem, deleteMenuItem } = require('../controllers/menuController');

router.get('/', getMenuItems);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'), createMenuItem);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'), updateMenuItem);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'), deleteMenuItem);

module.exports = router;
