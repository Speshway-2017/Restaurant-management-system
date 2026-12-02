const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../config/env');

const generateToken = (id, role, tokenVersion = 0) => {
  return jwt.sign(
    { id, role, tokenVersion },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '30d' }
  );
};

module.exports = generateToken;
