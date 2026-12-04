const orderService = require('../services/orderService');
const AssistanceRequest = require('../models/AssistanceRequest');
const Order = require('../models/Order');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const {
  notifyOrderCreated,
  notifyChefAccepted,
  notifyChefPreparing,
  notifyChefReady,
  notifyWaiterAccepted,
  notifyWaiterServing,
  notifyWaiterServed,
  notifyAssistanceUpdated
} = require('../socket');

const getOrders = async (req, res) => {
  try {
    let query = {};
    let userRole = '';

    if (req.query.sessionToken !== undefined) {
      return errorResponse(res, 'sessionToken must be passed in X-Session-Token header, not query string', 400);
    }

    const headerSessionToken = req.headers['x-session-token'];
    if (req.user) {
      userRole = (req.user.role || '').toLowerCase();
      if (userRole.includes('manager')) {
        query.$or = [
          { managerId: req.user._id.toString() },
          { managerId: { $in: ['', null, undefined] } },
          { managerId: { $exists: false } }
        ];
      } else if (userRole.includes('waiter') || userRole.includes('chef') || userRole.includes('receptionist')) {
        const andConditions = [];
        if (req.user.managerId && !userRole.includes('chef') && !userRole.includes('waiter')) {
          andConditions.push({
            $or: [
              { managerId: req.user.managerId.toString() },
              { managerId: { $in: ['', null, undefined] } },
              { managerId: { $exists: false } }
            ]
          });
        }
        // Waiter sees their own orders, assigned-table orders, and unassigned floor QR orders
        if (userRole.includes('waiter')) {
          const Table = require('../models/Table');
          const assignedTables = await Table.find({
            assignedWaiterId: req.user._id.toString()
          }).select('number name').lean();
          const assignedTableVariants = new Set();
          for (const t of assignedTables) {
            [t.number, t.name].filter(Boolean).forEach((val) => {
              const raw = String(val).trim();
              assignedTableVariants.add(raw);
              const digits = raw.replace(/[^0-9]/g, '');
              if (digits) {
                const n = String(parseInt(digits, 10));
                const pad = n.padStart(2, '0');
                assignedTableVariants.add(n);
                assignedTableVariants.add(pad);
                assignedTableVariants.add(`T-${pad}`);
                assignedTableVariants.add(`Table ${pad}`);
                assignedTableVariants.add(`Table ${n}`);
              }
            });
          }
          const waiterOr = [
            { waiterId: req.user._id.toString() },
            { waiterId: { $in: ['', null] } },
            { waiterId: { $exists: false } }
          ];
          if (req.user.name && String(req.user.name).trim()) {
            const firstToken = String(req.user.name).trim().split(/\s+/).filter(t => t.toLowerCase() !== 'waiter')[0];
            if (firstToken && firstToken.length >= 3) {
              const esc = firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              waiterOr.push({ waiterName: { $regex: esc, $options: 'i' } });
            }
          }
          if (assignedTableVariants.size > 0) {
            waiterOr.push({ table: { $in: [...assignedTableVariants] } });
          }
          andConditions.push({ $or: waiterOr });
          query.status = { $nin: ['Completed', 'Cancelled', 'Expired'] };
        }
        if (andConditions.length === 1) {
          Object.assign(query, andConditions[0]);
        } else if (andConditions.length > 1) {
          query.$and = andConditions;
        }
        // Receptionist sees today's orders only
        if (userRole.includes('receptionist')) {
          const startOfToday = new Date();
          startOfToday.setHours(0, 0, 0, 0);
          query.createdAt = { $gte: startOfToday };
        }
      }
    } else if (headerSessionToken && typeof headerSessionToken === 'string' && headerSessionToken.trim()) {
      const TableSession = require('../models/TableSession');
      const { hashSessionToken } = require('../utils/sessionToken');
      const token = headerSessionToken.trim();
      const tokenHash = hashSessionToken(token);
      const session = await TableSession.findOne({
        sessionTokenHash: tokenHash,
        status: 'ACTIVE',
        expiresAt: { $gt: new Date() }
      }).lean();
      if (!session) {
        return errorResponse(res, 'Not authorized: invalid or expired table session', 401);
      }
      query.sessionId = session._id.toString();
    } else {
      return errorResponse(res, 'Not authorized: authentication or active table session required', 401);
    }

    let orders = await orderService.getOrders(query);

    // Kitchen/Chef does not receive customer contact details (phone)
    if (userRole.includes('chef') && Array.isArray(orders)) {
      orders = orders.map((o) => {
        const obj = typeof o.toObject === 'function' ? o.toObject() : { ...o };
        delete obj.phone;
        return obj;
      });
    }

    return successResponse(res, orders, 'Orders retrieved successfully');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const createOrder = async (req, res) => {
  try {
    const orderData = { ...req.body };
    // Never trust client-supplied identity, pricing, or payment/order status
    delete orderData.userId;
    delete orderData.managerId;
    delete orderData.status;
    delete orderData.payment;
    delete orderData.paymentStatus;
    delete orderData.total;
    delete orderData.subtotal;
    delete orderData.grandTotal;
    delete orderData.discountAmount;
    delete orderData.gstAmount;

    if (req.user) {
      orderData.userId = req.user._id.toString();
      const userRole = (req.user.role || '').toLowerCase();
      if (userRole.includes('manager')) {
        orderData.managerId = req.user._id.toString();
      } else if (req.user.managerId) {
        orderData.managerId = req.user.managerId.toString();
      }
    }
    const newOrder = await orderService.createOrder(orderData);
    try {
      notifyOrderCreated(newOrder);
    } catch (e) {
      console.warn('Socket emit on order created error:', e.message);
    }
    return successResponse(res, newOrder, 'Order created successfully', 201);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const updateData = { ...req.body };
    if (req.user) {
      const userRole = (req.user.role || '').toLowerCase();
      if (userRole.includes('chef')) {
        updateData.chefId = req.user._id.toString();
        updateData.chefName = req.user.name;
        updateData.claimedAt = new Date();
      } else if (userRole.includes('waiter')) {
        updateData.waiterId = req.user._id.toString();
        updateData.waiterName = req.user.name;
      }
    }
    const updated = await orderService.updateOrderStatus(req.params.id, req.body.status, updateData);

    try {
      const socket = require('../socket');
      const isBill = req.body.status === 'Bill Generated' || updated?.status === 'Bill Generated' || updated?.isBillGenerated;
      if (isBill) {
        socket.notifyBillGenerated(updated);
      } else {
        if (socket.notifyOrderStatusUpdated) {
          socket.notifyOrderStatusUpdated(updated, { status: req.body.status || updated?.status });
        }
      }
    } catch (sErr) {
      console.warn('Socket emission error in updateOrderStatus:', sErr.message);
    }

    return successResponse(res, updated, 'Order status updated');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const claimOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const orderRepo = require('../repositories/orderRepository');
    const doc = await orderRepo.findById(id);
    if (!doc) {
      return errorResponse(res, 'Order not found', 404);
    }
    if (req.user) {
      const userRole = (req.user.role || '').toLowerCase();
      if (userRole.includes('chef')) {
        doc.chefId = req.user._id.toString();
        doc.chefName = req.user.name;
        doc.claimedAt = new Date();
        if (doc.status === 'Placed') {
          doc.status = 'Preparing';
        }
      } else if (userRole.includes('waiter')) {
        doc.waiterId = req.user._id.toString();
        doc.waiterName = req.user.name;
      }
    }
    await doc.save();
    return successResponse(res, doc, 'Order claimed successfully');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const updateOrderItemStatus = async (req, res) => {
  try {
    const { itemIds, status } = req.body;
    const updated = await orderService.updateOrderItemStatus(req.params.id, itemIds, status || 'DELIVERED');
    return successResponse(res, updated, 'Order item status updated');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const clearAllOrders = async (req, res) => {
  try {
    if (req.body?.confirm !== 'DELETE_ALL_ORDERS') {
      return errorResponse(res, 'Explicit confirmation (confirm: "DELETE_ALL_ORDERS") is required', 400);
    }
    const TableModel = require('../models/Table');
    await Order.deleteMany({});
    await TableModel.updateMany({}, { status: 'Available', currentOrder: '', cleaningUntil: null });
    return successResponse(res, null, 'All orders deleted and tables reset to Available');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const callWaiter = async (req, res) => {
  try {
    const { table, requestType, note } = req.body;
    const cleanTable = table || 'T-01';
    const reqReason = requestType || 'Assistance';

    const newAssistance = await AssistanceRequest.create({
      table: cleanTable,
      requestType: reqReason,
      note: note || '',
      status: 'NEW',
      createdAt: new Date()
    });

    try {
      notifyAssistanceUpdated(newAssistance);
    } catch (e) {}

    return successResponse(res, newAssistance, `Service request sent to Waiter for Table ${cleanTable}`);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const getAssistanceRequests = async (req, res) => {
  try {
    const requests = await AssistanceRequest.find({}).sort({ createdAt: -1 });
    return successResponse(res, requests, 'Assistance requests retrieved successfully');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const updateAssistanceStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const updateData = { status };
    if (status === 'ACKNOWLEDGED') updateData.acknowledgedAt = new Date();
    if (status === 'RESOLVED') updateData.resolvedAt = new Date();

    const updated = await AssistanceRequest.findByIdAndUpdate(id, updateData, { new: true });
    if (updated) {
      try {
        notifyAssistanceUpdated(updated);
      } catch (e) {}
    }
    return successResponse(res, updated, `Assistance request updated to ${status}`);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const requestOrderCancellation = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason, itemId, itemIds } = req.body;

    const cleanId = String(id || '').replace(/^#/i, '').trim();
    const queryOr = [
      { orderId: id },
      { orderId: `#${cleanId}` },
      { orderId: cleanId }
    ];
    if (cleanId.match(/^[0-9a-fA-F]{24}$/)) {
      queryOr.push({ _id: cleanId });
    }

    const order = await Order.findOne({ $or: queryOr });

    if (!order) {
      return errorResponse(res, 'Order not found', 404);
    }

    const normalizeItem = (it) => {
      if (typeof it === 'string') {
        return { name: it, quantity: 1, price: 150, status: 'PLACED' };
      }
      if (it && typeof it.toObject === 'function') {
        return it.toObject();
      }
      return { ...(it || {}) };
    };

    // Requirement 4: Reject cancellation if order is fully served, paid, or completed
    const activeItems = (order.items || []).map(normalizeItem).filter(it => it.status !== 'CANCELLED' && !it.isCancelled);
    const isAllServed = activeItems.length > 0 && activeItems.every(it => it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED');
    const isOrderServedOrCompleted = 
      ['Served', 'Completed', 'Cancelled', 'Paid'].includes(order.status) ||
      ['Paid', 'Completed'].includes(order.paymentStatus) ||
      order.waiterStatus === 'SERVED' ||
      isAllServed ||
      activeItems.length === 0;

    if (isOrderServedOrCompleted) {
      return errorResponse(res, 'Cannot cancel items on an order that is already fully served, paid, or completed.', 400);
    }

    // If waiter requests cancellation, auto-accept order if not already accepted
    if (req.user && req.user.role === 'Waiter') {
      const wStatus = String(order.waiterStatus || 'PENDING').toUpperCase();
      const isAccepted = wStatus === 'ACCEPTED' || wStatus === 'SERVING' || wStatus === 'SERVED';
      if (!isAccepted) {
        order.waiterStatus = 'ACCEPTED';
        if (req.user.name) order.waiterName = req.user.name;
        if (req.user._id || req.user.id) order.waiterId = String(req.user._id || req.user.id);
      }
    }

    const cancelReason = reason || 'Customer changed mind';
    const targetItemIds = Array.isArray(req.body.itemsToCancel) && req.body.itemsToCancel.length > 0
      ? req.body.itemsToCancel.map(i => String(i).trim())
      : (Array.isArray(itemIds) && itemIds.length > 0
          ? itemIds.map(i => String(i).trim())
          : (itemId ? [String(itemId).trim()] : []));

    let cancelledDishNames = [];

    if (targetItemIds.length > 0) {
      // Validate each target item: cannot cancel ready, served/delivered, or already cancelled items
      const invalidItem = (order.items || []).map(normalizeItem).find((it, idx) => {
        const itemName = String(it.name || it.dishId || '').trim();
        const itemIdStr = String(it._id || it.id || itemName).trim();
        const isMatch = targetItemIds.some(target => {
          const cleanTarget = String(target || '').trim().toLowerCase();
          if (!cleanTarget) return false;
          return cleanTarget === itemIdStr.toLowerCase() ||
                 cleanTarget === itemName.toLowerCase() ||
                 cleanTarget === String(idx) ||
                 cleanTarget === `item-${idx}`;
        });
        if (!isMatch) return false;
        
        const isReady = Boolean(it.isReady || it.status === 'READY' || it.status === 'READY_FOR_PASS');
        const isServed = Boolean(it.isDelivered || it.status === 'DELIVERED' || it.status === 'SERVED');
        const isCancelled = Boolean(it.isCancelled || it.status === 'CANCELLED');
        return isReady || isServed || isCancelled;
      });

      if (invalidItem) {
        if (invalidItem.status === 'CANCELLED' || invalidItem.isCancelled) {
          return errorResponse(res, `Dish "${invalidItem.name || 'Selected'}" is already cancelled.`, 400);
        }
        return errorResponse(res, `Dish "${invalidItem.name || 'Selected'}" is already ready or served and cannot be cancelled.`, 400);
      }

      // Mark target pending items as CANCELLED
      order.items = (order.items || []).map((it, idx) => {
        const itObj = normalizeItem(it);
        const itemName = String(itObj.name || itObj.dishId || 'Dish').trim();
        const itemIdStr = String(itObj._id || itObj.id || itemName).trim();
        const isMatch = targetItemIds.some(target => {
          const cleanTarget = String(target || '').trim().toLowerCase();
          if (!cleanTarget) return false;
          return cleanTarget === itemIdStr.toLowerCase() ||
                 cleanTarget === itemName.toLowerCase() ||
                 cleanTarget === String(idx) ||
                 cleanTarget === `item-${idx}`;
        });

        if (isMatch) {
          if (!cancelledDishNames.includes(itemName)) {
            cancelledDishNames.push(itemName);
          }
          return {
            ...itObj,
            status: 'CANCELLED',
            isCancelled: true,
            cancellationReason: cancelReason,
            isReady: false,
            isDelivered: false
          };
        }
        return itObj;
      });

      if (cancelledDishNames.length === 0) {
        return errorResponse(res, 'No eligible non-served, non-cancelled items were found for cancellation.', 400);
      }

      order.markModified('items');

      if (cancelledDishNames.length > 0) {
        const cancelNoteStr = `Cancelled dishes: ${cancelledDishNames.join(', ')} (${cancelReason})`;
        let existingNotes = String(order.notes || '').trim();
        if (existingNotes.includes('Cancelled dishes:')) {
          existingNotes = existingNotes.replace(/Cancelled dishes:[^|]*/gi, cancelNoteStr);
        } else {
          existingNotes = existingNotes ? `${existingNotes} | ${cancelNoteStr}` : cancelNoteStr;
        }
        order.notes = existingNotes;
      }

      // Recalculate order total excluding cancelled items
      const remainingActiveItems = order.items.filter(i => i.status !== 'CANCELLED' && !i.isCancelled);
      const newSubtotal = remainingActiveItems.reduce((sum, i) => sum + (Number(i.price || 0) * Number(i.quantity || 1)), 0);
      order.total = newSubtotal;
      order.subtotal = newSubtotal;
      if (order.originalTotal !== undefined) order.originalTotal = newSubtotal;
      order.amountAfterDiscount = Math.max(0, newSubtotal - (order.discountAmount || 0));
      order.finalAmount = Math.max(0, order.amountAfterDiscount + (order.gstAmount || 0));

      if (remainingActiveItems.length === 0) {
        order.status = 'Cancelled';
        order.total = 0;
        order.finalAmount = 0;
        order.subtotal = 0;
      }

      order.cancellationReason = cancelReason;
      order.cancellationRequestedAt = new Date();
    } else {
      // Cancel whole order
      const hasDeliveredOrReady = Array.isArray(order.items) && order.items.map(normalizeItem).some(i => i.isDelivered || i.isReady || i.status === 'DELIVERED' || i.status === 'SERVED' || i.status === 'READY');
      if (hasDeliveredOrReady) {
        return errorResponse(res, 'Order cannot be cancelled because some dishes are ready or served.', 400);
      }

      order.status = 'Cancelled';
      order.cancellationReason = cancelReason;
      order.cancellationRequestedAt = new Date();
    }

    await order.save();
    try {
      const socket = require('../socket');
      if (socket.notifyOrderItemCancelled) {
        socket.notifyOrderItemCancelled({
          order,
          orderId: order.orderId || order._id,
          cancelledItems: cancelledDishNames,
          reason: cancelReason
        });
      }
    } catch (sErr) {}
    return successResponse(res, order, `Cancellation request submitted successfully`);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const chefAcceptOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!req.user) {
      return errorResponse(res, 'Authentication required to accept order', 401);
    }
    const cleanId = String(id || '').replace(/^#/i, '').trim();
    const queryOr = [
      { orderId: id },
      { orderId: `#${cleanId}` },
      { orderId: cleanId }
    ];
    if (cleanId.match(/^[0-9a-fA-F]{24}$/)) {
      queryOr.push({ _id: cleanId });
    }

    // Atomic claim with race-condition protection
    const updated = await Order.findOneAndUpdate(
      {
        $and: [
          { $or: queryOr },
          {
            $or: [
              { chefStatus: 'NEW' },
              { chefStatus: { $exists: false } },
              { chefId: null },
              { chefId: '' }
            ]
          }
        ]
      },
      {
        $set: {
          chefId: req.user._id.toString(),
          chefName: req.user.name,
          chefStatus: 'ACCEPTED',
          status: 'Confirmed',
          chefAcceptedAt: new Date(),
          claimedAt: new Date()
        }
      },
      { new: true }
    );

    if (!updated) {
      // Check if order exists to distinguish 404 from 409 Conflict
      const existing = await Order.findOne({ $or: queryOr });
      if (!existing) {
        return errorResponse(res, 'Order not found', 404);
      }
      return res.status(409).json({
        success: false,
        message: `Order #${existing.orderId || id} has already been accepted by Chef ${existing.chefName || 'another chef'}.`,
        order: existing
      });
    }

    try {
      notifyChefAccepted(updated);
    } catch (e) {
      console.warn('Socket emit error on chef accept:', e.message);
    }
    return successResponse(res, updated, 'Order accepted by chef');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const chefUpdateStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!req.user) {
      return errorResponse(res, 'Authentication required', 401);
    }

    const cleanId = String(id || '').replace(/^#/i, '').trim();
    const queryOr = [
      { orderId: id },
      { orderId: `#${cleanId}` },
      { orderId: cleanId }
    ];
    if (cleanId.match(/^[0-9a-fA-F]{24}$/)) {
      queryOr.push({ _id: cleanId });
    }

    const order = await Order.findOne({ $or: queryOr });
    if (!order) {
      return errorResponse(res, 'Order not found', 404);
    }

    const targetStatus = String(status || '').toUpperCase();
    if (!['PREPARING', 'READY'].includes(targetStatus)) {
      return errorResponse(res, 'Invalid chef status. Allowed values: PREPARING, READY', 400);
    }

    // Ownership check: If order has a chefId and user is chef, ensure they match
    const userRole = (req.user.role || '').toLowerCase();
    if (userRole.includes('chef') && order.chefId && order.chefId !== req.user._id.toString()) {
      return errorResponse(res, `This order is claimed by Chef ${order.chefName || 'another chef'}.`, 403);
    }

    if (!order.chefId) {
      order.chefId = req.user._id.toString();
      order.chefName = req.user.name;
    }

    if (targetStatus === 'PREPARING') {
      order.chefStatus = 'PREPARING';
      order.status = 'Preparing';
      order.chefPreparingAt = new Date();
      if (Array.isArray(order.items)) {
        order.items = order.items.map(it => {
          if (it.status === 'CANCELLED' || it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED') return it;
          return { ...it, status: 'PREPARING' };
        });
      }
      await order.save();
      try {
        notifyChefPreparing(order);
      } catch (e) {
        console.warn('Socket emit error on chef preparing:', e.message);
      }
    } else if (targetStatus === 'READY') {
      order.chefStatus = 'READY';
      order.chefReadyAt = new Date();
      if (Array.isArray(req.body.items) && req.body.items.length > 0) {
        order.items = req.body.items.map((it, idx) => {
          const orig = (order.items && order.items[idx]) || {};
          const isDel = Boolean(it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED' || orig.isDelivered);
          const isExplicitlyPreparing = it.status === 'PREPARING' || it.status === 'PLACED' || it.status === 'COOKING';
          const isRdy = !isDel && !isExplicitlyPreparing && Boolean(it.isReady || it.status === 'READY');
          return {
            id: String(it.id || it._id || orig.id || `item-${idx}`),
            name: it.name || orig.name || 'Dish Item',
            price: Number(it.price || orig.price || 0),
            quantity: Number(it.quantity || orig.quantity || 1),
            status: isDel ? 'DELIVERED' : (isRdy ? 'READY' : (it.status === 'CANCELLED' ? 'CANCELLED' : 'PREPARING')),
            isReady: isRdy,
            isDelivered: isDel
          };
        });
      } else if (Array.isArray(order.items)) {
        order.items = order.items.map(it => {
          if (it.status === 'CANCELLED' || it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED') return it;
          const isRdy = Boolean(it.isReady || it.status === 'READY');
          return {
            ...it,
            status: isRdy ? 'READY' : 'PREPARING',
            isReady: isRdy
          };
        });
      }
      
      const activeItems = (order.items || []).filter(it => it.status !== 'CANCELLED');
      const allActiveReadyOrDelivered = activeItems.length > 0 && activeItems.every(it => it.isReady || it.status === 'READY' || it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED');
      if (allActiveReadyOrDelivered) {
        order.status = 'Ready';
      } else {
        order.status = 'Preparing';
      }
      
      await order.save();
      try {
        notifyChefReady(order);
      } catch (e) {
        console.warn('Socket emit error on chef ready:', e.message);
      }
    }

    return successResponse(res, order, `Chef status updated to ${targetStatus}`);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const waiterAcceptOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const cleanId = String(id || '').replace(/^#/i, '').trim();
    const queryOr = [
      { orderId: id },
      { orderId: `#${cleanId}` },
      { orderId: cleanId }
    ];
    if (cleanId.match(/^[0-9a-fA-F]{24}$/)) {
      queryOr.push({ _id: cleanId });
    }

    const order = await Order.findOne({ $or: queryOr });
    if (!order) {
      return errorResponse(res, 'Order not found', 404);
    }

    if (order.waiterStatus === 'SERVED') {
      return errorResponse(res, 'Order has already been served.', 400);
    }

    const waiterIdVal = req.user._id.toString();
    const waiterNameVal = req.user.name || 'Waiter';

    order.waiterId = waiterIdVal;
    order.waiterName = waiterNameVal;
    order.waiterStatus = 'ACCEPTED';
    if (order.status === 'Placed' || order.status === 'NEW' || order.status === 'Pending') {
      order.status = 'Accepted';
    }
    order.waiterAcceptedAt = new Date();
    await order.save();

    try {
      notifyWaiterAccepted(order);
    } catch (e) {
      console.warn('Socket emit error on waiter accept:', e.message);
    }
    return successResponse(res, order, 'Order accepted for service by Waiter');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const waiterUpdateStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!req.user) {
      return errorResponse(res, 'Authentication required', 401);
    }

    const cleanId = String(id || '').replace(/^#/i, '').trim();
    const queryOr = [
      { orderId: id },
      { orderId: `#${cleanId}` },
      { orderId: cleanId }
    ];
    if (cleanId.match(/^[0-9a-fA-F]{24}$/)) {
      queryOr.push({ _id: cleanId });
    }

    const order = await Order.findOne({ $or: queryOr });
    if (!order) {
      return errorResponse(res, 'Order not found', 404);
    }

    const targetStatus = String(status || '').toUpperCase();
    if (targetStatus.includes('BILL')) {
      const updated = await orderService.updateOrderStatus(order._id || id, 'Bill Generated', {
        status: 'Bill Generated',
        payment: 'Awaiting Payment',
        paymentStatus: 'Awaiting Payment',
        ...req.body
      });
      try {
        const socket = require('../socket');
        socket.notifyBillGenerated(updated);
      } catch (sErr) {}
      return successResponse(res, updated, 'Bill generated successfully for table');
    }

    if (!['SERVING', 'SERVED'].includes(targetStatus)) {
      return errorResponse(res, 'Invalid waiter status. Allowed values: SERVING, SERVED, Bill Generated', 400);
    }

    if (targetStatus === 'SERVING') {
      order.waiterStatus = 'SERVING';
      order.waiterServingAt = new Date();
      if (!order.waiterId) {
        order.waiterId = req.user._id.toString();
        order.waiterName = req.user.name;
      }
      await order.save();
      try {
        notifyWaiterServing(order);
      } catch (e) {
        console.warn('Socket emit error on waiter serving:', e.message);
      }
    } else if (targetStatus === 'SERVED') {
      if (!order.waiterId) {
        order.waiterId = req.user._id.toString();
        order.waiterName = req.user.name;
      }
      const activeItems = (order.items || []).filter(it => it.status !== 'CANCELLED');
      const isAllServed = activeItems.length > 0 && activeItems.every(it => it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED');

      if (isAllServed) {
        order.waiterStatus = 'SERVED';
        order.status = 'Served';
        order.waiterServedAt = new Date();
      } else {
        order.waiterStatus = 'SERVING';
        if (activeItems.some(it => it.isDelivered || it.status === 'SERVED' || it.status === 'DELIVERED')) {
          order.status = 'PARTIALLY DELIVERED';
        }
        order.waiterServingAt = new Date();
      }
      await order.save();
      try {
        notifyWaiterServed(order);
      } catch (e) {
        console.warn('Socket emit error on waiter served:', e.message);
      }
    }

    return successResponse(res, order, `Waiter service status updated to ${targetStatus}`);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const confirmWaiterPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const waiterData = { ...req.body };
    if (req.user) {
      waiterData.waiterId = req.user._id ? req.user._id.toString() : '';
      waiterData.waiterName = req.user.name || 'Waiter';
    }
    const updated = await orderService.confirmWaiterPayment(id, waiterData);

    try {
      const socket = require('../socket');
      if (socket.notifyOrderStatusUpdated) {
        socket.notifyOrderStatusUpdated(updated, {
          status: updated.status,
          paymentStatus: updated.paymentStatus,
          paymentMethod: updated.paymentMethod,
          waiterPaymentConfirmation: 'CONFIRMED',
          waiterPaymentConfirmedBy: updated.waiterPaymentConfirmedBy,
          waiterPaymentConfirmedAt: updated.waiterPaymentConfirmedAt
        });
      }
      if (socket.emitDomainEvent) {
        const payPayload = {
          orderId: updated.orderId || updated._id,
          table: updated.table,
          amount: updated.total || updated.totalAmount || 0,
          paymentMethod: updated.paymentMethod || 'Cash',
          paymentStatus: 'Paid',
          status: 'Completed'
        };
        socket.emitDomainEvent('payment_updated', payPayload);
        socket.emitDomainEvent('payment_created', payPayload);
      }
    } catch (sErr) {
      console.warn('Socket error in confirmWaiterPayment:', sErr.message);
    }

    return successResponse(res, updated, 'Waiter payment confirmation recorded successfully');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

module.exports = {
  getOrders,
  createOrder,
  updateOrderStatus,
  claimOrder,
  chefAcceptOrder,
  chefUpdateStatus,
  waiterAcceptOrder,
  waiterUpdateStatus,
  confirmWaiterPayment,
  updateOrderItemStatus,
  clearAllOrders,
  callWaiter,
  getAssistanceRequests,
  updateAssistanceStatus,
  requestOrderCancellation
};
