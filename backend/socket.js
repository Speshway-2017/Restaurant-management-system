const { Server } = require('socket.io');
const { verifyAuthToken } = require('./middleware/authMiddleware');

let io = null;

const isAllowedSocketOrigin = (origin) => {
  if (!origin) return true; // Mobile apps / non-browser clients
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;

  const isProductionOrigin = origin === 'https://restaurant.speshway.site' ||
    origin === 'http://restaurant.speshway.site' ||
    origin.endsWith('.speshway.site');
  const isLocalhost =
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin);
  return isProductionOrigin || isLocalhost;
};

const joinRoomsForUser = (socket, user) => {
  if (!user) return;
  const userId = user._id ? user._id.toString() : '';
  const roleLower = String(user.role || '').toLowerCase();
  const managerId = user.managerId
    ? user.managerId.toString()
    : (roleLower.includes('manager') ? userId : '');

  if (managerId) {
    socket.join(`manager_${managerId}`);
  }
  if (roleLower.includes('chef') && managerId) {
    socket.join(`chef_${managerId}`);
  }
  if (roleLower.includes('waiter') && userId) {
    socket.join(`waiter_${userId}`);
  }
  if (roleLower.includes('waiter') && managerId) {
    socket.join(`waiters_all_${managerId}`);
  }
  if (userId) {
    socket.join(`user_${userId}`);
    socket.join(`staff:${userId}`);
  }
};

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => {
        if (isAllowedSocketOrigin(origin)) {
          return callback(null, origin || true);
        }
        console.warn(`[Socket CORS] Origin rejected: ${origin}`);
        return callback(new Error('CORS not allowed by Socket.IO server'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: true
    },
    transports: ['polling', 'websocket'],
    allowEIO3: true,
    pingTimeout: 60000,
    pingInterval: 25000
  });

  // Require verified JWT & allowed Origin on every Socket.IO connection
  io.use(async (socket, next) => {
    try {
      const origin = socket.handshake.headers?.origin;
      if (!isAllowedSocketOrigin(origin)) {
        return next(new Error('Origin not allowed'));
      }
      const authHeader = socket.handshake.headers?.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const token = socket.handshake.auth?.token || bearerToken;
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const user = await verifyAuthToken(token);
      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Authentication failed'));
    }
  });

  console.log('[Socket] Socket.IO server initialized on path /socket.io');

  io.engine.on('connection_error', (err) => {
    console.warn('[Socket Engine Connection Error]:', err.req?.url, err.code, err.message);
  });

  io.on('connection', (socket) => {
    joinRoomsForUser(socket, socket.user);

    socket.on('disconnect', (reason) => {
      console.log(`[Socket] Disconnect: ID=${socket.id}, Reason=${reason}`);
    });

    socket.on('error', (err) => {
      console.error(`[Socket] Error on ID=${socket.id}:`, err);
    });

    // Re-join rooms strictly from verified socket.user (ignore client-supplied role/IDs)
    socket.on('join', () => {
      try {
        joinRoomsForUser(socket, socket.user);
      } catch (err) {
        console.warn('Socket join error:', err.message);
      }
    });
  });

  return io;
};

const getIO = () => {
  return io;
};

// Notification Dispatchers
const emitToRoleAndManager = (managerId, chefRoom, waiterRoom, event, payload) => {
  if (!io) return;
  // Always notify manager room
  if (managerId) {
    io.to(`manager_${managerId}`).emit(event, payload);
  } else {
    io.emit(event, payload);
  }
  // Notify chef room if provided
  if (chefRoom) {
    io.to(chefRoom).emit(event, payload);
  }
  // Notify waiter room if provided
  if (waiterRoom) {
    io.to(waiterRoom).emit(event, payload);
  }
  // Also broadcast the event globally for fallbacks
  io.emit(event, payload);
};

