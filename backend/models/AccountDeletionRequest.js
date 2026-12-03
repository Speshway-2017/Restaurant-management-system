const mongoose = require('mongoose');

const accountDeletionRequestSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, default: '' },
  email: { type: String, default: '' },
  role: { type: String, default: '' },
  empId: { type: String, default: '' },
  reason: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'REJECTED'],
    default: 'PENDING',
    index: true
  },
  reviewedBy: { type: String, default: '' },
  reviewedAt: { type: Date, default: null },
  adminNote: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('AccountDeletionRequest', accountDeletionRequestSchema);
