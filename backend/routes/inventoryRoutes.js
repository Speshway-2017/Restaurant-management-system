const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { getInventory, updateInventory } = require('../controllers/inventoryController');

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'));

router.get('/', getInventory);
router.put('/:id', updateInventory);

module.exports = router;
