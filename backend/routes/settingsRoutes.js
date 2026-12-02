const express = require('express');
const { z } = require('zod');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/authMiddleware');
const { publicReadLimiter } = require('../middleware/rateLimiters');
const { validate } = require('../middleware/validate');
const { getSettings, updateSettings } = require('../controllers/settingsController');

const updateSettingsSchema = z.object({
  restaurantName: z.string().trim().max(120).optional(),
  brandName: z.string().trim().max(120).optional(),
  name: z.string().trim().max(120).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  logo: z.string().trim().max(500).optional(),
  brandLogo: z.string().trim().max(500).optional(),
  branchName: z.string().trim().max(120).optional(),
  tagline: z.string().trim().max(200).optional(),
  email: z.string().trim().max(150).optional(),
  contactEmail: z.string().trim().max(150).optional(),
  phone: z.string().trim().max(40).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  weekdayHours: z.string().trim().max(80).optional(),
  weekendHours: z.string().trim().max(80).optional(),
  restaurantStatus: z.enum(['open', 'closed', 'force_open']).optional(),
  closedMessage: z.string().trim().max(300).optional(),
  qrOrderingEnabled: z.boolean().optional(),
  gstRate: z.string().trim().max(20).optional(),
  defaultGstRate: z.string().trim().max(80).optional(),
  invoiceFootnote: z.string().trim().max(300).optional(),
  upiId: z.string().trim().max(120).optional(),
  paymentQr: z.string().trim().max(500).optional(),
  upiQr: z.string().trim().max(500).optional(),
  announcementEnabled: z.boolean().optional(),
  announcementBadge: z.string().trim().max(80).optional(),
  announcementMessage: z.string().trim().max(300).optional(),
  gallery: z.array(z.any()).optional(),
  blogs: z.array(z.any()).optional()
}).strict();

router.get('/', publicReadLimiter, getSettings);
router.put('/', protect, adminOnly, validate({ body: updateSettingsSchema }), updateSettings);
router.patch('/', protect, adminOnly, validate({ body: updateSettingsSchema }), updateSettings);

module.exports = router;
