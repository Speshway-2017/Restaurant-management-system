import { io } from 'socket.io-client';
import { getAuthToken } from './api';

let socket = null;

export const getSocket = () => {
  if (!socket) {
    let backendUrl;
    const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalhost) {
      // In local dev mode, use current window.location.origin (Vite dev proxy forwards /socket.io to backend)
      backendUrl = window.location.origin;
    } else if (import.meta.env?.VITE_SOCKET_URL && typeof import.meta.env.VITE_SOCKET_URL === 'string' && import.meta.env.VITE_SOCKET_URL.trim() !== '') {
      backendUrl = import.meta.env.VITE_SOCKET_URL.trim().replace(/\/+$/, '');
    } else if (import.meta.env?.VITE_API_URL && typeof import.meta.env.VITE_API_URL === 'string' && import.meta.env.VITE_API_URL.trim() !== '') {
      backendUrl = import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '').trim().replace(/\/+$/, '');
    } else {
      backendUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000';
    }

    console.log('[Socket] Connecting to:', backendUrl);

    socket = io(backendUrl, {
      path: '/socket.io',
      transports: ['polling', 'websocket'],
      withCredentials: true,
      auth: (cb) => {
        try {
          cb({ token: getAuthToken() || '' });
        } catch (e) {
          cb({ token: '' });
        }
      },
      reconnection: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 1000,
      timeout: 10000
    });

    socket.on('connect', () => {
      console.log('[Socket] Connected:', socket.id);
      // Backend derives rooms strictly from verified JWT
      if (getAuthToken()) {
        socket.emit('join');
      }
    });

    socket.on('connect_error', (err) => {
      console.warn('[Socket] Connection error:', err.message || err);
    });

    socket.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
    });

    socket.on('reconnect_attempt', (attempt) => {
      console.log('[Socket] Reconnecting: attempt', attempt);
    });
  }
  return socket;
};

export const joinSocketRooms = () => {
  if (!getAuthToken()) return;
  const s = getSocket();
  s.emit('join');
};

export const ORDER_SYNC_EVENTS = [
  'order_created',
  'order_updated',
  'order_status_updated',
  'orderStatusUpdated',
  'chef_accepted',
  'chef_preparing',
  'chef_ready',
  'waiter_accepted',
  'waiter_serving',
  'waiter_served',
  'order_item_cancelled',
  'bill_generated'
];

export const TABLE_SYNC_EVENTS = [
  'table_updated',
  'table_status_updated',
  'table_session_updated',
  'waiter_assignment_updated',
  'reservation_created',
  'reservation_updated'
];

export const STAFF_SYNC_EVENTS = [
  'staff_updated',
  'staffAvailabilityUpdated',
  'staff_attendance_updated',
  'staffAttendanceUpdated',
  'waiter_profile_updated'
];

export const onSocketEvent = (event, callback) => {
  const s = getSocket();
  s.on(event, callback);
  return () => {
    s.off(event, callback);
  };
};

export const subscribeSocketEvents = (events = [], handler, debounceMs = 150) => {
  if (typeof handler !== 'function' || !Array.isArray(events) || events.length === 0) {
    return () => {};
  }
  let timer = null;
  const trigger = (payload) => {
    if (debounceMs <= 0) {
      handler(payload);
      return;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      handler(payload);
    }, debounceMs);
  };
  const unsubs = events.map((evt) => onSocketEvent(evt, trigger));
  return () => {
    if (timer) clearTimeout(timer);
    unsubs.forEach((unsub) => {
      if (typeof unsub === 'function') unsub();
    });
  };
};

export const disconnectSocket = () => {
  if (socket) {
    try {
      socket.disconnect();
    } catch (e) {}
    socket = null;
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('flavora_auth_token_updated', () => {
    if (socket) {
      try {
        socket.disconnect().connect();
      } catch (e) {}
    }
  });
  window.addEventListener('flavora_auth_cleared', () => {
    disconnectSocket();
  });
}

export default {
  getSocket,
  joinSocketRooms,
  onSocketEvent,
  subscribeSocketEvents,
  disconnectSocket,
  ORDER_SYNC_EVENTS,
  TABLE_SYNC_EVENTS,
  STAFF_SYNC_EVENTS
};
