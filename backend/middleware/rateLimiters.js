const rateLimit = require('express-rate-limit');

const isTestEnv = () => process.env.NODE_ENV === 'test';

const createLimiter = ({ windowMs, max, keyGenerator, message }) =>
  rateLimit({
    windowMs,
    max: isTestEnv() ? max : max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    message: { success: false, message: message || 'Too many requests, please try again later.' }
  });

// Coupon validation: rate-limited per IP and per user/phone
const couponValidateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: (req) => {
    const userPart = req.user?._id?.toString() || req.body?.phone || req.ip;
    return `${req.ip}:${String(userPart)}`;
  },
  message: 'Too many coupon validation attempts. Please wait before trying again.'
});

// Public booking / feedback / order creation rate limit
const publicWriteLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => {
    const phone = req.body?.phone ? String(req.body.phone).trim() : '';
    return phone ? `${req.ip}:${phone}` : req.ip;
  },
  message: 'Too many submissions. Please try again later.'
});

// Public read endpoints (menu, settings)
const publicReadLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Too many requests. Please slow down.'
});

module.exports = {
  couponValidateLimiter,
  publicWriteLimiter,
  publicReadLimiter
};
