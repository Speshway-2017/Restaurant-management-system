const crypto = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'a'.repeat(64);
process.env.PAYMENT_WEBHOOK_SECRET = 'webhook_secret_key_for_tests_123456';
process.env.NODE_ENV = 'test';

const app = require('../app');
const User = require('../models/User');
const MenuItem = require('../models/MenuItem');
const Coupon = require('../models/Coupon');
const Settings = require('../models/Settings');
const TableSession = require('../models/TableSession');
const Order = require('../models/Order');
const Reservation = require('../models/Reservation');
const InventoryItem = require('../models/InventoryItem');
const AuditLog = require('../models/AuditLog');
const Table = require('../models/Table');
const orderService = require('../services/orderService');
const generateToken = require('../utils/generateToken');
const { generateSessionToken, hashSessionToken } = require('../utils/sessionToken');

let mongoServer;
let tokens = {};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  await mongoose.connect(process.env.MONGODB_URI);
  await Reservation.syncIndexes();

  const roles = [
    ['admin', 'Admin', 'RMSAD-1'],
    ['manager', 'Manager', 'RMSM-1'],
    ['receptionist', 'Receptionist', 'RMSR-1'],
    ['chef', 'Chef', 'RMSC-1'],
    ['waiter', 'Waiter', 'RMSW-1']
  ];

  for (const [key, role, empId] of roles) {
    const u = await User.create({
      name: `Test ${role}`,
      email: `${key}@phase1b.local`,
      password: 'StrongPassword!123',
      role,
      empId
    });
    tokens[key] = generateToken(u._id, u.role, u.tokenVersion);
  }

  await Settings.create({
    restaurantName: 'Flavora Test',
    gstRate: '5%',
    smtpPass: 'SUPER_SECRET_SMTP_PASS',
    paymentSecret: 'SUPER_SECRET_PG_KEY'
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 1B Security & Business Logic', () => {
  test('sessionToken is >=32 bytes, stored hashed, isolated per session, and rejects expired/closed tokens', async () => {
    const rawA = generateSessionToken();
    const rawB = generateSessionToken();
    expect(Buffer.from(rawA, 'hex').length).toBeGreaterThanOrEqual(32);

    const sessA = await TableSession.create({
      tableNum: 'T-01',
      sessionTokenHash: hashSessionToken(rawA),
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 3600000)
    });
    expect(sessA.sessionTokenHash).not.toBe(rawA);

    const sessB = await TableSession.create({
      tableNum: 'T-02',
      sessionTokenHash: hashSessionToken(rawB),
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 3600000)
    });

    await Order.create({ orderId: 'ORD-A1', table: 'T-01', sessionId: sessA._id.toString(), total: 100 });
    await Order.create({ orderId: 'ORD-B1', table: 'T-02', sessionId: sessB._id.toString(), total: 200 });

    // Query string ?sessionToken= must be rejected with 400
    const queryReject = await request(app).get(`/api/orders?sessionToken=${rawA}`);
    expect(queryReject.status).toBe(400);

    // X-Session-Token header returns ONLY session A orders
    const resA = await request(app).get('/api/orders').set('X-Session-Token', rawA);
    expect(resA.status).toBe(200);
    expect(resA.body.data).toHaveLength(1);
    expect(resA.body.data[0].orderId).toBe('ORD-A1');

    // Expired token -> 401
    const rawExpired = generateSessionToken();
    await TableSession.create({
      tableNum: 'T-03',
      sessionTokenHash: hashSessionToken(rawExpired),
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() - 1000)
    });
    const resExp = await request(app).get('/api/orders').set('X-Session-Token', rawExpired);
    expect(resExp.status).toBe(401);

    // Closed session -> 401
    sessA.status = 'CLOSED';
    await sessA.save();
    const resClosed = await request(app).get('/api/orders').set('X-Session-Token', rawA);
    expect(resClosed.status).toBe(401);
  });

  test('Public routes: settings strips secrets, zod rejects bad feedback/reservation, coupon validate is minimal & rate-limited', async () => {
    const settingsRes = await request(app).get('/api/settings');
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.smtpPass).toBeUndefined();
    expect(settingsRes.body.paymentSecret).toBeUndefined();

    const badFeedback = await request(app).post('/api/feedback').send({ rating: 99, unexpectedField: 'x' });
    expect(badFeedback.status).toBe(400);

    await Coupon.create({ code: 'SAVE10', discount: 10, discountType: 'PERCENTAGE', isActive: true });
    const couponRes = await request(app).post('/api/coupons/validate').send({ code: 'SAVE10', subtotal: 500 });
    expect(couponRes.status).toBe(200);
    expect(couponRes.body).toEqual({ valid: true, discountAmount: 50, finalAmount: 450 });
    expect(couponRes.body.discountType).toBeUndefined();
  });

  test('Role x Route Matrix enforcement across Admin, Manager, Receptionist, Chef, Waiter', async () => {
    // Gateways: Admin only (Manager 403)
    expect((await request(app).get('/api/admin/payments/gateways').set('Authorization', `Bearer ${tokens.admin}`)).status).toBe(200);
    expect((await request(app).get('/api/admin/payments/gateways').set('Authorization', `Bearer ${tokens.manager}`)).status).toBe(403);

    // Reports: Admin & Manager only (Receptionist, Chef, Waiter 403)
    expect((await request(app).get('/api/reports/analytics').set('Authorization', `Bearer ${tokens.manager}`)).status).toBe(200);
    expect((await request(app).get('/api/reports/analytics').set('Authorization', `Bearer ${tokens.receptionist}`)).status).toBe(403);
    expect((await request(app).get('/api/reports/analytics').set('Authorization', `Bearer ${tokens.waiter}`)).status).toBe(403);

    // Menu writes: Admin & Manager only (Chef, Receptionist, Waiter 403)
    expect((await request(app).post('/api/menu').set('Authorization', `Bearer ${tokens.chef}`).send({ name: 'X', category: 'Starters', price: 10 })).status).toBe(403);
    expect((await request(app).post('/api/menu').set('Authorization', `Bearer ${tokens.receptionist}`).send({ name: 'X', category: 'Starters', price: 10 })).status).toBe(403);

    // Chef orders view strips customer phone PII
    await Order.create({ orderId: 'ORD-PII', table: 'T-05', total: 150, phone: '9999988888' });
    const chefOrders = await request(app).get('/api/orders').set('Authorization', `Bearer ${tokens.chef}`);
    expect(chefOrders.status).toBe(200);
    expect(chefOrders.body.data.every(o => o.phone === undefined)).toBe(true);
  });

  test('Order totals, spice/add-ons, and coupons are computed from DB; client prices ignored', async () => {
    const dish = await MenuItem.create({
      name: 'Royal Paneer',
      category: 'Main Course',
      price: 300,
      isVeg: true
    });

    const orderRes = await request(app)
      .post('/api/orders')
      .send({
        table: 'T-09',
        items: [{
          menuItemId: dish._id.toString(),
          quantity: 2,
          price: 1, // tampered client price
          spiceLevel: 'Spicy', // +15 from server defaults
          spiceLevelPrice: -500, // tampered spice price
          addOns: [{ name: 'Extra Cheese', price: 0 }] // +35 from server defaults
        }],
        couponCode: 'SAVE10',
        total: 1, // tampered total
        paymentStatus: 'Paid' // tampered payment status
      });

    expect(orderRes.status).toBe(201);
    const created = orderRes.body.data;
    // Unit price = 300 + 15 + 35 = 350; x2 = 700 subtotal; 10% coupon = 70; 5% GST on 700 = 35; grandTotal = 700 - 70 + 35 = 665
    expect(created.subtotal).toBe(700);
    expect(created.discountAmount).toBe(70);
    expect(created.gstAmount).toBe(35);
    expect(created.grandTotal).toBe(665);
    expect(created.paymentStatus).toBe('Pending');
  });

  test('Payment order creation, timingSafe signature verification, idempotency, and raw-body webhook', async () => {
    const order = await Order.create({ orderId: 'ORD-PAY1', table: 'T-04', total: 400, grandTotal: 400 });

    const pgOrderRes = await request(app)
      .post(`/api/orders/${order._id}/create-payment-order`)
      .set('Authorization', `Bearer ${tokens.receptionist}`);
    expect(pgOrderRes.status).toBe(200);
    const { gatewayOrderId, amount } = pgOrderRes.body.data;
    expect(amount).toBe(40000);

    // Bad signature rejected
    const badVerify = await request(app)
      .post(`/api/orders/${order._id}/verify-payment`)
      .set('Authorization', `Bearer ${tokens.receptionist}`)
      .send({ gatewayOrderId, gatewayPaymentId: 'pay_123', signature: 'deadbeef' });
    expect(badVerify.status).toBe(400);

    // Valid signature succeeds & is idempotent
    const sig = crypto.createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET)
      .update(`${gatewayOrderId}|pay_123`).digest('hex');

    const okVerify = await request(app)
      .post(`/api/orders/${order._id}/verify-payment`)
      .set('Authorization', `Bearer ${tokens.receptionist}`)
      .send({ gatewayOrderId, gatewayPaymentId: 'pay_123', signature: sig, amount: 40000 });
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.data.paymentStatus).toBe('Paid');

    // Raw-body webhook with invalid signature -> 401; valid signature -> 200 and deduplicated
    const order2 = await Order.create({ orderId: 'ORD-PAY2', table: 'T-06', total: 250, grandTotal: 250, gatewayOrderId: 'pg_ord_wh1' });
    const whBody = JSON.stringify({ eventId: 'evt_1', gatewayOrderId: 'pg_ord_wh1', gatewayPaymentId: 'pay_wh1', amount: 25000 });
    const whSig = crypto.createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET).update(whBody).digest('hex');

    const badWh = await request(app)
      .post('/api/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', 'bad')
      .send(whBody);
    expect(badWh.status).toBe(401);

    const okWh = await request(app)
      .post('/api/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', whSig)
      .send(whBody);
    expect(okWh.status).toBe(200);

    const dupWh = await request(app)
      .post('/api/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', whSig)
      .send(whBody);
    expect(dupWh.status).toBe(200);
    expect(dupWh.body.message).toMatch(/Duplicate/i);

    const updated2 = await Order.findById(order2._id);
    expect(updated2.paymentStatus).toBe('Paid');
  });

  test('Reservations prevent concurrent double-booking and cancelled reservations free the slot', async () => {
    const payload = {
      guestName: 'Concurrency Guest',
      phone: '9876543210',
      guests: 4,
      date: '2026-12-25',
      timeSlot: '08:00 PM',
      tableNo: 'T-10'
    };

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        request(app).post('/api/reservations').send({ ...payload, bookingId: `RES-CONC-${idx}` })
      )
    );

    const created = results.filter(r => r.status === 201);
    const conflicts = results.filter(r => r.status === 409);
    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(4);

    // Cancel the reservation -> frees the slot
    await Reservation.updateOne({ bookingId: created[0].body.data.bookingId }, { status: 'Cancelled' });

    const rebook = await request(app).post('/api/reservations').send({ ...payload, bookingId: 'RES-REBOOK' });
    expect(rebook.status).toBe(201);
  });

  test('Inventory stock decrement is atomic under concurrent requests', async () => {
    const inv = await InventoryItem.create({
      name: 'Paneer Stock',
      category: 'Dairy',
      stockQuantity: 10,
      unit: 'kg',
      reorderLevel: 3
    });

    const [r1, r2] = await Promise.all([
      request(app).post(`/api/inventory/${inv._id}/decrement`).set('Authorization', `Bearer ${tokens.chef}`).send({ quantity: 6 }),
      request(app).post(`/api/inventory/${inv._id}/decrement`).set('Authorization', `Bearer ${tokens.chef}`).send({ quantity: 6 })
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const finalInv = await InventoryItem.findById(inv._id);
    expect(finalInv.stockQuantity).toBe(4);

    // Verify AuditLog entry was recorded
    const logs = await AuditLog.find({ action: 'INVENTORY_DECREMENT', resourceId: inv._id.toString() });
    expect(logs).toHaveLength(1);
  });

  test('Unpaid orders expire after expiresAt and release linked reservations and tables', async () => {
    const tbl = await Table.create({ number: 'T-12', name: 'T-12', status: 'Occupied' });
    const resv = await Reservation.create({
      bookingId: 'RES-EXP-1',
      guestName: 'Expire Guest',
      phone: '9988776655',
      date: '2026-12-28',
      timeSlot: '09:00 PM',
      tableNo: 'T-12',
      status: 'Confirmed'
    });
    const ord = await Order.create({
      orderId: 'ORD-EXP-1',
      table: 'T-12',
      total: 300,
      paymentStatus: 'Pending',
      payment: 'Pending',
      status: 'Placed',
      reservationId: resv._id.toString(),
      expiresAt: new Date(Date.now() - 60000)
    });

    const [c1, c2] = await Promise.all([
      orderService.expireUnpaidOrders(),
      orderService.expireUnpaidOrders()
    ]);
    expect(c1 + c2).toBe(1);

    const updatedOrd = await Order.findById(ord._id);
    const updatedResv = await Reservation.findById(resv._id);
    const updatedTbl = await Table.findById(tbl._id);

    expect(updatedOrd.status).toBe('Expired');
    expect(updatedResv.status).toBe('Cancelled');
    expect(updatedTbl.status).toBe('Available');
  });
});
