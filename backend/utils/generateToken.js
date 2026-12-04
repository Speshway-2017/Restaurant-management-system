const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../config/env');

const generateToken = (id, role, tokenVersion = 0) => {
  return jwt.sign(
    { id, role, tokenVersion },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '15m' }
  );
};

const generateRefreshToken = () => crypto.randomBytes(48).toString('hex');

const hashRefreshToken = (token) =>
  crypto.createHash('sha256').update(String(token || '')).digest('hex');

module.exports = generateToken;
module.exports.generateToken = generateToken;
module.exports.generateRefreshToken = generateRefreshToken;
module.exports.hashRefreshToken = hashRefreshToken;
