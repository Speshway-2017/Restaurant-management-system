const express = require('express');
const cors = require('cors');
const path = require('path');
const errorHandler = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');

// Trust reverse proxy (Nginx, Cloudflare, AWS ALB)
app.set('trust proxy', 1);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  if (origin === 'https://restaurant.speshway.site' || origin.endsWith('.speshway.site')) return true;
  if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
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
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  credentials: true
}));
app.options('*', cors());

// Raw-body payment webhook MUST be mounted before express.json()
const { handlePaymentWebhook } = require('./controllers/paymentWebhookController');
app.post('/api/webhooks/payment', express.raw({ type: 'application/json', limit: '100kb' }), handlePaymentWebhook);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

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

// Global Error Handler
app.use(errorHandler);

module.exports = app;
