const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { publicWriteLimiter } = require('../middleware/rateLimiters');
const { validate, objectIdParam } = require('../middleware/validate');
const {
  submitFeedback,
  getFeedbackList,
  getPublicFeedback,
  toggleLandingDisplay,
  deleteFeedback
} = require('../controllers/feedbackController');

const submitFeedbackSchema = z.object({
  customerName: z.string().trim().min(1).max(120).optional(),
  guestName: z.string().trim().min(1).max(120).optional(),
  rating: z.coerce.number().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
  message: z.string().trim().max(1000).optional(),
  tableNo: z.string().trim().max(32).optional(),
  orderId: z.string().trim().max(64).optional()
}).strict();

router.post('/', publicWriteLimiter, validate({ body: submitFeedbackSchema }), submitFeedback);
router.get('/public', getPublicFeedback);
router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), getFeedbackList);
router.patch('/:id/toggle-landing', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam }), toggleLandingDisplay);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), validate({ params: objectIdParam }), deleteFeedback);

module.exports = router;
