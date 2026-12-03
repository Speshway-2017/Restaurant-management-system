const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const hpp = require('hpp');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const pinoHttp = require('pino-http');
const path = require('path');
const logger = require('./utils/logger');
const errorHandler = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');

// Request ID + structured redacted logging
app.use((req, res, next) => {
  req.requestId = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});
app.use(pinoHttp({ logger, genReqId: (req) => req.requestId }));

// Trust reverse proxy (Nginx, Cloudflare, AWS ALB)
app.set('trust proxy', 1);

// Security Headers (Helmet + strict CSP)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'", 'https://api.cloudinary.com', 'https://restaurant.speshway.site']
    }
  }
}));

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  if (origin === 'https://restaurant.speshway.site' || origin.endsWith('.speshway.site')) return true;
  if (
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin)
  ) {
    return true;
  }
  return false;
};

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) return callback(null, origin || true);
    return callback(new Error('CORS not allowed'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Session-Token'],
  credentials: true
}));
app.options('*', cors());
app.use(cookieParser());
app.use(hpp());

// Global rate limit (high ceiling for multi-portal restaurant Wi-Fi / polling; skip localhost in dev)
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10000,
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
  }
}));

// Raw-body payment webhook MUST be mounted before express.json()
const { handlePaymentWebhook } = require('./controllers/paymentWebhookController');
app.post('/api/webhooks/payment', express.raw({ type: 'application/json', limit: '100kb' }), handlePaymentWebhook);

// All JSON routes strictly limited to 100kb (uploads use multipart/form-data via multer)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ limit: '100kb', extended: true }));

// Serve static uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Express Engine.IO Handler for /socket.io and /api/socket.io to prevent 404s under reverse proxies
app.all(['/socket.io*', '/api/socket.io*'], (req, res) => {
  const { getIO } = require('./socket');
  const io = getIO();
  if (io && io.engine) {
    io.engine.handleRequest(req, res);
  } else {
    res.status(503).json({ error: 'Socket.IO server initializing' });
  }
});

// Backend & Database availability check (used by mobile/web health probes)
app.get('/api/health', (req, res) => {
  const mongoose = require('mongoose');
  const dbConnected = mongoose.connection.readyState === 1;
  if (!dbConnected) {
    return res.status(503).json({
      success: false,
      status: 'degraded',
      database: 'disconnected',
      message: 'Database is unavailable'
    });
  }
  return res.json({
    success: true,
    status: 'ok',
    database: 'connected'
  });
});

// Health Check Endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Flavora Kitchen RestoOS REST API Server Running',
    version: '3.4'
  });
});

// Mount Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/menu', require('./routes/menuRoutes'));
app.use('/api/upload', require('./routes/uploadRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/tables', require('./routes/tableRoutes'));
app.use('/api/reservations', require('./routes/reservationRoutes'));
app.use('/api/staff', require('./routes/staffRoutes'));
app.use('/api/staff-attendance', require('./routes/staffAttendanceRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/coupons', require('./routes/couponRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/restaurant/settings', require('./routes/settingsRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/admin/payments', require('./routes/paymentRoutes'));
app.use('/api/receptionist', require('./routes/receptionistRoutes'));
app.use('/api/feedback', require('./routes/feedbackRoutes'));
app.use('/api/account-deletion', require('./routes/accountDeletionRoutes'));

// Global Error Handler
app.use(errorHandler);

module.exports = app;
