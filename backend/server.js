const { validateEnv } = require('./config/env');
const connectDB = require('./config/db');
const app = require('./app');

// Load and strictly validate environment configuration before starting
validateEnv();

// Connect to Database
connectDB();

const http = require('http');
const { initSocket } = require('./socket');
const { initAutoCheckoutJob } = require('./services/autoCheckoutService');
const orderService = require('./services/orderService');

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

// Initialize Midnight IST Attendance Auto Checkout Job
initAutoCheckoutJob();

// Schedule unpaid order expiration check every 5 minutes (instance 0 in PM2 cluster)
const instanceId = process.env.NODE_APP_INSTANCE;
if (!instanceId || instanceId === '0') {
  setInterval(() => {
    orderService.expireUnpaidOrders().catch((err) => {
      console.warn('Unpaid order expiry job warning:', err.message);
    });
  }, 5 * 60 * 1000).unref();
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Backend running with Socket.io on port ${PORT}`);
});

// Handle Unhandled Promise Rejections
process.on('unhandledRejection', (err) => {
  console.error(`Unhandled Rejection Error: ${err.message}`);
  server.close(() => process.exit(1));
});
