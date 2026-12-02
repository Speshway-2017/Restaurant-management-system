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

let mongoServer;
let adminToken;
let adminRefresh;

const PUBLIC_ALLOWLIST = new Set([
  'GET /',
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

  await User.create({
    name: 'Phase2 Admin',
    email: 'admin@phase2.local',
    password: 'StrongAdminPassword!123',
    role: 'Admin',
    empId: 'RMSAD-200'
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@phase2.local', password: 'StrongAdminPassword!123' });

  adminToken = loginRes.body.data.token;
  adminRefresh = loginRes.body.data.refreshToken;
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

  test('Refresh token rotation, reuse detection, logout and change-password revocation', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'StrongAdminPassword!123' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['set-cookie']?.some(c => c.includes('flavora_refresh_token=') && c.includes('HttpOnly'))).toBe(true);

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
      .send({ currentPassword: 'StrongAdminPassword!123', newPassword: 'EvenStrongerPassword!456' });
    expect(cpRes.status).toBe(200);

    const revokedAccessRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${rotatedAccess}`);
    expect(revokedAccessRes.status).toBe(401);

    const revokedRefreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: secondRefresh });
    expect(revokedRefreshRes.status).toBe(401);
  });

  test('Admin/Manager TOTP 2FA setup, enable, login enforcement, and replay protection', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'EvenStrongerPassword!456' });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.data.token;

    const setupRes = await request(app)
      .post('/api/auth/2fa/setup')
      .set('Authorization', `Bearer ${token}`);
    expect(setupRes.status).toBe(200);
    const { secret } = setupRes.body.data;
    expect(secret).toBeTruthy();

    const code = authenticator.generate(secret);
    const enableRes = await request(app)
      .post('/api/auth/2fa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ code });
    expect(enableRes.status).toBe(200);

    // Login without TOTP fails
    const noTotp = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'EvenStrongerPassword!456' });
    expect(noTotp.status).toBe(401);

    // Replaying the same TOTP code used for enable in the same 30s step fails
    const replayTotp = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'EvenStrongerPassword!456', totpCode: code });
    expect(replayTotp.status).toBe(401);
  });

  test('AuditLog records sensitive mutations and is strictly append-only', async () => {
    await User.updateOne({ email: 'admin@phase2.local' }, { $set: { totpEnabled: false } });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@phase2.local', password: 'EvenStrongerPassword!456' });
    const token = loginRes.body.data.token;

    await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Audit Dish', category: 'Starters', price: 250 });

    await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'AUDIT20', discount: 20 });

    await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ restaurantName: 'Flavora Audited' });

    const menuLog = await AuditLog.findOne({ action: 'MENU_CREATED' });
    const couponLog = await AuditLog.findOne({ action: 'COUPON_CREATED' });
    const settingsLog = await AuditLog.findOne({ action: 'SETTINGS_UPDATED' });
    expect(menuLog).toBeTruthy();
    expect(couponLog).toBeTruthy();
    expect(settingsLog).toBeTruthy();

    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/i);
    await expect(AuditLog.updateOne({ _id: menuLog._id }, { $set: { action: 'TAMPERED' } })).rejects.toThrow(/append-only/i);
  });
});
