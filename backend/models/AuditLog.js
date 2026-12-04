const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  actorId: { type: String, default: '' },
  actorRole: { type: String, default: '' },
  action: { type: String, required: true },
  resource: { type: String, required: true },
  resourceId: { type: String, default: '' },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  ip: { type: String, default: '' }
}, { timestamps: { createdAt: true, updatedAt: false } });

// Append-only enforcement
auditLogSchema.pre(['updateOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany'], function (next) {
  next(new Error('AuditLog is append-only and cannot be modified or deleted'));
});

module.exports = mongoose.model('AuditLog', auditLogSchema);
