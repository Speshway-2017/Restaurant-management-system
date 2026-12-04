const getApiBaseUrl = () => {
  const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (isLocalhost) {
    // In local dev mode, use Vite proxy /api to route to local backend seamlessly
    return '/api';
  }
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return '/api';
};

const API_BASE = getApiBaseUrl();

// Access token kept strictly in memory (never localStorage)
let inMemoryAccessToken = '';

export const setAuthToken = (token) => {
  inMemoryAccessToken = token ? String(token) : '';
  if (typeof window !== 'undefined' && inMemoryAccessToken) {
    window.dispatchEvent(new Event('flavora_auth_token_updated'));
  }
};

export const getAuthToken = () => inMemoryAccessToken;

export const clearAuthToken = () => {
  inMemoryAccessToken = '';
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('flavora_auth_cleared'));
  }
};

export const clearLocalSession = () => {
  clearAuthToken();
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem('flavora_auth_token');
    sessionStorage.removeItem('flavora_logged_in');
    sessionStorage.removeItem('flavora_user_role');
    sessionStorage.removeItem('flavora_user_data');
    localStorage.removeItem('flavora_auth_token');
    localStorage.removeItem('flavora_logged_in');
    localStorage.removeItem('flavora_user_role');
    localStorage.removeItem('flavora_user_data');
    localStorage.removeItem('flavora_profile_manager');
    localStorage.removeItem('flavora_profile_chef');
    localStorage.removeItem('flavora_profile_receptionist');
    localStorage.removeItem('flavora_profile_admin');
    localStorage.setItem('flavora_active_page', 'home');
  } catch (e) {}
};

export const performLogout = async ({ callApi = true, broadcast = true } = {}) => {
  if (callApi) {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {})
        }
      });
    } catch (e) {}
  }
  clearLocalSession();
  if (broadcast && typeof window !== 'undefined') {
    try {
      localStorage.setItem('flavora_logout_sync', String(Date.now()));
    } catch (e) {}
  }
};

export const getQrImageUrl = (data, size = 360) => {
  const base = API_BASE.startsWith('/') && typeof window !== 'undefined'
    ? `${window.location.origin}${API_BASE}`
    : API_BASE;
  return `${base}/tables/qr-image?size=${size}&data=${encodeURIComponent(data || '')}`;
};

let refreshPromise = null;

