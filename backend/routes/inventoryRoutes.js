const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validate');
const { getInventory, updateInventory, decrementInventory } = require('../controllers/inventoryController');

const decrementSchema = z.object({
  quantity: z.coerce.number().positive().max(10000)
}).strict();

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'));

router.get('/', getInventory);
router.put('/:id', updateInventory);
router.post('/:id/decrement', validate({ body: decrementSchema }), decrementInventory);

module.exports = router;
