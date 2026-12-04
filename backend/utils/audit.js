const AuditLog = require('../models/AuditLog');

const recordAudit = async (req, { action, resource, resourceId = '', details = {} }) => {
  try {
    await AuditLog.create({
      actorId: req.user?._id?.toString() || '',
      actorRole: req.user?.role || '',
      action,
      resource,
      resourceId: String(resourceId || ''),
      details,
      ip: req.ip || ''
    });
  } catch (err) {
    // Do not crash primary flow if audit logging fails, though it should succeed
  }
};

module.exports = { recordAudit };
