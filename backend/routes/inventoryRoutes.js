const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { getInventory, updateInventory, decrementInventory } = require('../controllers/inventoryController');

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'));

router.get('/', getInventory);
router.put('/:id', updateInventory);
router.post('/:id/decrement', decrementInventory);

module.exports = router;
