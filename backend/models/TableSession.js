const mongoose = require('mongoose');

const tableSessionSchema = new mongoose.Schema({
  tableNum: { type: String, required: true },
  sessionTokenHash: { type: String, required: true, unique: true },
  guestName: { type: String, default: '' },
  phone: { type: String, default: '' },
  partySize: { type: Number, default: 2 },
  specialOccasion: { type: String, default: 'None' },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['ACTIVE', 'CLOSED'], default: 'ACTIVE' },
  isWalkIn: { type: Boolean, default: false },
  isReceptionistAssigned: { type: Boolean, default: false },
  orderId: { type: String, default: null },
  seatedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 4 * 60 * 60 * 1000) },
  closedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('TableSession', tableSessionSchema);
