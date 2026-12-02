const crypto = require('crypto');

const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

const generateSessionToken = () => crypto.randomBytes(32).toString('hex');

const hashSessionToken = (token) =>
  crypto.createHash('sha256').update(String(token || '')).digest('hex');

const getSessionExpiryDate = () => new Date(Date.now() + SESSION_TTL_MS);

module.exports = {
  SESSION_TTL_MS,
  generateSessionToken,
  hashSessionToken,
  getSessionExpiryDate
};
