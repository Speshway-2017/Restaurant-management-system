const Coupon = require('../models/Coupon');
const { recordAudit } = require('../utils/audit');
const { emitDomainEvent } = require('../socket');

const getCoupons = async (req, res) => {
  try {
    const list = await Coupon.find({});
    res.json(list);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const createCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.create(req.body);
    await recordAudit(req, { action: 'COUPON_CREATED', resource: 'Coupon', resourceId: coupon._id.toString(), details: { code: coupon.code } });
    emitDomainEvent('coupon_updated', { action: 'created', id: coupon._id });
    res.status(201).json(coupon);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

const updateCoupon = async (req, res) => {
  try {
    const updated = await Coupon.findByIdAndUpdate(req.params.id, req.body, { new: true });
    await recordAudit(req, { action: 'COUPON_UPDATED', resource: 'Coupon', resourceId: req.params.id, details: { code: updated?.code } });
    emitDomainEvent('coupon_updated', { action: 'updated', id: req.params.id });
    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

const deleteCoupon = async (req, res) => {
  try {
    await Coupon.findByIdAndDelete(req.params.id);
    await recordAudit(req, { action: 'COUPON_DELETED', resource: 'Coupon', resourceId: req.params.id });
    emitDomainEvent('coupon_updated', { action: 'deleted', id: req.params.id });
    res.json({ message: 'Coupon deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const validateCoupon = async (req, res) => {
  try {
    const { code, subtotal } = req.body;
    if (!code || !String(code).trim()) {
      return res.status(400).json({ valid: false, message: 'Please enter a coupon code' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const escapedCode = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const coupon = await Coupon.findOne({ code: { $regex: new RegExp(`^${escapedCode}$`, 'i') } });

    if (!coupon || coupon.isActive === false || coupon.status === 'Inactive') {
      return res.status(400).json({ valid: false, discountAmount: 0 });
    }

    if (coupon.validTill && coupon.validTill !== 'Never') {
      const expiry = new Date(coupon.validTill);
      if (!isNaN(expiry.getTime()) && new Date() > expiry) {
        return res.status(400).json({ valid: false, discountAmount: 0 });
      }
    }
    if (coupon.expiryDate && new Date() > new Date(coupon.expiryDate)) {
      return res.status(400).json({ valid: false, discountAmount: 0 });
    }

    const orderTotal = Number(subtotal || 0);
    const minOrderVal = Number(coupon.minOrder || coupon.minOrderAmount || 0);
    if (minOrderVal > 0 && orderTotal < minOrderVal) {
      return res.status(400).json({ valid: false, discountAmount: 0 });
    }

    if (coupon.totalUsageLimit > 0 && coupon.usedCount >= coupon.totalUsageLimit) {
      return res.status(400).json({ valid: false, discountAmount: 0 });
    }

    let discountAmount = 0;
    const discountVal = Number(coupon.discount || coupon.discountValue || 0);
    const discountType = String(coupon.discountType || (discountVal <= 100 ? 'PERCENTAGE' : 'FIXED')).toUpperCase();

    if (discountType === 'PERCENTAGE' || discountType === 'PERCENT') {
      discountAmount = Math.round((orderTotal * discountVal) / 100);
      const maxCap = Number(coupon.maxDiscount || coupon.maxDiscountLimit || 0);
      if (maxCap > 0 && discountAmount > maxCap) {
        discountAmount = maxCap;
      }
    } else {
      discountAmount = Math.min(discountVal, orderTotal);
    }

    const finalAmount = Math.max(0, orderTotal - discountAmount);

    res.json({
      valid: true,
      discountAmount,
      finalAmount
    });
  } catch (error) {
    res.status(500).json({ valid: false, message: error.message });
  }
};

module.exports = { getCoupons, createCoupon, updateCoupon, deleteCoupon, validateCoupon };
