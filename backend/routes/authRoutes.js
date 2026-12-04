const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const router = express.Router();
const {
  loginUser,
  refreshToken,
  logoutUser,
  changePassword,
  setup2FA,
  enable2FA,
  getMe,
  updateMe,
  getManagerSettings,
  updateManagerSettings,
  getManagerNotifications,
  markNotificationsRead,
  getManagerActivities,
  addManagerActivity,
  getProfile,
  forgotPassword,
  resetPassword
} = require('../controllers/authController');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validate');

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    if (process.env.NODE_ENV !== 'production') {
      const ip = req.ip || req.connection?.remoteAddress || '';
      if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') {
        return true;
      }
    }
    return false;
  },
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' }
});

const loginSchema = z.object({
  email: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
  requiredRole: z.string().trim().max(50).optional(),
  client: z.string().trim().max(50).optional(),
  app: z.string().trim().max(50).optional(),
  totpCode: z.string().trim().max(10).optional()
}).strict();

const forgotSchema = z.object({
  email: z.string().trim().email().max(200)
}).strict();

const resetSchema = z.object({
  email: z.string().trim().email().max(200),
  otp: z.string().trim().min(4).max(10),
  newPassword: z.string().min(8).max(200)
}).strict();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200)
}).strict();

const enable2faSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Valid 6-digit TOTP code required')
}).strict();

router.post('/login', authRateLimiter, validate({ body: loginSchema }), loginUser);
router.post('/refresh', authRateLimiter, refreshToken);
router.post('/logout', protect, logoutUser);
router.post('/logout-all', protect, logoutUser);
router.post('/change-password', protect, validate({ body: changePasswordSchema }), changePassword);
router.post('/2fa/setup', protect, requireRole('Admin', 'Manager', 'Resto Manager'), authRateLimiter, setup2FA);
router.post('/2fa/enable', protect, requireRole('Admin', 'Manager', 'Resto Manager'), authRateLimiter, validate({ body: enable2faSchema }), enable2FA);
router.post('/forgot-password', authRateLimiter, validate({ body: forgotSchema }), forgotPassword);
router.post('/reset-password', authRateLimiter, validate({ body: resetSchema }), resetPassword);

// Exact authenticated user endpoints (Strictly derived from req.user._id)
router.get('/me', protect, getMe);
router.put('/me', protect, updateMe);
router.patch('/me', protect, updateMe);

// Manager-isolated settings & preferences
router.get('/me/settings', protect, getManagerSettings);
router.put('/me/settings', protect, updateManagerSettings);

// Manager-isolated notifications
router.get('/me/notifications', protect, getManagerNotifications);
router.patch('/me/notifications/read', protect, markNotificationsRead);

// Manager-isolated activities
router.get('/me/activities', protect, getManagerActivities);
router.post('/me/activities', protect, addManagerActivity);

router.get('/profile/:id', protect, getProfile);

module.exports = router;
