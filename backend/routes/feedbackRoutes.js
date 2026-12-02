const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const {
  submitFeedback,
  getFeedbackList,
  getPublicFeedback,
  toggleLandingDisplay,
  deleteFeedback
} = require('../controllers/feedbackController');

router.post('/', submitFeedback);
router.get('/public', getPublicFeedback);
router.get('/', protect, requireRole('Admin', 'Manager', 'Resto Manager'), getFeedbackList);
router.patch('/:id/toggle-landing', protect, requireRole('Admin', 'Manager', 'Resto Manager'), toggleLandingDisplay);
router.delete('/:id', protect, requireRole('Admin', 'Manager', 'Resto Manager'), deleteFeedback);

module.exports = router;
