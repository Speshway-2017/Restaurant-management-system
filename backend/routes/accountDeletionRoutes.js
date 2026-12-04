const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/authMiddleware');
const { validate, objectIdParam } = require('../middleware/validate');
const {
  requestDeletion,
  getMyDeletionStatus,
  listDeletionRequests,
  reviewDeletionRequest
} = require('../controllers/accountDeletionController');

const requestSchema = z.object({
  reason: z.string().trim().min(5, 'Please provide a reason (at least 5 characters)').max(500)
}).strict();

const reviewSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  adminNote: z.string().trim().max(300).optional()
}).strict();

router.post('/request', protect, validate({ body: requestSchema }), requestDeletion);
router.get('/my-status', protect, getMyDeletionStatus);
router.get('/', protect, adminOnly, listDeletionRequests);
router.patch('/:id/review', protect, adminOnly, validate({ params: objectIdParam, body: reviewSchema }), reviewDeletionRequest);

module.exports = router;
