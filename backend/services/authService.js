const crypto = require('crypto');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const userRepository = require('../repositories/userRepository');
const generateToken = require('../utils/generateToken');
const { generateRefreshToken, hashRefreshToken } = generateToken;
const { encryptSecret, generateTotpSetup, verifyTotpWithReplayCheck } = require('../utils/totp');
const User = require('../models/User');

const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');

const sendResetOtpEmail = async (toEmail, otp) => {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.MAIL_FROM || user;

  if (!host || !user || !pass) {
    if (process.env.NODE_ENV === 'production') {
      const err = new Error('Password reset delivery service is not configured.');
      err.statusCode = 503;
      throw err;
    }
    return false;
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });

  await transporter.sendMail({
    from,
    to: toEmail,
    subject: 'Password Reset Verification Code',
    text: `Your password reset verification code is ${otp}. It expires in 5 minutes and can only be used once.`
  });
  return true;
};

class AuthService {
  async login(email, password, options = {}) {
    if (mongoose.connection.readyState !== 1) {
      const err = new Error('Database service is unavailable. Please try again.');
      err.statusCode = 503;
      throw err;
    }
    if (!email || !password) {
      throw new Error('Invalid email or password');
    }

    const cleanEmail = String(email).trim().toLowerCase();

    const user = await User.findOne({ email: cleanEmail }).select('+password +totpSecretEnc +lastTotpStep +refreshTokenHash');
    if (!user) {
      throw new Error('Invalid email or password');
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      throw new Error('Invalid email or password');
    }

    if (user.status === 'Blocked') {
      const err = new Error('Your staff account has been blocked. Please contact the manager.');
      err.statusCode = 403;
      throw err;
    }
    if (user.status === 'Suspended') {
      const err = new Error('Your staff account is currently suspended. Please contact the manager.');
      err.statusCode = 403;
      throw err;
    }

    const userRoleNormalized = (user.role || '').trim().toLowerCase();
    if (options.requiredRole) {
      const reqRole = String(options.requiredRole).trim().toLowerCase();
      if (userRoleNormalized !== reqRole) {
        const err = new Error(`Access denied. This application is only for ${reqRole} accounts.`);
        err.statusCode = 403;
        throw err;
      }
    }

    // Enforce TOTP 2FA on Admin & Manager logins (not optional)
    if (userRoleNormalized === 'admin' || userRoleNormalized.includes('manager')) {
      if (!user.totpEnabled || !user.totpSecretEnc) {
        const err = new Error('Two-factor authentication must be enabled for Admin/Manager accounts.');
        err.statusCode = 403;
        throw err;
      }
      if (!options.totpCode) {
        const err = new Error('Two-factor authentication code is required');
        err.statusCode = 401;
        throw err;
      }
      const totpRes = verifyTotpWithReplayCheck(options.totpCode, user.totpSecretEnc, user.lastTotpStep ?? -1);
      if (!totpRes.valid) {
        const err = new Error(totpRes.replayed ? 'TOTP code already used. Wait for the next 30s code.' : 'Invalid two-factor authentication code');
        err.statusCode = 401;
        throw err;
      }
      user.lastTotpStep = totpRes.step;
    }

    const token = generateToken(user._id, user.role, user.tokenVersion || 0);
    const refreshToken = generateRefreshToken();
    user.refreshTokenHash = hashRefreshToken(refreshToken);
    await user.save();

    const userPayload = {
      _id: user._id,
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone || '',
      branch: user.branch || 'Jubilee Hills (Main Branch)',
      empId: user.empId || '',
      status: user.status || 'Active',
      department: user.department || 'Operations & Floor Management',
      joinedDate: user.joinedDate || '',
      checkInTime: user.checkInTime || '09:00 AM',
      checkOutTime: user.checkOutTime || '06:00 PM',
      scheduledShift: user.scheduledShift || '09:00 AM – 06:00 PM (Morning)',
      hoursLogged: user.hoursLogged || '0m',
      attendanceStatus: user.attendanceStatus || 'Offline',
      avatarUrl: user.avatarUrl || '',
      assignedTables: user.assignedTables || [],
      managerSettings: user.managerSettings || {},
      totpEnabled: Boolean(user.totpEnabled)
    };

    return {
      token,
      refreshToken,
      user: userPayload,
      ...userPayload
    };
  }

  async refreshSession(rawRefreshToken) {
    if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
      const err = new Error('Refresh token is required');
      err.statusCode = 401;
      throw err;
    }
    const tokenHash = hashRefreshToken(rawRefreshToken.trim());
    const user = await User.findOne({ refreshTokenHash: tokenHash }).select('+refreshTokenHash');
    if (!user) {
      const err = new Error('Invalid or reused refresh token');
      err.statusCode = 401;
      throw err;
    }
    if (user.status === 'Blocked' || user.status === 'Suspended') {
      user.refreshTokenHash = null;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();
      const err = new Error(`Account is ${user.status}`);
      err.statusCode = 403;
      throw err;
    }

    // Rotate refresh token
    const newRefreshToken = generateRefreshToken();
    user.refreshTokenHash = hashRefreshToken(newRefreshToken);
    await user.save();

