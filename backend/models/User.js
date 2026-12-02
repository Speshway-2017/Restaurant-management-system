const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true, select: false },
  role: {
    type: String,
    required: true,
    enum: ['Admin', 'Manager', 'Resto Manager', 'Chef', 'Head Chef', 'Waiter', 'Receptionist'],
    default: 'Manager'
  },
  phone: { type: String, default: '' },
  documentUrl: { type: String, default: '' },
  branch: { type: String, default: 'Jubilee Hills (Main Branch)' },
  empId: { type: String, unique: true, sparse: true, trim: true, default: undefined },
  status: { type: String, default: 'Active' },
  checkInTime: { type: String, default: '09:00 AM' },
  checkOutTime: { type: String, default: '06:00 PM' },
  scheduledShift: { type: String, default: '09:00 AM – 06:00 PM (Morning)' },
  hoursLogged: { type: String, default: '0m' },
  attendanceStatus: { type: String, default: 'Offline' },
  resetPasswordToken: { type: String, default: null, select: false },
  resetPasswordExpires: { type: Date, default: null, select: false },
  resetPasswordAttempts: { type: Number, default: 0, select: false },
  refreshTokenHash: { type: String, default: null, select: false },
  totpSecretEnc: { type: String, default: null, select: false },
  totpEnabled: { type: Boolean, default: false },
  lastTotpStep: { type: Number, default: -1, select: false },
  tokenVersion: { type: Number, default: 0 },
  avatarUrl: { type: String, default: '' },
  department: { type: String, default: 'Operations & Floor Management' },
  joinedDate: { type: String, default: '' },
  managerSettings: { type: Object, default: {} },
  notifications: [{
    id: String,
    title: String,
    message: String,
    time: String,
    read: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
  }],
  activities: [{
    id: String,
    type: { type: String, default: 'action' },
    title: String,
    details: String,
    time: String,
    actor: String,
    createdAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true, strict: false });

// Pre-save hook: Automatically hash password using bcrypt before saving to database
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) {
    return next();
  }
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

// Instance method: Verify candidate password against stored bcrypt hash
userSchema.methods.matchPassword = async function(candidatePassword) {
  if (!candidatePassword || !this.password) return false;
  if (this.password.startsWith('$2a$') || this.password.startsWith('$2b$')) {
    return await bcrypt.compare(candidatePassword, this.password);
  }
  return false;
};

module.exports = mongoose.model('User', userSchema);
