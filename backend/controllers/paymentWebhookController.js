const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const TableSession = require('../models/TableSession');
const { hashSessionToken } = require('../utils/sessionToken');
const { getJwtSecret } = require('../config/env');

const getWebhookSecret = () => {
  const s = process.env.PAYMENT_WEBHOOK_SECRET;
  if (s && s.trim()) return s.trim();
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PAYMENT_WEBHOOK_SECRET is required in production');
  }
  return getJwtSecret();
};

const timingSafeVerifyHex = (payload, providedHex, secret) => {
  if (!providedHex || typeof providedHex !== 'string') return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(providedHex.trim(), 'hex');
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(expected, actual);
};

const findOrderByIdOrCode = async (idParam) => {
  const clean = String(idParam || '').trim();
  if (mongoose.Types.ObjectId.isValid(clean)) {
    const byId = await Order.findById(clean);
    if (byId) return byId;
  }
  return await Order.findOne({ orderId: clean });
};

const verifyOrderAccess = async (req, order) => {
  if (req.user) {
    const role = (req.user.role || '').trim().toLowerCase();
    if (['admin', 'manager', 'resto manager', 'receptionist', 'waiter'].includes(role)) {
      return true;
    }
  }
  const rawToken = req.headers['x-session-token'];
  if (!rawToken || !order.sessionId) return false;
  const session = await TableSession.findOne({
    _id: order.sessionId,
    sessionTokenHash: hashSessionToken(rawToken),
    status: 'ACTIVE',
    expiresAt: { $gt: new Date() }
  }).lean();
  return Boolean(session);
};

const createPaymentOrder = async (req, res) => {
  try {
    const order = await findOrderByIdOrCode(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const allowed = await verifyOrderAccess(req, order);
    if (!allowed) {
      return res.status(401).json({ success: false, message: 'Not authorized for this order' });
    }
    if (order.paymentStatus === 'Paid' || order.payment === 'Paid') {
      return res.status(409).json({ success: false, message: 'Order is already paid' });
    }

    const serverAmountRupees = Number(order.grandTotal || order.total || 0);
    if (!Number.isFinite(serverAmountRupees) || serverAmountRupees <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid server order amount' });
    }

    const gatewayOrderId = order.gatewayOrderId || `pg_ord_${crypto.randomBytes(12).toString('hex')}`;
    order.gatewayOrderId = gatewayOrderId;
    await order.save();

    return res.json({
      success: true,
      data: {
        gatewayOrderId,
        orderId: order.orderId,
        amount: Math.round(serverAmountRupees * 100),
        currency: 'INR'
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const verifyPayment = async (req, res) => {
  try {
    const { gatewayOrderId, gatewayPaymentId, signature, amount } = req.body || {};
    if (!gatewayOrderId || !gatewayPaymentId || !signature) {
      return res.status(400).json({ success: false, message: 'Missing payment verification fields' });
    }

    const order = await findOrderByIdOrCode(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const allowed = await verifyOrderAccess(req, order);
    if (!allowed) {
      return res.status(401).json({ success: false, message: 'Not authorized for this order' });
    }

    // Idempotent check for repeated payment ID
    if (order.gatewayPaymentId && order.gatewayPaymentId === gatewayPaymentId) {
      return res.json({ success: true, data: order, message: 'Payment already verified' });
    }
    if (order.paymentStatus === 'Paid' || order.payment === 'Paid') {
      return res.status(409).json({ success: false, message: 'Order already paid with a different payment' });
    }
    if (order.gatewayOrderId !== gatewayOrderId) {
      return res.status(400).json({ success: false, message: 'Gateway order ID mismatch' });
    }

    const expectedPaise = Math.round(Number(order.grandTotal || order.total || 0) * 100);
    if (amount !== undefined && Number(amount) !== expectedPaise) {
      return res.status(400).json({ success: false, message: 'Payment amount mismatch' });
    }

    const secret = getWebhookSecret();
    const isValid = timingSafeVerifyHex(`${gatewayOrderId}|${gatewayPaymentId}`, signature, secret);
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
    }

    order.gatewayPaymentId = String(gatewayPaymentId);
    order.transactionId = String(gatewayPaymentId);
    order.payment = 'Paid';
    order.paymentStatus = 'Paid';
    order.paidAt = new Date();
    await order.save();

    const { notifyPaymentUpdated, notifyOrderStatusUpdated } = require('../socket');
    notifyPaymentUpdated({ orderId: order.orderId || order._id, status: 'PAID', amount: order.grandTotal || order.total });
    notifyOrderStatusUpdated(order, { paymentStatus: 'Paid' });

    return res.json({ success: true, data: order, message: 'Payment verified successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Raw-body webhook handler (must be mounted BEFORE express.json())
const handlePaymentWebhook = async (req, res) => {
  try {
    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody)) {
      return res.status(400).json({ success: false, message: 'Raw body required' });
    }
    const signature = req.headers['x-webhook-signature'];
    const secret = getWebhookSecret();
    if (!timingSafeVerifyHex(rawBody, signature, secret)) {
      return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
    }

    const payload = JSON.parse(rawBody.toString('utf8'));
    const { eventId, orderId, gatewayOrderId, gatewayPaymentId, amount } = payload;
    if (!eventId || !gatewayPaymentId) {
      return res.status(400).json({ success: false, message: 'Missing eventId or gatewayPaymentId' });
    }

    const order = gatewayOrderId
      ? await Order.findOne({ gatewayOrderId })
      : await findOrderByIdOrCode(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (Array.isArray(order.processedWebhookEvents) && order.processedWebhookEvents.includes(String(eventId))) {
      return res.json({ success: true, message: 'Duplicate webhook event ignored' });
    }

    const expectedPaise = Math.round(Number(order.grandTotal || order.total || 0) * 100);
    if (amount !== undefined && Number(amount) !== expectedPaise) {
      return res.status(400).json({ success: false, message: 'Webhook amount mismatch' });
    }

    order.processedWebhookEvents = [...(order.processedWebhookEvents || []), String(eventId)];
    order.gatewayPaymentId = String(gatewayPaymentId);
    order.transactionId = String(gatewayPaymentId);
    order.payment = 'Paid';
    order.paymentStatus = 'Paid';
    order.paidAt = order.paidAt || new Date();
    await order.save();

    const { notifyPaymentUpdated, notifyOrderStatusUpdated } = require('../socket');
    notifyPaymentUpdated({ orderId: order.orderId || order._id, status: 'PAID', amount: order.grandTotal || order.total });
    notifyOrderStatusUpdated(order, { paymentStatus: 'Paid' });

    return res.json({ success: true, message: 'Webhook processed' });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  createPaymentOrder,
  verifyPayment,
  handlePaymentWebhook
};