const notifyOrderStatusUpdated = (order, extraPayload = {}) => {
  if (!io || !order) return;
  const orderId = order.orderId || order._id || order.id;
  const status = extraPayload.status || order.status || 'Updated';
  const payload = {
    order,
    orderId: String(orderId),
    status,
    updatedAt: new Date(),
    table: order.table || order.tableNumber || '',
    ...extraPayload
  };
  console.log(`[Socket] Order status updated for #${orderId} -> ${status}`);
  console.log(`[Socket] Emitting orderStatusUpdated`, { orderId: String(orderId), status });
  io.emit('orderStatusUpdated', payload);
  io.emit('order_status_updated', payload);
  io.emit('order_updated', payload);
  if (order.table) {
    io.emit('table_updated', { table: order.table, status });
  }
};

const notifyOrderCreated = (order) => {
  if (!io || !order) return;
  console.log(`[Socket] Broadcasting new order #${order.orderId || order._id} for Table ${order.table || 'Table'}`);
  const managerId = order.managerId;
  const chefRoom = managerId ? `chef_${managerId}` : null;
  const payload = {
    order,
    orderId: order.orderId || order._id,
    status: order.status || 'Placed',
    message: `New order #${order.orderId || order._id} placed for ${order.table || 'Table'}`
  };
  emitToRoleAndManager(managerId, chefRoom, null, 'order_created', payload);
  io.emit('order_created', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyChefAccepted = (order) => {
  if (!io || !order) return;
  const managerId = order.managerId;
  const chefRoom = managerId ? `chef_${managerId}` : null;
  const payload = {
    order,
    orderId: order.orderId || order._id,
    chefId: order.chefId,
    chefName: order.chefName,
    status: order.status,
    message: `Order #${order.orderId || order._id} accepted by Chef ${order.chefName || ''}`
  };
  emitToRoleAndManager(managerId, chefRoom, null, 'chef_accepted', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyChefPreparing = (order) => {
  if (!io || !order) return;
  const managerId = order.managerId;
  const chefRoom = managerId ? `chef_${managerId}` : null;
  const payload = {
    order,
    orderId: order.orderId || order._id,
    chefId: order.chefId,
    chefName: order.chefName,
    status: order.status,
    message: `Order #${order.orderId || order._id} is being prepared by Chef ${order.chefName || ''}`
  };
  emitToRoleAndManager(managerId, chefRoom, null, 'chef_preparing', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyChefReady = (order) => {
  if (!io || !order) return;
  const managerId = order.managerId;
  const waiterId = order.waiterId;
  const waiterRoom = waiterId ? `waiter_${waiterId}` : null;

  const payload = {
    order,
    orderId: order.orderId || order._id,
    orderNumber: order.orderId || order._id,
    tableNumber: order.table || 'T-01',
    table: order.table || 'T-01',
    items: order.items || [],
    chefName: order.chefName || 'Kitchen Chef',
    chefId: order.chefId,
    status: order.status,
    readyStatus: true,
    message: `Order #${order.orderId || order._id} is ready for Table ${order.table || ''}`
  };

  if (waiterRoom) {
    io.to(waiterRoom).emit('chef_ready', payload);
    io.to(waiterRoom).emit('waiter_notification', {
      type: 'ORDER_READY',
      title: `🔔 Food Ready - Table ${order.table}`,
      message: `Order #${order.orderId} ready for Table ${order.table}`,
      orderId: order.orderId || order._id,
      table: order.table,
      chefName: order.chefName
    });
  }

  if (managerId) {
    io.to(`manager_${managerId}`).emit('chef_ready', payload);
  }
  io.emit('chef_ready', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyWaiterAccepted = (order) => {
  if (!io || !order) return;
  const managerId = order.managerId;
  const waiterId = order.waiterId;
  const waiterRoom = waiterId ? `waiter_${waiterId}` : null;
  const payload = {
    order,
    orderId: order.orderId || order._id,
    waiterId: order.waiterId,
    waiterName: order.waiterName,
    status: order.status,
    message: `Order #${order.orderId || order._id} accepted by Waiter ${order.waiterName || ''}`
  };
  emitToRoleAndManager(managerId, null, waiterRoom, 'waiter_accepted', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyWaiterServing = (order) => {
  if (!io || !order) return;
  const managerId = order.managerId;
  const waiterId = order.waiterId;
  const waiterRoom = waiterId ? `waiter_${waiterId}` : null;
  const payload = {
    order,
    orderId: order.orderId || order._id,
    waiterId: order.waiterId,
    waiterName: order.waiterName,
    status: order.status,
    message: `Order #${order.orderId || order._id} is being served to Table ${order.table || ''}`
  };
  emitToRoleAndManager(managerId, null, waiterRoom, 'waiter_serving', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyWaiterServed = (order) => {
  if (!io || !order) return;
  const managerId = order.managerId;
  const waiterId = order.waiterId;
  const waiterRoom = waiterId ? `waiter_${waiterId}` : null;
  const payload = {
    order,
    orderId: order.orderId || order._id,
    waiterId: order.waiterId,
    waiterName: order.waiterName,
    status: order.status,
    message: `Order #${order.orderId || order._id} served to Table ${order.table || ''}`
  };
  emitToRoleAndManager(managerId, null, waiterRoom, 'waiter_served', payload);
  notifyOrderStatusUpdated(order, payload);
};

const notifyReservationCreated = (reservation) => {
  if (!io || !reservation) return;
  io.emit('reservation_created', {
    reservation,
    message: `📅 New Reservation #${reservation.bookingId}: ${reservation.guestName} (${reservation.guests} guests) on ${reservation.date} at ${reservation.timeSlot}`
  });
};

const notifyTableUpdated = (table) => {
  if (!io || !table) return;
  const payload = {
    table,
    tableNumber: table.number || table.name,
    status: table.status,
    currentOrder: table.currentOrder,
    assignedWaiterId: table.assignedWaiterId,
    assignedWaiterName: table.assignedWaiterName
  };
  io.emit('table_updated', payload);
  io.emit('table_status_updated', payload);
};

const notifyWaiterAssigned = (data) => {
  if (!io || !data) return;
  io.emit('waiter_assignment_updated', data);
  io.emit('table_updated', data);
};

const notifyOrderItemCancelled = (data) => {
  if (!io || !data) return;
  io.emit('order_item_cancelled', data);
  io.emit('order_updated', data.order || data);
};

const notifyPaymentCreated = (payment) => {
  if (!io || !payment) return;
  const payload = {
    payment,
    orderId: payment.orderId,
    table: payment.table || payment.tableNumber,
    status: payment.status || 'PAID',
    amount: payment.totalAmount || payment.amount
  };
  io.emit('payment_created', payload);
  io.emit('payment_updated', payload);
};

const notifyPaymentUpdated = (payment) => {
  if (!io || !payment) return;
  io.emit('payment_updated', { payment });
};

const notifyAssistanceUpdated = (assistance) => {
  if (!io || !assistance) return;
  io.emit('assistance_updated', { assistance });
};

const notifyWaiterProfileUpdated = (user) => {
  if (!io || !user) return;
  io.emit('waiter_profile_updated', { user, userId: user._id || user.id });
};

const notifyBillGenerated = (order) => {
  if (!io || !order) return;
  const tableNum = order.table || order.tableNumber || 'T-01';
  const payload = {
    order,
    orderId: order.orderId || order._id || order.id,
    table: tableNum,
    status: 'Bill Generated',
    isBillGenerated: true,
    paymentStatus: 'Awaiting Payment',
    message: `🧾 Bill Generated for Table ${tableNum}! Tap to view and pay.`
  };
  io.emit('bill_generated', payload);
  io.emit('order_status_updated', payload);
  io.emit('order_updated', payload);
  io.emit('table_updated', { table: tableNum, status: 'Bill Generated' });
};

const emitDomainEvent = (event, payload = {}) => {
  if (!io || !event) return;
  io.emit(event, { ...payload, updatedAt: new Date() });
};

module.exports = {
  initSocket,
  getIO,
  emitDomainEvent,
  notifyOrderStatusUpdated,
  notifyOrderCreated,
  notifyChefAccepted,
  notifyChefPreparing,
  notifyChefReady,
  notifyWaiterAccepted,
  notifyWaiterServing,
  notifyWaiterServed,
  notifyReservationCreated,
  notifyTableUpdated,
  notifyWaiterAssigned,
  notifyOrderItemCancelled,
  notifyPaymentCreated,
  notifyPaymentUpdated,
  notifyAssistanceUpdated,
  notifyWaiterProfileUpdated,
  notifyBillGenerated
};
