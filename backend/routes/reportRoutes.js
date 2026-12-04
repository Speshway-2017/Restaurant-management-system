const express = require('express');
const router = express.Router();
const { protect, requireRole } = require('../middleware/authMiddleware');
const reportController = require('../controllers/reportController');

router.use(protect, requireRole('Admin', 'Manager', 'Resto Manager'));

router.get('/analytics', reportController.getReportAnalytics);
router.get('/branches', reportController.getReportBranches);

module.exports = router;