    const newAccessToken = generateToken(user._id, user.role, user.tokenVersion || 0);
    return {
      token: newAccessToken,
      refreshToken: newRefreshToken
    };
  }

  async logoutAll(userId) {
    const user = await User.findById(userId);
    if (!user) return;
    user.refreshTokenHash = null;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
  }

  async changePassword(userId, currentPassword, newPassword) {
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      throw new Error('Current password and a new password (min 8 characters) are required');
    }
    const user = await User.findById(userId).select('+password');
    if (!user) throw new Error('User not found');
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      const err = new Error('Current password is incorrect');
      err.statusCode = 401;
      throw err;
    }
    user.password = String(newPassword);
    user.refreshTokenHash = null;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    return { message: 'Password changed and all sessions revoked.' };
  }

  async setupTotp(userId) {
    const user = await User.findById(userId).select('+totpSecretEnc');
    if (!user) throw new Error('User not found');
    const { secret, otpauthUrl } = generateTotpSetup(user.email);
    user.totpSecretEnc = encryptSecret(secret);
    user.totpEnabled = false;
    await user.save();
    return { secret, otpauthUrl };
  }

  async enableTotp(userId, code) {
    const user = await User.findById(userId).select('+totpSecretEnc +lastTotpStep');
    if (!user || !user.totpSecretEnc) {
      throw new Error('2FA setup has not been initiated');
    }
    const check = verifyTotpWithReplayCheck(code, user.totpSecretEnc, user.lastTotpStep ?? -1);
    if (!check.valid) {
      const err = new Error('Invalid 2FA verification code');
      err.statusCode = 400;
      throw err;
    }
    user.totpEnabled = true;
    user.lastTotpStep = check.step;
    await user.save();
    return { totpEnabled: true };
  }

  async forgotPassword(email) {
    if (!email) {
      throw new Error('Please enter a valid email address');
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const genericResponse = {
      message: 'If an account with that email exists, a password reset code has been sent.'
    };

    const user = await User.findOne({ email: cleanEmail }).select('+resetPasswordToken +resetPasswordExpires +resetPasswordAttempts');
    if (!user) {
      if (process.env.NODE_ENV === 'production' && (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS)) {
        const err = new Error('Password reset delivery service is not configured.');
        err.statusCode = 503;
        throw err;
      }
      return genericResponse;
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const expires = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes expiry

    user.resetPasswordToken = hashOtp(otp);
    user.resetPasswordExpires = expires;
    user.resetPasswordAttempts = 0;
    await user.save();

    await sendResetOtpEmail(user.email, otp);

    return genericResponse;
  }

  async resetPassword(email, otp, newPassword) {
    if (!email || !otp || !newPassword) {
      throw new Error('Email, OTP code, and new password are required');
    }

    if (String(newPassword).length < 8) {
      throw new Error('New password must be at least 8 characters long');
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    const user = await User.findOne({ email: cleanEmail }).select('+password +resetPasswordToken +resetPasswordExpires +resetPasswordAttempts');
    if (!user || !user.resetPasswordToken || !user.resetPasswordExpires) {
      throw new Error('Invalid or expired password reset OTP.');
    }

    if ((user.resetPasswordAttempts || 0) >= 5) {
      user.resetPasswordToken = null;
      user.resetPasswordExpires = null;
      user.resetPasswordAttempts = 0;
      await user.save();
      const err = new Error('Too many failed OTP attempts. Please request a new reset code.');
      err.statusCode = 429;
      throw err;
    }

    if (user.resetPasswordExpires < new Date()) {
      user.resetPasswordToken = null;
      user.resetPasswordExpires = null;
      user.resetPasswordAttempts = 0;
      await user.save();
      throw new Error('Password reset OTP has expired. Please request a new one.');
    }

    const candidateHash = Buffer.from(hashOtp(cleanOtp), 'hex');
    const storedHash = Buffer.from(String(user.resetPasswordToken), 'hex');
    const isMatch = candidateHash.length === storedHash.length && crypto.timingSafeEqual(candidateHash, storedHash);

    if (!isMatch) {
      user.resetPasswordAttempts = (user.resetPasswordAttempts || 0) + 1;
      await user.save();
      throw new Error('Invalid or expired password reset OTP.');
    }

    user.password = String(newPassword);
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    user.resetPasswordAttempts = 0;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    return {
      message: 'Password reset successful. You can now sign in with your new password.'
    };
  }

  async getProfile(id) {
    return await userRepository.findById(id);
  }

  async updateUser(userId, data) {
    const user = await User.findById(userId);
    if (!user) throw new Error('User not found');

    const { ensureCloudinaryUrl } = require('../utils/cloudinary');
    const payload = { ...data };
    if (payload.avatarUrl) {
      payload.avatarUrl = await ensureCloudinaryUrl(payload.avatarUrl, 'flavora_resto/avatars');
    }
    if (payload.documentUrl) {
      payload.documentUrl = await ensureCloudinaryUrl(payload.documentUrl, 'flavora_resto/documents');
    }

    const allowed = ['name', 'phone', 'branch', 'avatarUrl', 'department', 'joinedDate', 'documentUrl', 'managerSettings', 'scheduledShift', 'status', 'checkInTime', 'checkOutTime', 'hoursLogged', 'attendanceStatus'];
    allowed.forEach(field => {
      if (payload[field] !== undefined) {
        user[field] = payload[field];
      }
    });

    if (payload.password && String(payload.password).length >= 8) {
      user.password = String(payload.password);
      user.tokenVersion = (user.tokenVersion || 0) + 1;
    }

    await user.save();
    return user;
  }
}

module.exports = new AuthService();
