const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const { publicReadLimiter } = require('../middleware/rateLimiters');
const { validate, objectIdParam } = require('../middleware/validate');
const { getMenuItems, createMenuItem, updateMenuItem, deleteMenuItem } = require('../controllers/menuController');

const menuBodySchema = z.object({
  name: z.string().trim().min(1).max(150),
  category: z.string().trim().min(1).max(80),
  price: z.coerce.number().min(0).max(100000),
  isVeg: z.boolean().optional(),
  spiceLevel: z.string().trim().max(40).optional(),
  spiceLevels: z.array(z.object({ name: z.string().trim().max(40), priceAdjustment: z.coerce.number().min(0).max(5000).optional() }).strict()).optional(),
  customizations: z.array(z.object({ name: z.string().trim().max(60), price: z.coerce.number().min(0).max(5000).optional() }).strict()).optional(),
  prepTime: z.string().trim().max(40).optional(),
  desc: z.string().trim().max(500).optional(),
  img: z.string().trim().max(500).optional(),
  isBestseller: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  bookmarked: z.boolean().optional()
}).strict();

const emptyQuery = z.object({}).strict();

router.get('/', publicReadLimiter, validate({ query: emptyQuery }), getMenuItems);
router.post('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ body: menuBodySchema }), createMenuItem);
router.put('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam, body: menuBodySchema.partial() }), updateMenuItem);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam }), deleteMenuItem);

module.exports = router;
