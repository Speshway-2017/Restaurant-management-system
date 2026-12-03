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

  test('Admin/Manager 2FA is enforced at login with replay protection', async () => {
    // Manager without 2FA enabled is rejected with 403
    const no2faRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'no2fa@phase2.local', password: 'StrongManagerPassword!123' });
    expect(no2faRes.status).toBe(403);

    // Admin without totpCode is rejected with 401
    const noCodeRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'StrongAdminPassword!123' });
    expect(noCodeRes.status).toBe(401);

    // Valid TOTP succeeds
    const code = authenticator.generate(adminSecret);
    const okRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'StrongAdminPassword!123', totpCode: code });
    expect(okRes.status).toBe(200);
    expect(okRes.headers['set-cookie']?.some(c => c.includes('flavora_refresh_token=') && c.includes('HttpOnly'))).toBe(true);

    // Replay of the exact same 30s TOTP code is rejected with 401
    const replayRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'StrongAdminPassword!123', totpCode: code });
    expect(replayRes.status).toBe(401);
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
});
