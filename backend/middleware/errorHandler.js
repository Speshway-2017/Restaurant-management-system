const logger = require('../utils/logger');

const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || (res.statusCode === 200 ? 500 : res.statusCode);
  const requestId = req.requestId || '';

  logger.error({
    requestId,
    method: req.method,
    path: req.originalUrl,
    statusCode,
    err: err.message
  }, 'Unhandled request error');

  res.status(statusCode).json({
    success: false,
    message: process.env.NODE_ENV === 'production' && statusCode >= 500
      ? 'Internal Server Error'
      : (err.message || 'Internal Server Error'),
    requestId,
    ...(process.env.NODE_ENV === 'production' ? {} : { stack: err.stack })
  });
};

module.exports = errorHandler;