export const refreshAccessToken = async () => {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' }
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Refresh failed');
        const json = await res.json();
        const payload = json.data || json;
        const newToken = payload?.token;
        if (!newToken) throw new Error('No token returned');
        setAuthToken(newToken);
        return newToken;
      })
      .catch((err) => {
        clearAuthToken();
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

const request = async (endpoint, options = {}) => {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {})
  };

  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      credentials: 'include',
      headers
    });

    if (
      response.status === 401 &&
      !options._retried &&
      !endpoint.includes('/auth/refresh') &&
      !endpoint.includes('/auth/login')
    ) {
      try {
        const freshToken = await refreshAccessToken();
        return await request(endpoint, {
          ...options,
          _retried: true,
          headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${freshToken}`
          }
        });
      } catch (_) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('flavora_session_expired'));
        }
      }
    }

    let data;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      if (!response.ok) {
        throw new Error(response.status === 404 ? `Endpoint ${endpoint} returned 404 Not Found. Please restart your backend server (npm start) so newly mounted routes take effect.` : `Server error (${response.status})`);
      }
      data = { message: text };
    }

    if (!response.ok) {
      const apiError = new Error(data.message || 'API Request Failed');
      apiError.status = response.status;
      throw apiError;
    }
    return data.data || data;
  } catch (error) {
    console.warn(`API call failed for ${endpoint}:`, error.message);
    throw error;
  }
};

export const api = {
  // Auth API
  login: async (email, password, extra = {}) => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...extra })
    });
    if (res && res.token) {
      setAuthToken(res.token);
    }
    return res;
  },
  refreshSession: refreshAccessToken,
  logout: async () => {
    try {
      await request('/auth/logout', { method: 'POST' });
    } finally {
      clearAuthToken();
    }
  },
  forgotPassword: (email) => request('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email })
  }),
  resetPassword: (email, otp, newPassword) => request('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, newPassword })
  }),
  getMe: () => request('/auth/me'),
  updateMyProfile: (data) => request('/auth/me', { method: 'PUT', body: JSON.stringify(data) }),
  getMySettings: () => request('/auth/me/settings'),
  updateMySettings: (data) => request('/auth/me/settings', { method: 'PUT', body: JSON.stringify(data) }),
  getMyNotifications: () => request('/auth/me/notifications'),
  markMyNotificationsRead: () => request('/auth/me/notifications/read', { method: 'PATCH' }),
  getMyActivities: () => request('/auth/me/activities'),
  addMyActivity: (data) => request('/auth/me/activities', { method: 'POST', body: JSON.stringify(data) }),
  getProfile: (id) => request(`/auth/profile/${id}`),

  // Menu API
  getMenuItems: () => request('/menu'),
  createMenuItem: (data) => request('/menu', { method: 'POST', body: JSON.stringify(data) }),
  updateMenuItem: (id, data) => request(`/menu/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMenuItem: (id) => request(`/menu/${id}`, { method: 'DELETE' }),

  // Orders API
  getOrders: (sessionToken) => request('/orders', sessionToken ? { headers: { 'X-Session-Token': sessionToken } } : {}),
  createPaymentOrder: (orderId, sessionToken) => {
    const cleanId = encodeURIComponent(String(orderId || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/create-payment-order`, {
      method: 'POST',
      ...(sessionToken ? { headers: { 'X-Session-Token': sessionToken } } : {})
    });
  },
  verifyPayment: (orderId, payload, sessionToken) => {
    const cleanId = encodeURIComponent(String(orderId || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
      ...(sessionToken ? { headers: { 'X-Session-Token': sessionToken } } : {})
    });
  },
  createOrder: (data) => request('/orders', { method: 'POST', body: JSON.stringify(data) }),
  updateOrderStatus: (id, status, extra = {}) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extra })
    });
  },
  updateOrderItemStatus: (id, itemIds, status = 'DELIVERED') => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/items/status`, {
      method: 'PATCH',
      body: JSON.stringify({ itemIds, status })
    });
  },
  claimOrder: (id) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/claim`, { method: 'PATCH' });
  },
  chefAcceptOrder: (id) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/chef-accept`, { method: 'PATCH' });
  },
  chefUpdateStatus: (id, status, extraData = {}) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/chef-status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extraData })
    });
  },
  waiterAcceptOrder: (id) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/waiter-accept`, { method: 'PATCH' });
  },
  waiterUpdateStatus: (id, status) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/waiter-status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },
  confirmWaiterPayment: (id, extraData = {}) => {
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/orders/${cleanId}/confirm-payment`, {
      method: 'PATCH',
      body: JSON.stringify(extraData)
    });
  },
  clearAllOrders: () => request('/orders/all', { method: 'DELETE' }),

  // Tables API
  getTables: () => request('/tables'),
  assignTableWaiter: (tableNum, data = {}) => {
    const cleanNum = encodeURIComponent(String(tableNum || '').trim());
    return request(`/tables/assign-waiter/${cleanNum}`, { method: 'PATCH', body: JSON.stringify(data) });
  },
  updateTableStatus: (id, statusData, currentOrder = '') => {
    let payload = {};
    if (typeof statusData === 'object' && statusData !== null) {
      payload = statusData;
    } else {
      payload = { status: String(statusData || 'Available'), currentOrder };
    }
    const cleanId = encodeURIComponent(String(id || '').replace(/^#/i, '').trim());
    return request(`/tables/${cleanId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },
  clearTable: (id) => request(`/tables/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'Available', currentOrder: '' })
  }),

  // Reservations API
  getReservations: () => request('/reservations'),
  createReservation: (data) => request('/reservations', { method: 'POST', body: JSON.stringify(data) }),

  // Staff API
  getStaff: (params) => {
    if (!params) return request('/staff');
    if (typeof params === 'string') return request(`/staff?role=${encodeURIComponent(params)}`);
    const searchParams = new URLSearchParams(params).toString();
    return request(`/staff?${searchParams}`);
  },
  createStaff: (data) => request('/staff', { method: 'POST', body: JSON.stringify(data) }),
  updateStaff: (id, data) => request(`/staff/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStaff: (id) => request(`/staff/${id}`, { method: 'DELETE' }),

  // Inventory API
  getInventory: () => request('/inventory'),
  createInventory: (data) => request('/inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateInventory: (id, data) => request(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteInventory: (id) => request(`/inventory/${id}`, { method: 'DELETE' }),

  // Coupons API
  getCoupons: () => request('/coupons'),
  validateCoupon: async (code, subtotal) => {
    try {
      return await request('/coupons/validate', { method: 'POST', body: JSON.stringify({ code, subtotal }) });
    } catch (err) {
      if (err.message && (err.message.includes('404') || err.message.includes('Not Found'))) {
        // Fallback: fetch coupons list from GET /coupons and validate locally!
        const allCoupons = await request('/coupons').catch(() => []);
        let localSaved = [];
        try {
          const raw = localStorage.getItem('flavora_coupons');
          if (raw) localSaved = JSON.parse(raw);
        } catch (e) {}

        const combined = [...(Array.isArray(allCoupons) ? allCoupons : []), ...(Array.isArray(localSaved) ? localSaved : [])];
        const cleanCode = String(code).trim().toUpperCase();
        const found = combined.find(c => c && String(c.code || '').trim().toUpperCase() === cleanCode);

        if (!found) {
          return { valid: false, message: 'Invalid or expired coupon' };
        }

        const isInactive = found.isActive === false || found.status === 'Inactive' || found.status === 'INACTIVE';
        if (isInactive) {
          return { valid: false, message: 'Coupon is currently inactive' };
        }

        // Check validity date if configured
        if (found.validTill && found.validTill !== 'Never') {
          const expiry = new Date(found.validTill);
          if (!isNaN(expiry.getTime()) && new Date() > expiry) {
            return { valid: false, message: 'Coupon has expired' };
          }
        }
        if (found.expiryDate && new Date() > new Date(found.expiryDate)) {
          return { valid: false, message: 'Coupon has expired' };
        }

        const orderTotal = Number(subtotal || 0);
        const minOrderVal = Number(found.minOrder || found.minOrderAmount || 0);
        if (minOrderVal > 0 && orderTotal < minOrderVal) {
          return { valid: false, message: `Coupon is valid only for orders above ₹${minOrderVal}.` };
        }

        let discountAmount = 0;
        const discountVal = Number(found.discount || found.discountValue || 0);
        const discountType = String(found.discountType || (discountVal <= 100 ? 'PERCENTAGE' : 'FIXED')).toUpperCase();

        if (discountType === 'PERCENTAGE' || discountType === 'PERCENT') {
          discountAmount = Math.round((orderTotal * discountVal) / 100);
          const maxCap = Number(found.maxDiscount || found.maxDiscountLimit || 0);
          if (maxCap > 0 && discountAmount > maxCap) {
            discountAmount = maxCap;
          }
        } else {
          discountAmount = Math.min(discountVal, orderTotal);
        }

        const finalAmount = Math.max(0, orderTotal - discountAmount);

        return {
          valid: true,
          code: found.code,
          discountType,
          discountVal,
          discountAmount,
          finalAmount,
          message: `✓ Coupon ${found.code} applied successfully!`
        };
      }
      throw err;
    }
  },
  createCoupon: (data) => request('/coupons', { method: 'POST', body: JSON.stringify(data) }),
  updateCoupon: (id, data) => request(`/coupons/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCoupon: (id) => request(`/coupons/${id}`, { method: 'DELETE' }),

  // Settings API
  getSettings: () => request('/settings'),
  updateSettings: (data) => request('/settings', { method: 'PUT', body: JSON.stringify(data) }),

  // Upload API (Cloudinary multipart upload)
  uploadImage: async (fileOrDataUrl) => {
    const formData = new FormData();
    if (fileOrDataUrl instanceof File || fileOrDataUrl instanceof Blob) {
      formData.append('file', fileOrDataUrl);
    } else if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const resp = await fetch(fileOrDataUrl);
      const blob = await resp.blob();
      formData.append('file', blob, 'upload.png');
    } else {
      throw new Error('Only image File/Blob uploads are supported');
    }
    return request('/upload', {
      method: 'POST',
      body: formData
    });
  },

  // Table QR & Management API
  getTables: () => request('/tables'),
  verifyTableQr: (tableNum, qrToken) => request(`/tables/verify-qr?table=${encodeURIComponent(tableNum || '')}&qrToken=${encodeURIComponent(qrToken || '')}`),
  generateTableQr: (tableNum, targetUrl) => request('/tables/generate-qr', {
    method: 'POST',
    body: JSON.stringify({ tableNum, targetUrl })
  }),
  updateTableStatusByNum: (tableNum, data) => {
    const payload = typeof data === 'object' && data !== null ? data : { status: String(data || 'Available') };
    const cleanNum = encodeURIComponent(String(tableNum || '').replace(/^#/i, '').trim());
    return request(`/tables/number/${cleanNum}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },
  updateTableByNumber: (tableNum, data) => {
    const payload = typeof data === 'object' && data !== null ? data : { status: String(data || 'Available') };
    const cleanNum = encodeURIComponent(String(tableNum || '').replace(/^#/i, '').trim());
    return request(`/tables/number/${cleanNum}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },
  createTable: (tableData) => request('/tables', {
    method: 'POST',
    body: JSON.stringify(tableData)
  }),
  deleteTable: (tableId) => request(`/tables/${tableId}`, {
    method: 'DELETE'
  }),

  // Reports & Analytics API
  getReportAnalytics: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/reports/analytics${query ? `?${query}` : ''}`);
  },
  getReportBranches: () => request('/reports/branches'),

  // Payments & Settlements API
  getPaymentsSummary: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/admin/payments/summary${query ? `?${query}` : ''}`);
  },
  updateRefundStatus: (id, action) => request(`/admin/payments/refunds/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ action })
  }),
  getPaymentGateways: () => request('/admin/payments/gateways'),
  updatePaymentGateway: (gatewayId, data) => request(`/admin/payments/gateways/${gatewayId}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  testPaymentGateway: (gatewayId) => request(`/admin/payments/gateways/${gatewayId}/test`, {
    method: 'POST'
  }),

  // Receptionist & Host Dashboard API
  getReceptionistKPIs: () => request('/receptionist/kpis'),
  getFloorPlan: () => request('/receptionist/floor-plan'),
  getActiveTableSession: (tableNum) => request(`/receptionist/active-session/${encodeURIComponent(tableNum)}`),
  seatWalkIn: (data) => request('/receptionist/walk-ins/seat', { method: 'POST', body: JSON.stringify(data) }),
  mergeTables: (primaryTableNum, secondaryTableNums) => request('/receptionist/tables/merge', { method: 'POST', body: JSON.stringify({ primaryTableNum, secondaryTableNums }) }),
  splitTables: (tableNum) => request('/receptionist/tables/split', { method: 'POST', body: JSON.stringify({ tableNum }) }),
  transferTable: (fromTableNum, toTableNum) => request('/receptionist/tables/transfer', { method: 'POST', body: JSON.stringify({ fromTableNum, toTableNum }) }),
  vacateTable: (tableNum) => request('/receptionist/tables/vacate', { method: 'POST', body: JSON.stringify({ tableNum }) }),
  getWaitlist: () => request('/receptionist/waitlist'),
  createWaitlistToken: (data) => request('/receptionist/waitlist', { method: 'POST', body: JSON.stringify(data) }),
  callWaitlistToken: (id) => request(`/receptionist/waitlist/${id}/call`, { method: 'POST' }),
  seatWaitlistToken: (id, tableNum, mergedTableNums = []) => request(`/receptionist/waitlist/${id}/seat`, { method: 'POST', body: JSON.stringify({ tableNum, mergedTableNums }) }),
  updateWaitlistStatus: (id, status) => request(`/receptionist/waitlist/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getReceptionistReservations: () => request('/receptionist/reservations'),
  createReceptionistReservation: (data) => request('/receptionist/reservations', { method: 'POST', body: JSON.stringify(data) }),
  checkInReservation: (id, tableNo) => request(`/receptionist/reservations/${id}/check-in`, { method: 'POST', body: JSON.stringify({ tableNo }) }),
  updateReservationStatus: (id, status, tableNo) => request(`/receptionist/reservations/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, tableNo }) }),
  getGuests: (search = '') => request(`/receptionist/guests${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  updateGuestPreferences: (id, data) => request(`/receptionist/guests/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  sendReceptionistNotification: (data) => request('/receptionist/notifications/send', { method: 'POST', body: JSON.stringify(data) }),

  // Customer Module & Waiter Assistance API
  callWaiter: (table, requestType = 'Assistance', note = '') => request('/orders/call-waiter', {
    method: 'POST',
    body: JSON.stringify({ table, requestType, note })
  }),
  getAssistanceRequests: () => request('/orders/assistance'),
  updateAssistanceStatus: (id, status) => request(`/orders/assistance/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  }),
  requestOrderCancellation: (id, reason, itemIds = null) => request(`/orders/${id}/cancel-request`, {
    method: 'POST',
    body: JSON.stringify({
      reason,
      itemIds: Array.isArray(itemIds) ? itemIds : (itemIds ? [itemIds] : []),
      itemId: typeof itemIds === 'string' ? itemIds : null
    })
  }),
  submitFeedback: (feedbackData) => request('/feedback', {
    method: 'POST',
    body: JSON.stringify(feedbackData)
  }),
  getFeedback: () => request('/feedback'),
  getFeedbacks: () => request('/feedback'),
  getPublicReviews: () => request('/feedback/public'),
  toggleFeedbackLanding: (id, showOnLanding) => request(`/feedback/${encodeURIComponent(id)}/toggle-landing`, {
    method: 'PATCH',
    body: JSON.stringify({ showOnLanding })
  }),
  deleteFeedback: (id) => request(`/feedback/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  }),
  getGuestLoyalty: (phone) => request(`/receptionist/guests?search=${encodeURIComponent(phone || '')}`),
  redeemLoyaltyPoints: (phone, points) => Promise.resolve({ success: true, redeemed: points, discount: Math.round(points * 0.5) }),

  // Multi-Waiter & Multi-Chef Workload Management API
  assignTableWaiter: (tableId, waiterId, waiterName) => request(`/tables/${encodeURIComponent(tableId)}/assign-waiter`, {
    method: 'PUT',
    body: JSON.stringify({ waiterId, waiterName })
  }),
  claimChefOrder: (orderId, chefId, chefName) => request(`/orders/${encodeURIComponent(orderId)}/claim-chef`, {
    method: 'POST',
    body: JSON.stringify({ chefId, chefName })
  }),
  reassignChefOrder: (orderId, chefId, chefName) => request(`/orders/${encodeURIComponent(orderId)}/reassign-chef`, {
    method: 'POST',
    body: JSON.stringify({ chefId, chefName })
  }),
  getStaffWorkload: () => request('/staff/workload'),

  getStaff: (params = {}) => {
    if (typeof params === 'string') return request(`/staff?role=${encodeURIComponent(params)}`);
    const query = new URLSearchParams();
    if (params.role) query.append('role', params.role);
    if (params.includeAll) query.append('includeAll', params.includeAll);
    const qStr = query.toString();
    return request(`/staff${qStr ? `?${qStr}` : ''}`);
  },
  createStaff: (data) => request('/staff', { method: 'POST', body: JSON.stringify(data) }),
  updateStaff: (id, data) => request(`/staff/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStaff: (id) => request(`/staff/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  checkStaffPhone: (phone, excludeId = '') => request(`/staff/check-phone?phone=${encodeURIComponent(phone)}${excludeId ? `&excludeId=${encodeURIComponent(excludeId)}` : ''}`),

  // Staff Attendance & Availability Tracking API
  staffCheckIn: () => request('/staff-attendance/in', { method: 'POST' }),
  staffCheckOut: () => request('/staff-attendance/out', { method: 'POST' }),
  getStaffAvailabilityCurrent: () => request('/staff-attendance/current'),
  getStaffAttendanceHistory: (params = {}) => {
    const query = new URLSearchParams();
    if (params.date) query.append('date', params.date);
    if (params.role) query.append('role', params.role);
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    if (params.staffId) query.append('staffId', params.staffId);
    if (params.month) query.append('month', params.month);
    const qStr = query.toString();
    return request(`/staff-attendance/history${qStr ? `?${qStr}` : ''}`);
  },
  getMyStaffStatus: () => request('/staff-attendance/my-status'),

  // Account Deletion Request & Admin Approval API
  requestAccountDeletion: (reason) => request('/account-deletion/request', {
    method: 'POST',
    body: JSON.stringify({ reason })
  }),
  getMyDeletionStatus: () => request('/account-deletion/my-status'),
  getAccountDeletionRequests: () => request('/account-deletion'),
  reviewAccountDeletionRequest: (id, action, adminNote = '') => request(`/account-deletion/${encodeURIComponent(id)}/review`, {
    method: 'PATCH',
    body: JSON.stringify({ action, adminNote })
  })
};

