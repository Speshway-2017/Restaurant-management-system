const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getJwtSecret } = require('../config/env');

const verifyAuthToken = async (token) => {
  const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
  const user = await User.findById(decoded.id).select('-password');
  if (!user) {
    throw new Error('User not found');
  }
  if (user.status === 'Blocked' || user.status === 'Suspended') {
    const err = new Error(`Account is ${user.status}`);
    err.statusCode = 403;
    throw err;
  }
  if (decoded.tokenVersion !== undefined && decoded.tokenVersion !== (user.tokenVersion || 0)) {
    throw new Error('Session revoked');
  }
  return user;
};

const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      req.user = await verifyAuthToken(token);
      return next();
    } catch (error) {
      const code = error.statusCode || 401;
      return res.status(code).json({ success: false, message: error.message || 'Not authorized, token failed' });
    }
  }

  return res.status(401).json({ success: false, message: 'Not authorized, no token provided' });
};

const adminOnly = (req, res, next) => {
  if (req.user && (req.user.role || '').trim().toLowerCase() === 'admin') {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied: Admin role required' });
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authorized' });
    }
    const userRole = (req.user.role || '').trim().toLowerCase();
    const isAllowed = allowedRoles.some(r => r.toLowerCase() === userRole) || userRole === 'admin';
    if (isAllowed) {
      return next();
    }
    return res.status(403).json({ success: false, message: `Access denied: Requires ${allowedRoles.join(' or ')} role` });
  };
};

const optionalAuth = async (req, res, next) => {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      req.user = await verifyAuthToken(token);
    } catch (error) {
      // Ignore token failure in optionalAuth to let public/customer requests continue
    }
  }
  return next();
};

const requireWaiterRole = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Not authorized' });
  }
  const userRole = (req.user.role || '').trim().toLowerCase();
  if (userRole === 'waiter' || userRole === 'admin') {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied: Waiter role required' });
};

module.exports = { protect, adminOnly, requireRole, requireWaiterRole, optionalAuth, verifyAuthToken };
