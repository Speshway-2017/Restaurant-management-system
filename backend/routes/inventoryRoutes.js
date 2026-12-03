const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { validate, objectIdParam } = require('../middleware/validate');
const { getInventory, createInventory, updateInventory, deleteInventory, decrementInventory } = require('../controllers/inventoryController');

const createInventorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  stockQuantity: z.coerce.number().min(0).max(1000000),
  unit: z.string().trim().max(32).optional(),
  reorderLevel: z.coerce.number().min(0).max(100000).optional(),
  supplier: z.string().trim().max(120).optional(),
  status: z.enum(['In Stock', 'Low Stock', 'Out of Stock']).optional()
}).strict();

const updateInventorySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  stockQuantity: z.coerce.number().min(0).max(1000000).optional(),
  unit: z.string().trim().max(32).optional(),
  reorderLevel: z.coerce.number().min(0).max(100000).optional(),
  supplier: z.string().trim().max(120).optional(),
  status: z.enum(['In Stock', 'Low Stock', 'Out of Stock']).optional()
}).strict();

const decrementSchema = z.object({
  quantity: z.coerce.number().positive().max(10000)
}).strict();

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef'));

router.get('/', getInventory);
router.post('/', validate({ body: createInventorySchema }), createInventory);
router.put('/:id', validate({ params: objectIdParam, body: updateInventorySchema }), updateInventory);
router.delete('/:id', validate({ params: objectIdParam }), deleteInventory);
router.post('/:id/decrement', validate({ params: objectIdParam, body: decrementSchema }), decrementInventory);

module.exports = router;
