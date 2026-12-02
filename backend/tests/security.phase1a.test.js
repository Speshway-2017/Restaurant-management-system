const http = require('http');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io: ioClient } = require('socket.io-client');

// Set strong 64-byte test JWT secret before importing app/env modules
process.env.JWT_SECRET = 'a'.repeat(64);
process.env.NODE_ENV = 'test';

const app = require('../app');
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const { getJwtSecret } = require('../config/env');
const { initSocket } = require('../socket');

let mongoServer;
let httpServer;
let socketPort;

let adminUser;
let waiterUser;
let adminToken;
let waiterToken;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  await mongoose.connect(process.env.MONGODB_URI);

  adminUser = await User.create({
    name: 'Test Admin',
    email: 'admin@test.local',
    password: 'StrongAdminPassword!123',
    role: 'Admin',
    empId: 'RMSAD-99'
  });

  waiterUser = await User.create({
    name: 'Test Waiter',
    email: 'waiter@test.local',
    password: 'StrongWaiterPassword!123',
    role: 'Waiter',
    empId: 'RMSW-99'
  });

  adminToken = generateToken(adminUser._id, adminUser.role, adminUser.tokenVersion);
  waiterToken = generateToken(waiterUser._id, waiterUser.role, waiterUser.tokenVersion);

  httpServer = http.createServer(app);
  initSocket(httpServer);
  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      socketPort = httpServer.address().port;
      resolve();
    });
  });
});

afterAll(async () => {
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Phase 1A Security Hardening', () => {
  test('getJwtSecret rejects missing, placeholder, or < 64 byte secrets', () => {
    const orig = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'flavora_secret_key';
    expect(() => getJwtSecret()).toThrow();
    process.env.JWT_SECRET = 'short_secret';
    expect(() => getJwtSecret()).toThrow();
    process.env.JWT_SECRET = orig;
    expect(getJwtSecret()).toHaveLength(64);
  });

  test('Protected routes return 401 without Bearer token', async () => {
    const endpoints = [
      ['get', '/api/staff'],
      ['post', '/api/staff'],
      ['get', '/api/admin/payments/summary'],
      ['put', '/api/settings'],
      ['get', '/api/receptionist/kpis'],
      ['post', '/api/menu'],
      ['get', '/api/inventory'],
      ['post', '/api/coupons'],
      ['get', '/api/reports/analytics'],
      ['post', '/api/upload'],
      ['get', `/api/auth/profile/${adminUser._id}`],
      ['get', '/api/orders'],
      ['delete', '/api/orders/all'],
      ['get', '/api/reservations'],
      ['get', '/api/feedback']
    ];

    for (const [method, path] of endpoints) {
      const res = await request(app)[method](path);
      expect(res.status).toBe(401);
    }
  });

  test('Waiter role receives 403 on Admin/Manager routes', async () => {
    const forbiddenForWaiter = [
      ['get', '/api/staff'],
      ['get', '/api/admin/payments/summary'],
      ['put', '/api/settings'],
      ['get', '/api/reports/analytics'],
      ['delete', '/api/orders/all']
    ];

    for (const [method, path] of forbiddenForWaiter) {
      const res = await request(app)[method](path).set('Authorization', `Bearer ${waiterToken}`);
      expect(res.status).toBe(403);
    }
  });

  test('GET /api/auth/profile/:id enforces own-profile (404 on cross-user, 200 on self)', async () => {
    const crossRes = await request(app)
      .get(`/api/auth/profile/${adminUser._id}`)
      .set('Authorization', `Bearer ${waiterToken}`);
    expect(crossRes.status).toBe(404);

    const selfRes = await request(app)
      .get(`/api/auth/profile/${waiterUser._id}`)
      .set('Authorization', `Bearer ${waiterToken}`);
    expect(selfRes.status).toBe(200);
  });

  test('DELETE /api/orders/all requires Admin role AND explicit confirmation', async () => {
    const noConfirm = await request(app)
      .delete('/api/orders/all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(noConfirm.status).toBe(400);

    const withConfirm = await request(app)
      .delete('/api/orders/all')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ confirm: 'DELETE_ALL_ORDERS' });
    expect(withConfirm.status).toBe(200);
  });

  test('Demo password shortcuts and auto-seeding on login are disabled', async () => {
    const shortcutRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'admin' });
    expect(shortcutRes.status).toBe(401);

    const unseededRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@flavorakitchen.in', password: 'admin123password' });
    expect(unseededRes.status).toBe(401);
  });

  test('Forgot password returns generic message without OTP and locks after 5 failed attempts', async () => {
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'waiter@test.local' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.data?.otp).toBeUndefined();
    expect(forgotRes.body.otp).toBeUndefined();

    const unknownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nonexistent@test.local' });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.message).toBe(forgotRes.body.message);

    // 5 failed OTP attempts -> 6th returns 429
    for (let i = 0; i < 5; i++) {
      const failRes = await request(app)
        .post('/api/auth/reset-password')
        .send({ email: 'waiter@test.local', otp: '000000', newPassword: 'NewStrongPassword!1' });
      expect(failRes.status).toBe(400);
    }

    const lockedRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: 'waiter@test.local', otp: '000000', newPassword: 'NewStrongPassword!1' });
    expect(lockedRes.status).toBe(429);
  });

  test('Forgot password sends 6-digit OTP via nodemailer transport when SMTP is configured', async () => {
    const nodemailer = require('nodemailer');
    const sendMailMock = jest.fn().mockResolvedValue({ messageId: 'mock-msg-1' });
    const spy = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail: sendMailMock });

    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    process.env.SMTP_HOST = 'smtp.test.local';
    process.env.SMTP_USER = 'noreply@test.local';
    process.env.SMTP_PASS = 'test-smtp-pass';

    try {
      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'waiter@test.local' });

      expect(res.status).toBe(200);
      expect(res.body.otp).toBeUndefined();
      expect(spy).toHaveBeenCalledTimes(1);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      const mailArg = sendMailMock.mock.calls[0][0];
      expect(mailArg.to).toBe('waiter@test.local');
      expect(mailArg.text).toMatch(/\b\d{6}\b/);
    } finally {
      spy.mockRestore();
      process.env.SMTP_HOST = prevHost;
      process.env.SMTP_USER = prevUser;
      process.env.SMTP_PASS = prevPass;
    }
  });

  test('Socket.IO rejects unauthenticated connections and accepts valid JWT', async () => {
    await new Promise((resolve, reject) => {
      const badClient = ioClient(`http://127.0.0.1:${socketPort}`, {
        transports: ['websocket'],
        reconnection: false
      });
      badClient.on('connect', () => {
        badClient.close();
        reject(new Error('Unauthenticated socket should not connect'));
      });
      badClient.on('connect_error', (err) => {
        expect(err.message).toMatch(/Authentication/i);
        badClient.close();
        resolve();
      });
    });

    await new Promise((resolve, reject) => {
      const goodClient = ioClient(`http://127.0.0.1:${socketPort}`, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token: waiterToken }
      });
      goodClient.on('connect', () => {
        goodClient.close();
        resolve();
      });
      goodClient.on('connect_error', (err) => {
        goodClient.close();
        reject(err);
      });
    });
  });
});
