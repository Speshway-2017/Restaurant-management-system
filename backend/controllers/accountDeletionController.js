const AccountDeletionRequest = require('../models/AccountDeletionRequest');
const User = require('../models/User');
const { recordAudit } = require('../utils/audit');
const { emitDomainEvent } = require('../socket');

const requestDeletion = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const existingPending = await AccountDeletionRequest.findOne({
      userId: req.user._id,
      status: 'PENDING'
    });
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'You already have a pending account deletion request awaiting Admin approval.'
      });
    }

    const doc = await AccountDeletionRequest.create({
      userId: req.user._id,
      name: req.user.name || '',
      email: req.user.email || '',
      role: req.user.role || '',
      empId: req.user.empId || '',
      reason: req.body.reason,
      status: 'PENDING'
    });

    await recordAudit(req, {
      action: 'ACCOUNT_DELETION_REQUESTED',
      resource: 'AccountDeletionRequest',
      resourceId: doc._id.toString(),
      details: { reason: doc.reason }
    });
    emitDomainEvent('account_deletion_updated', { action: 'requested', id: doc._id });

    return res.status(201).json({
      success: true,
      data: doc,
      message: 'Account deletion request submitted for Admin approval.'
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

const getMyDeletionStatus = async (req, res) => {
  try {
    const latest = await AccountDeletionRequest.findOne({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ success: true, data: latest || null });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const listDeletionRequests = async (req, res) => {
  try {
    const list = await AccountDeletionRequest.find({}).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, data: list });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const reviewDeletionRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, adminNote } = req.body;

    const reqDoc = await AccountDeletionRequest.findById(id);
    if (!reqDoc) {
      return res.status(404).json({ success: false, message: 'Deletion request not found' });
    }
    if (reqDoc.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: 'Deletion request has already been reviewed' });
    }

    reqDoc.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    reqDoc.reviewedBy = req.user.email || req.user.name || 'Admin';
    reqDoc.reviewedAt = new Date();
    reqDoc.adminNote = adminNote || '';
    await reqDoc.save();

    if (action === 'APPROVE') {
      await User.findByIdAndDelete(reqDoc.userId);
      await recordAudit(req, {
        action: 'ACCOUNT_DELETION_APPROVED',
        resource: 'User',
        resourceId: reqDoc.userId.toString(),
        details: { requestId: reqDoc._id.toString(), email: reqDoc.email }
      });
      emitDomainEvent('staff_updated', { action: 'deleted', id: reqDoc.userId.toString() });
    } else {
      await recordAudit(req, {
        action: 'ACCOUNT_DELETION_REJECTED',
        resource: 'AccountDeletionRequest',
        resourceId: reqDoc._id.toString(),
        details: { email: reqDoc.email, adminNote: reqDoc.adminNote }
      });
    }

    emitDomainEvent('account_deletion_updated', { action: reqDoc.status.toLowerCase(), id: reqDoc._id });

    return res.json({
      success: true,
      data: reqDoc,
      message: action === 'APPROVE'
        ? 'Request approved and user account deleted.'
        : 'Account deletion request rejected.'
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  requestDeletion,
  getMyDeletionStatus,
  listDeletionRequests,
  reviewDeletionRequest
};
