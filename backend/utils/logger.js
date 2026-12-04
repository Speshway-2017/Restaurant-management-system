const pino = require('pino');

const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: {
    paths: [
      'password',
      'token',
      'refreshToken',
      'accessToken',
      'authorization',
      'cookie',
      'otp',
      'sessionToken',
      'totpSecret',
      'totpCode',
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-session-token"]',
      'req.body.password',
      'req.body.token',
      'req.body.refreshToken',
      'req.body.otp',
      'req.body.card'
    ],
    censor: '[REDACTED]'
  }
});

module.exports = logger;
