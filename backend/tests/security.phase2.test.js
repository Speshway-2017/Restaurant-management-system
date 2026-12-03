const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { authenticator } = require('otplib');

process.env.JWT_SECRET = 'a'.repeat(64);
process.env.NODE_ENV = 'test';

const app = require('../app');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const Settings = require('../models/Settings');
const MenuItem = require('../models/MenuItem');
const generateToken = require('../utils/generateToken');
const { encryptSecret } = require('../utils/totp');

let mongoServer;
let adminSecret;

const PUBLIC_ALLOWLIST = new Set([
  'GET /',
  'GET /api/health',
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
  'GET /api/menu',
  'POST /api/orders',
  'POST /api/orders/call-waiter',
  'POST /api/orders/:id/create-payment-order',
  'POST /api/orders/:id/verify-payment',
  'GET /api/tables',
  'GET /api/tables/qr-image',
  'GET /api/tables/verify-qr',
  'POST /api/reservations',
  'POST /api/coupons/validate',
  'GET /api/settings',
  'GET /api/restaurant/settings',
  'POST /api/feedback',
  'GET /api/feedback/public',
  'POST /api/webhooks/payment'
]);

const extractRoutes = (expressApp) => {
  const routes = [];
  const stack = expressApp._router?.stack || [];
  for (const layer of stack) {
    if (layer.route && layer.route.path) {
      const methods = Object.keys(layer.route.methods).filter(m => layer.route.methods[m]);
      for (const m of methods) {
        routes.push(`${m.toUpperCase()} ${layer.route.path}`);
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      const mountMatch = layer.regexp?.source
        ?.replace('^\\/', '/')
        ?.replace('\\/?(?=\\/|$)', '')
        ?.replace(/\\\//g, '/');
      const prefix = mountMatch && mountMatch.startsWith('/') ? mountMatch : '';
      for (const sub of layer.handle.stack) {
        if (sub.route && sub.route.path) {
          const subPath = sub.route.path === '/' ? '' : sub.route.path;
          const fullPath = `${prefix}${subPath}` || '/';
          const methods = Object.keys(sub.route.methods).filter(m => sub.route.methods[m]);
          for (const m of methods) {
            routes.push(`${m.toUpperCase()} ${fullPath}`);
          }
        }
      }
    }
  }
  return routes;
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  await mongoose.connect(process.env.MONGODB_URI);

  await Settings.create({ restaurantName: 'Flavora Phase 2' });

  adminSecret = authenticator.generateSecret();
  await User.create({
    name: 'Phase2 Admin',
    email: 'admin@phase2.local',
    password: 'StrongAdminPassword!123',
    role: 'Admin',
    empId: 'RMSAD-200',
    totpSecretEnc: encryptSecret(adminSecret),
    totpEnabled: true
  });

  await User.create({
    name: 'No2FA Manager',
    email: 'no2fa@phase2.local',
    password: 'StrongManagerPassword!123',
    role: 'Manager',
    empId: 'RMSM-201',
    totpEnabled: false
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 2 Security Foundation', () => {
  test('Security headers: helmet enabled, x-powered-by disabled, X-Request-Id present', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  test('Auto-route-inventory: every non-public route returns 401 without a token', async () => {
    const routes = extractRoutes(app);
    expect(routes.length).toBeGreaterThan(20);

    for (const entry of routes) {
      if (PUBLIC_ALLOWLIST.has(entry) || entry.includes('/socket.io')) continue;
      const [method, rawPath] = entry.split(' ');
      if (method === 'OPTIONS') continue;
      const testPath = rawPath.replace(/:[a-zA-Z0-9_]+/g, '507f1f77bcf86cd799439011');
      const res = await request(app)[method.toLowerCase()](testPath);
      expect(res.status).toBe(401);
    }
  });

  test('Admin and Manager login succeeds with password without requiring 2FA', async () => {
    const no2faRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'no2fa@phase2.local', password: 'StrongManagerPassword!123' });
    expect(no2faRes.status).toBe(200);

    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'StrongAdminPassword!123' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.headers['set-cookie']?.some(c => c.includes('flavora_refresh_token=') && c.includes('HttpOnly'))).toBe(true);
  });

  test('Refresh token rotation, reuse detection, and change-password revocation', async () => {
    const admin = await User.findOne({ email: 'admin@phase2.local' });
    const setupToken = generateToken(admin._id, admin.role, admin.tokenVersion);

    // Test refresh via login (wait/use fresh user or direct refresh token from User)
    const waiter = await User.create({
      name: 'Refresh Waiter',
      email: 'refreshwaiter@phase2.local',
      password: 'StrongWaiterPassword!123',
      role: 'Waiter',
      empId: 'RMSW-202'
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'refreshwaiter@phase2.local', password: 'StrongWaiterPassword!123' });
    expect(loginRes.status).toBe(200);

    const firstRefresh = loginRes.body.data.refreshToken;
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(refreshRes.status).toBe(200);
    const secondRefresh = refreshRes.body.data.refreshToken;
    const rotatedAccess = refreshRes.body.data.token;
    expect(secondRefresh).not.toBe(firstRefresh);

    // Reusing old refresh token fails with 401
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(reuseRes.status).toBe(401);

    // Change password revokes existing access & refresh tokens
    const cpRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${rotatedAccess}`)
      .send({ currentPassword: 'StrongWaiterPassword!123', newPassword: 'EvenStrongerPassword!456' });
    expect(cpRes.status).toBe(200);

    const revokedAccessRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${rotatedAccess}`);
    expect(revokedAccessRes.status).toBe(401);

    const revokedRefreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: secondRefresh });
    expect(revokedRefreshRes.status).toBe(401);
    expect(setupToken).toBeTruthy();
  });

  test('Upload rejects SVG/HTML disguised files and base64 JSON', async () => {
    const admin = await User.findOne({ email: 'admin@phase2.local' });
    const token = generateToken(admin._id, admin.role, admin.tokenVersion);

    const svgRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(svgRes.status).toBe(400);

    const jsonRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${token}`)
      .send({ file: 'data:image/png;base64,abc' });
    expect(jsonRes.status).toBe(400);
  });

  test('Receptionist cannot change menu prices (403) and AuditLog is append-only', async () => {
    const admin = await User.findOne({ email: 'admin@phase2.local' });
    const adminToken = generateToken(admin._id, admin.role, admin.tokenVersion);

    const recep = await User.create({
      name: 'Recep User',
      email: 'recep2@phase2.local',
      password: 'StrongRecepPassword!123',
      role: 'Receptionist',
      empId: 'RMSR-203'
    });
    const recepToken = generateToken(recep._id, recep.role, recep.tokenVersion);

    const dish = await MenuItem.create({ name: 'Protected Dish', category: 'Starters', price: 250 });

    const recepEdit = await request(app)
      .put(`/api/menu/${dish._id}`)
      .set('Authorization', `Bearer ${recepToken}`)
      .send({ price: 1 });
    expect(recepEdit.status).toBe(403);

    await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'AUDIT20', discount: 20 });

    await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ restaurantName: 'Flavora Audited' });

    const couponLog = await AuditLog.findOne({ action: 'COUPON_CREATED' });
    const settingsLog = await AuditLog.findOne({ action: 'SETTINGS_UPDATED' });
    expect(couponLog).toBeTruthy();
    expect(settingsLog).toBeTruthy();

    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/i);
    await expect(AuditLog.updateOne({ _id: couponLog._id }, { $set: { action: 'TAMPERED' } })).rejects.toThrow(/append-only/i);
  });

  test('Waiter account deletion requires reason and Admin approval before deleting User', async () => {
    const targetWaiter = await User.create({
      name: 'Delete Me Waiter',
      email: 'deleteme@phase2.local',
      password: 'StrongWaiterPassword!123',
      role: 'Waiter'
    });
    const wToken = generateToken(targetWaiter._id, targetWaiter.role, 0);

    const adminUser = await User.findOne({ email: 'admin@phase2.local' });
    const aToken = generateToken(adminUser._id, adminUser.role, adminUser.tokenVersion || 0);

    // Waiter submits deletion request with reason
    const reqRes = await request(app)
      .post('/api/account-deletion/request')
      .set('Authorization', `Bearer ${wToken}`)
      .send({ reason: 'Leaving the branch' });
    expect(reqRes.status).toBe(201);
    const reqId = reqRes.body.data._id;

    // Waiter cannot approve their own deletion (403)
    const selfApprove = await request(app)
      .patch(`/api/account-deletion/${reqId}/review`)
      .set('Authorization', `Bearer ${wToken}`)
      .send({ action: 'APPROVE' });
    expect(selfApprove.status).toBe(403);

    // User still exists before Admin approval
    expect(await User.findById(targetWaiter._id)).toBeTruthy();

    // Admin approves deletion -> User deleted from MongoDB
    const adminApprove = await request(app)
      .patch(`/api/account-deletion/${reqId}/review`)
      .set('Authorization', `Bearer ${aToken}`)
      .send({ action: 'APPROVE' });
    expect(adminApprove.status).toBe(200);
    expect(await User.findById(targetWaiter._id)).toBeNull();
  });

  test('Table QR verification rejects tampered table number (403) and accepts valid signed token (200)', async () => {
    const { signTableQrToken } = require('../controllers/tableController');
    const t1Token = signTableQrToken('T-01');

    const okRes = await request(app).get(`/api/tables/verify-qr?table=T-01&qrToken=${t1Token}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.valid).toBe(true);

    // Changing table number to T-02 while keeping T-01's token must be rejected
    const tamperedRes = await request(app).get(`/api/tables/verify-qr?table=T-02&qrToken=${t1Token}`);
    expect(tamperedRes.status).toBe(403);
    expect(tamperedRes.body.valid).toBe(false);
  });

  test('Waiter and Chef cannot go to Rest mode (check out) while an order is running', async () => {
    const Order = require('../models/Order');
    const waiter = await User.create({
      name: 'RestGuard Waiter',
      email: 'restguard_waiter@phase2.local',
      password: 'StrongPassword!123',
      role: 'Waiter',
      empId: 'RMSW-RG1'
    });
    const wToken = generateToken(waiter._id, waiter.role, waiter.tokenVersion);

    // Check IN first
    const inRes = await request(app)
      .post('/api/staff-attendance/in')
      .set('Authorization', `Bearer ${wToken}`);
    expect([200, 201]).toContain(inRes.status);

    // Create running order assigned to this waiter
    const ord = await Order.create({
      orderId: 'ORD-RG-1',
      table: 'T-05',
      total: 250,
      status: 'Preparing',
      waiterId: String(waiter._id)
    });

    // Check OUT must be blocked (400) while order is running
    const blockedOut = await request(app)
      .post('/api/staff-attendance/out')
      .set('Authorization', `Bearer ${wToken}`);
    expect(blockedOut.status).toBe(400);
    expect(blockedOut.body.message).toMatch(/currently running/i);

    // Complete the order -> Check OUT succeeds (200)
    ord.status = 'Completed';
    await ord.save();
    const okOut = await request(app)
      .post('/api/staff-attendance/out')
      .set('Authorization', `Bearer ${wToken}`);
    expect(okOut.status).toBe(200);
  });

  test('Full restaurant flow: QR -> Order -> Chef Ready -> Waiter -> Receptionist Payment -> Table Available -> Waiter Rest', async () => {
    const MenuItem = require('../models/MenuItem');
    const Table = require('../models/Table');
    const { signTableQrToken } = require('../controllers/tableController');

    await Table.create({ number: 'T-08', name: 'Table 8', section: 'Main Dining', seats: 4, status: 'Available' });
    const dish = await MenuItem.create({ name: 'Flow Biryani', price: 300, category: 'Main Course', isAvailable: true });

    const chef = await User.create({ name: 'Flow Chef', email: 'flow_chef@phase2.local', password: 'StrongPassword!123', role: 'Chef', empId: 'RMSC-FL1' });
    const waiter = await User.create({ name: 'Flow Waiter', email: 'flow_waiter@phase2.local', password: 'StrongPassword!123', role: 'Waiter', empId: 'RMSW-FL1' });
    const recep = await User.create({ name: 'Flow Recep', email: 'flow_recep@phase2.local', password: 'StrongPassword!123', role: 'Receptionist', empId: 'RMSR-FL1' });

    const cToken = generateToken(chef._id, chef.role, chef.tokenVersion);
    const wToken = generateToken(waiter._id, waiter.role, waiter.tokenVersion);
    const rToken = generateToken(recep._id, recep.role, recep.tokenVersion);

    // 1. QR verify
    const qrToken = signTableQrToken('T-08');
    const qrOk = await request(app).get(`/api/tables/verify-qr?table=T-08&qrToken=${qrToken}`);
    expect(qrOk.status).toBe(200);

    // 2. Customer places order
    const createRes = await request(app)
      .post('/api/orders')
      .send({
        table: 'T-08',
        customer: 'Flow Customer',
        items: [{ dishId: String(dish._id), name: 'Flow Biryani', quantity: 2, price: 300 }]
      });
    expect([200, 201]).toContain(createRes.status);
    const createdOrder = createRes.body.data || createRes.body.order || createRes.body;
    const ordId = createdOrder._id;

    // 3. Chef sees order and marks Ready
    const chefOrders = await request(app).get('/api/orders').set('Authorization', `Bearer ${cToken}`);
    expect(chefOrders.status).toBe(200);
    expect(chefOrders.body.data.some(o => String(o._id) === String(ordId))).toBe(true);

    const readyRes = await request(app)
      .patch(`/api/orders/${ordId}/chef-status`)
      .set('Authorization', `Bearer ${cToken}`)
      .send({ status: 'Ready' });
    expect(readyRes.status).toBe(200);

    // 4. Waiter checks in, sees order, and cannot go to Rest while order is active
    await request(app).post('/api/staff-attendance/in').set('Authorization', `Bearer ${wToken}`);
    const waiterOrders = await request(app).get('/api/orders').set('Authorization', `Bearer ${wToken}`);
    expect(waiterOrders.status).toBe(200);
    expect(waiterOrders.body.data.some(o => String(o._id) === String(ordId))).toBe(true);

    // Claim & serve order
    await request(app).patch(`/api/orders/${ordId}/waiter-accept`).set('Authorization', `Bearer ${wToken}`).send({});
    const restBlocked = await request(app).post('/api/staff-attendance/out').set('Authorization', `Bearer ${wToken}`);
    expect(restBlocked.status).toBe(400);

    // 5. Receptionist sees T-08 Occupied with activeOrder and confirms Cash payment
    const fpBefore = await request(app).get('/api/receptionist/floor-plan').set('Authorization', `Bearer ${rToken}`);
    expect(fpBefore.status).toBe(200);
    const t8Before = fpBefore.body.data.find(t => t.number === 'T-08');
    expect(t8Before.status).toBe('Occupied');
    expect(t8Before.activeOrder).toBeTruthy();

    const payRes = await request(app)
      .patch(`/api/orders/${ordId}/confirm-payment`)
      .set('Authorization', `Bearer ${rToken}`)
      .send({ paymentMethod: 'Cash' });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.status).toBe('Completed');
    expect(payRes.body.data.paymentStatus).toBe('Paid');

    // 6. Table T-08 is now Available across floor plan & Waiter can take Rest
    const fpAfter = await request(app).get('/api/receptionist/floor-plan').set('Authorization', `Bearer ${rToken}`);
    const t8After = fpAfter.body.data.find(t => t.number === 'T-08');
    expect(t8After.status).toBe('Available');

    const restOk = await request(app).post('/api/staff-attendance/out').set('Authorization', `Bearer ${wToken}`);
    expect(restOk.status).toBe(200);
  });
});
