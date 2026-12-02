const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/authMiddleware');
const { publicReadLimiter } = require('../middleware/rateLimiters');
const { getSettings, updateSettings } = require('../controllers/settingsController');

router.get('/', publicReadLimiter, getSettings);
router.put('/', protect, adminOnly, updateSettings);
router.patch('/', protect, adminOnly, updateSettings);

module.exports = router;
