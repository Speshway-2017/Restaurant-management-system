const authService = require('../services/authService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

const { recordAudit } = require('../utils/audit');

const setRefreshCookie = (res, refreshToken) => {
  res.cookie('flavora_refresh_token', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
};

const loginUser = async (req, res) => {
  try {
    const { email, password, requiredRole, client, app, totpCode } = req.body;
    const clientTarget = client || app || req.headers['x-app-target'] || req.headers['x-client-target'];
    const roleRequirement = requiredRole || (clientTarget === 'waiter_mobile' || app === 'waiter' ? 'waiter' : null);

    const result = await authService.login(email, password, { requiredRole: roleRequirement, clientTarget, totpCode });
    if (result.refreshToken) {
      setRefreshCookie(res, result.refreshToken);
    }
    return successResponse(res, result, 'Login successful');
  } catch (error) {
    const statusCode = error.statusCode || 401;
    return errorResponse(res, error.message || 'Invalid email or password', statusCode);
  }
};

const refreshToken = async (req, res) => {
  try {
    const rawRefresh = req.cookies?.flavora_refresh_token || req.body?.refreshToken;
    const result = await authService.refreshSession(rawRefresh);
    setRefreshCookie(res, result.refreshToken);
    return successResponse(res, result, 'Session refreshed');
  } catch (error) {
    return errorResponse(res, error.message || 'Invalid refresh token', error.statusCode || 401);
  }
};

const logoutUser = async (req, res) => {
  try {
    if (req.user) {
      await authService.logoutAll(req.user._id);
    }
    res.clearCookie('flavora_refresh_token', { path: '/api/auth' });
    return successResponse(res, null, 'Logged out successfully');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const result = await authService.changePassword(req.user._id, currentPassword, newPassword);
    res.clearCookie('flavora_refresh_token', { path: '/api/auth' });
    await recordAudit(req, { action: 'PASSWORD_CHANGED', resource: 'User', resourceId: req.user._id.toString() });
    return successResponse(res, result, result.message);
  } catch (error) {
    return errorResponse(res, error.message, error.statusCode || 400);
  }
};

const setup2FA = async (req, res) => {
  try {
    const result = await authService.setupTotp(req.user._id);
    await recordAudit(req, { action: '2FA_SETUP_INITIATED', resource: 'User', resourceId: req.user._id.toString() });
    return successResponse(res, result, '2FA setup initiated');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const enable2FA = async (req, res) => {
  try {
    const result = await authService.enableTotp(req.user._id, req.body?.code);
    await recordAudit(req, { action: '2FA_ENABLED', resource: 'User', resourceId: req.user._id.toString() });
    return successResponse(res, result, '2FA enabled successfully');
  } catch (error) {
    return errorResponse(res, error.message, error.statusCode || 400);
  }
};

const getMe = async (req, res) => {
  try {
    if (!req.user) {
      return errorResponse(res, 'Not authorized', 401);
    }
    const u = req.user;
    let hoursLogged = u.hoursLogged || '0m';
    try {
      const { computeTodayLoggedSummary } = require('./staffAttendanceController');
      const User = require('../models/User');
      const summary = await computeTodayLoggedSummary(u._id);
      hoursLogged = summary.todayLoggedFormatted;
      if (u.hoursLogged !== hoursLogged) {
        await User.findByIdAndUpdate(u._id, { hoursLogged }).catch(() => {});
      }
    } catch (_) {}
    return successResponse(res, {
      user: {
        _id: u._id,
        id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        phone: u.phone || '',
        branch: u.branch || 'Jubilee Hills (Main Branch)',
        empId: u.empId || '',
        status: u.status || 'Active',
        department: u.department || 'Operations & Floor Management',
        joinedDate: u.joinedDate || '',
        checkInTime: u.checkInTime || '09:00 AM',
        checkOutTime: u.checkOutTime || '06:00 PM',
        scheduledShift: u.scheduledShift || '09:00 AM – 06:00 PM (Morning)',
        hoursLogged,
        attendanceStatus: u.attendanceStatus || 'Offline',
        avatarUrl: u.avatarUrl || '',
        assignedTables: u.assignedTables || [],
        managerSettings: u.managerSettings || {}
      },
      role: u.role
    }, 'Session active');
  } catch (error) {
    return errorResponse(res, error.message || 'Not authorized', 401);
  }
};

const updateMe = async (req, res) => {
  try {
    if (!req.user) {
      return errorResponse(res, 'Not authorized', 401);
    }
    // Employee ID is strictly immutable during normal profile edits
    if (req.body && req.body.empId !== undefined) {
      delete req.body.empId;
    }
    const user = await authService.updateUser(req.user._id, req.body);
    const updatedPayload = {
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
      managerSettings: user.managerSettings || {}
    };
    return successResponse(res, {
      user: updatedPayload,
      ...updatedPayload
    }, 'Profile updated successfully');
  } catch (error) {
    return errorResponse(res, error.message || 'Error updating profile', 400);
  }
};

const getManagerSettings = async (req, res) => {
  try {
    if (!req.user) return errorResponse(res, 'Not authorized', 401);
    return successResponse(res, req.user.managerSettings || {}, 'Manager settings fetched');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const updateManagerSettings = async (req, res) => {
  try {
    if (!req.user) return errorResponse(res, 'Not authorized', 401);
    const updatedSettings = { ...(req.user.managerSettings || {}), ...req.body };
    req.user.managerSettings = updatedSettings;
    await req.user.save();
    return successResponse(res, req.user.managerSettings, 'Manager settings updated');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const getManagerNotifications = async (req, res) => {
  try {
    if (!req.user) return errorResponse(res, 'Not authorized', 401);
    const notifications = (req.user.notifications || []).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return successResponse(res, notifications, 'Manager notifications fetched');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const markNotificationsRead = async (req, res) => {
  try {
    if (!req.user) return errorResponse(res, 'Not authorized', 401);
    if (Array.isArray(req.user.notifications)) {
      req.user.notifications.forEach(n => { n.read = true; });
      await req.user.save();
    }
    return successResponse(res, req.user.notifications || [], 'Notifications marked as read');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const getManagerActivities = async (req, res) => {
  try {
    if (!req.user) return errorResponse(res, 'Not authorized', 401);
    const activities = (req.user.activities || []).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return successResponse(res, activities, 'Manager activities fetched');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const addManagerActivity = async (req, res) => {
  try {
    if (!req.user) return errorResponse(res, 'Not authorized', 401);
    const { title, details, type, time } = req.body;
    if (!req.user.activities) req.user.activities = [];
    const newAct = {
      id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title: title || 'Manager Action',
      details: details || '',
      type: type || 'action',
      time: time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      actor: req.user.name,
      createdAt: new Date()
    };
    req.user.activities.unshift(newAct);
    if (req.user.activities.length > 50) req.user.activities = req.user.activities.slice(0, 50);
    await req.user.save();
    return successResponse(res, newAct, 'Activity recorded');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const getProfile = async (req, res) => {
  try {
    if (!req.user) {
      return errorResponse(res, 'Not authorized', 401);
    }
    const isSelf = req.user._id.toString() === String(req.params.id);
    const isAdmin = (req.user.role || '').trim().toLowerCase() === 'admin';
    if (!isSelf && !isAdmin) {
      return errorResponse(res, 'User profile not found', 404);
    }
    const profile = await authService.getProfile(req.params.id);
    if (!profile) return errorResponse(res, 'User profile not found', 404);
    return successResponse(res, profile, 'Profile fetched successfully');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const result = await authService.forgotPassword(email);
    return successResponse(res, result, result.message);
  } catch (error) {
    const statusCode = error.statusCode || 400;
    return errorResponse(res, error.message || 'Error processing forgot password request', statusCode);
  }
};

const resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    const result = await authService.resetPassword(email, otp, newPassword);
    return successResponse(res, result, 'Password reset successful');
  } catch (error) {
    const statusCode = error.statusCode || 400;
    return errorResponse(res, error.message || 'Error resetting password', statusCode);
  }
};

module.exports = {
  loginUser,
  refreshToken,
  logoutUser,
  changePassword,
  setup2FA,
  enable2FA,
  getMe,
  updateMe,
  getManagerSettings,
  updateManagerSettings,
  getManagerNotifications,
  markNotificationsRead,
  getManagerActivities,
  addManagerActivity,
  getProfile,
  forgotPassword,
  resetPassword
};
