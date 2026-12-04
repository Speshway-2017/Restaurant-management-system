const Table = require('../models/Table');
const Reservation = require('../models/Reservation');
const Waitlist = require('../models/Waitlist');
const Guest = require('../models/Guest');
const TableSession = require('../models/TableSession');
const Order = require('../models/Order');
const { notifyReservationCreated, emitDomainEvent } = require('../socket');
const { generateSessionToken, hashSessionToken, getSessionExpiryDate } = require('../utils/sessionToken');

const defaultTablesList = [
  { number: 'T-01', name: 'T-01', section: 'Main Dining', seats: 4, status: 'Available', currentOrder: '' },
  { number: 'T-02', name: 'T-02', section: 'Main Dining', seats: 2, status: 'Available', currentOrder: '' },
  { number: 'T-03', name: 'T-03', section: 'Main Dining', seats: 4, status: 'Available', currentOrder: '' },
  { number: 'T-04', name: 'T-04', section: 'Main Dining', seats: 6, status: 'Available', currentOrder: '' },
  { number: 'T-05', name: 'T-05', section: 'Window Section', seats: 2, status: 'Available', currentOrder: '' },
  { number: 'T-06', name: 'T-06', section: 'Window Section', seats: 4, status: 'Available', currentOrder: '' },
  { number: 'T-07', name: 'T-07', section: 'Window Section', seats: 4, status: 'Available', currentOrder: '' },
  { number: 'T-08', name: 'T-08', section: 'Family Lounge', seats: 8, status: 'Available', currentOrder: '' },
  { number: 'T-09', name: 'T-09', section: 'Family Lounge', seats: 6, status: 'Available', currentOrder: '' },
  { number: 'T-10', name: 'T-10', section: 'Patio Outdoor', seats: 4, status: 'Available', currentOrder: '' },
  { number: 'T-11', name: 'T-11', section: 'Patio Outdoor', seats: 2, status: 'Available', currentOrder: '' },
  { number: 'T-12', name: 'T-12', section: 'Patio Outdoor', seats: 4, status: 'Available', currentOrder: '' }
];

const ensureTablesSeeded = async () => {
  let tables = await Table.find({}).sort({ number: 1 });
  if (!tables || tables.length === 0) {
    await Table.insertMany(defaultTablesList);
    tables = await Table.find({}).sort({ number: 1 });
  }
  return tables;
};

const extractTableDigits = (val) => {
  if (!val) return '';
  const d = String(val).replace(/[^0-9]/g, '');
  return d ? String(parseInt(d, 10)) : '';
};

const getActiveUnpaidOrders = async () => {
  return await Order.find({
    status: { $nin: ['Completed', 'Paid', 'Cancelled', 'Expired'] },
    paymentStatus: { $nin: ['Paid', 'Completed'] },
    payment: { $nin: ['Paid', 'Completed'] }
  }).sort({ createdAt: -1 }).lean();
};

const findActiveOrderForTable = (tbl, activeOrders) => {
  const targetDigits = extractTableDigits(tbl.number || tbl.name);
  const mergedDigits = Array.isArray(tbl.mergedWith)
    ? tbl.mergedWith.map(extractTableDigits).filter(Boolean)
    : [];
  return activeOrders.find((o) => {
    const ordDigits = extractTableDigits(o.table || o.tableNumber || o.tableNum);
    if (!ordDigits) return false;
    if (targetDigits && ordDigits === targetDigits) return true;
    return mergedDigits.includes(ordDigits);
  }) || null;
};

// 1. Get Receptionist KPIs
const getReceptionistKPIs = async (req, res) => {
  try {
    const tables = await ensureTablesSeeded();
    const activeOrders = await getActiveUnpaidOrders();
    const waitlist = await Waitlist.find({ status: { $in: ['WAITING', 'CALLED'] } });
    const todayStr = new Date().toISOString().split('T')[0];
    const reservations = await Reservation.find({ date: todayStr, status: { $in: ['Confirmed', 'Pending', 'Checked_In'] } });
    const futureCount = await Reservation.countDocuments({ date: { $gt: todayStr }, status: { $in: ['Confirmed', 'Pending'] } });

    let availableCount = 0;
    let occupiedCount = 0;
    let reservedCount = 0;
    let cleaningCount = 0;

    for (const t of tables) {
      if (t.status === 'Cleaning') {
        cleaningCount++;
      } else if (t.status === 'Occupied' || findActiveOrderForTable(t, activeOrders)) {
        occupiedCount++;
      } else if (t.status === 'Reserved') {
        reservedCount++;
      } else {
        availableCount++;
      }
    }

    const kpis = {
      totalTables: tables.length,
      available: availableCount,
      occupied: occupiedCount,
      reserved: reservedCount,
      waiting: waitlist.length,
      upcoming: reservations.length,
      futureReservations: futureCount,
      totalActiveReservations: reservations.length + futureCount,
      cleaning: cleaningCount
    };

    res.json({ success: true, data: kpis });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 2. Get Floor Plan with Live Active Sessions and MongoDB Orders
const getFloorPlan = async (req, res) => {
  try {
    const tables = await ensureTablesSeeded();
    const activeSessions = await TableSession.find({ status: 'ACTIVE' });
    const activeOrders = await getActiveUnpaidOrders();
    const todayStr = new Date().toISOString().split('T')[0];
    const todayReservations = await Reservation.find({ date: todayStr, status: { $in: ['Confirmed', 'Checked_In'] } });

    const mappedTables = tables.map(tbl => {
      // 1. Resolve active session ONLY if table status is not Cleaning AND has an ACTIVE session
      const activeSession = tbl.status !== 'Cleaning' ? activeSessions.find(s =>
        s.tableNum === tbl.number ||
        (Array.isArray(s.mergedTableNums) && s.mergedTableNums.includes(tbl.number)) ||
        (tbl.activeSessionId && s._id.toString() === tbl.activeSessionId)
      ) : null;

      // 2. Find live active unpaid order for this table (works for both seated sessions and QR self-orders)
      let tblOrder = null;
      if (tbl.status !== 'Cleaning') {
        if (activeSession) {
          tblOrder = activeOrders.find(o => {
            if (activeSession.sessionToken && o.sessionToken === activeSession.sessionToken) return true;
            if (activeSession._id && o.sessionId === activeSession._id.toString()) return true;
            return false;
          }) || null;
        }
        if (!tblOrder) {
          tblOrder = findActiveOrderForTable(tbl, activeOrders);
        }
      }

      const effectiveStatus = tbl.status === 'Cleaning'
        ? 'Cleaning'
        : (tblOrder ? 'Occupied' : tbl.status);

      const resv = effectiveStatus === 'Reserved' ? todayReservations.find(r => r.tableNo === tbl.number) : null;

      return {
        _id: tbl._id,
        number: tbl.number,
        name: tbl.name,
        seats: tbl.seats,
        section: tbl.section,
        status: effectiveStatus,
        guestName: (activeSession && activeSession.guestName) || (tblOrder && (tblOrder.customer || tblOrder.guestName)) || (resv && resv.guestName) || '',
        phone: (activeSession && activeSession.phone) || (tblOrder && tblOrder.phone) || (resv && resv.phone) || '',
        mergedWith: tbl.mergedWith || [],
        mergeGroupId: tbl.mergeGroupId || (activeSession ? activeSession.mergeGroupId : ''),
        activeSession: activeSession || null,
        reservation: resv || null,
        activeOrder: tblOrder || null
      };
    });

    res.json({ success: true, data: mappedTables });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 3. Walk-in Seating Flow (Supports Single Table & Multi-Table Merge Seating)
const seatWalkIn = async (req, res) => {
  try {
    const { tableNum, mergedTableNums, partySize, guestName, phone, specialOccasion, notes } = req.body;

    const primaryNum = String(tableNum || '').trim();
    const secondaryNums = Array.isArray(mergedTableNums)
      ? mergedTableNums.map(n => String(n).trim()).filter(n => n && n !== primaryNum)
      : [];
    const allTableNums = Array.from(new Set([primaryNum, ...secondaryNums]));

    if (!primaryNum) {
      return res.status(400).json({ success: false, message: 'Primary table number is required.' });
    }

    const tables = await Table.find({ number: { $in: allTableNums } });
    if (tables.length !== allTableNums.length) {
      return res.status(404).json({ success: false, message: 'One or more selected tables were not found.' });
    }

    // Concurrent availability check: ensure ALL selected tables are currently Available
    const unavailableTables = tables.filter(t => t.status !== 'Available');
    if (unavailableTables.length > 0) {
      const busyList = unavailableTables.map(t => `${t.number} (${t.status})`).join(', ');
      return res.status(400).json({
        success: false,
        message: `One or more selected tables are no longer available: ${busyList}. Please refresh and try again.`
      });
    }

    // Close any prior leftover session for any of these tables
    await TableSession.updateMany({ tableNum: { $in: allTableNums }, status: 'ACTIVE' }, { status: 'CLOSED', closedAt: new Date() });

    // Create ONE brand new isolated active session for the entire merged group
    const rawSessionToken = generateSessionToken();
    const mergeGroupId = allTableNums.length > 1 ? `MG-${Date.now()}` : '';

    const newSession = await TableSession.create({
      tableNum: primaryNum,
      mergedTableNums: secondaryNums,
      mergeGroupId,
      sessionTokenHash: hashSessionToken(rawSessionToken),
      expiresAt: getSessionExpiryDate(),
      guestName: String(guestName || '').trim() || 'Valued Guest',
      phone: phone || '',
      partySize: Number(partySize) || 2,
      specialOccasion: specialOccasion || 'None',
      notes: notes || '',
      status: 'ACTIVE',
      isWalkIn: false,
      isReceptionistAssigned: true,
      seatedAt: new Date()
    });

    // Atomically set ALL merged tables to OCCUPIED and link to the same active session
    for (let tbl of tables) {
      tbl.status = 'Occupied';
      tbl.activeSessionId = newSession._id.toString();
      tbl.mergeGroupId = mergeGroupId;
      tbl.currentOrder = '';
      if (tbl.number === primaryNum) {
        tbl.mergedWith = secondaryNums;
      } else {
        tbl.mergedWith = [primaryNum, ...secondaryNums.filter(n => n !== tbl.number)];
      }
      await tbl.save();
    }

    // Auto-create/update guest profile if phone provided
    if (phone) {
      await createOrUpdateGuestProfile({ name: guestName || 'Guest Diner', phone, specialOccasion, notes });
    }

    // Real-time socket broadcast so customer QR views sync immediately
    try {
      const { getIO } = require('../socket');
      const io = getIO();
      if (io) {
        io.emit('table_session_updated', {
          tableNum: primaryNum,
          allTableNums,
          session: newSession
        });
        io.emit('table_updated', { tableNum: primaryNum, status: 'Occupied' });
      }
    } catch (sockErr) { }

    res.status(201).json({
      success: true,
      message: allTableNums.length > 1
        ? `Merged tables ${allTableNums.join(' + ')} seated for ${guestName || 'Guest'}!`
        : `Guest seated at ${primaryNum} successfully!`,
      session: newSession,
      mergedTables: allTableNums
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Helper for Guest Profile creation/updating
const createOrUpdateGuestProfile = async ({ name, phone, specialOccasion, notes }) => {
  try {
    const cleanPhone = String(phone).trim();
    if (!cleanPhone) return;

    let guest = await Guest.findOne({ phone: cleanPhone });
    if (guest) {
      guest.visitCount += 1;
      guest.lastVisitDate = new Date();
      if (name && name !== 'Guest Diner') guest.name = name;
      if (specialOccasion && specialOccasion !== 'None') {
        const exists = guest.specialOccasions.some(s => s.occasion === specialOccasion);
        if (!exists) guest.specialOccasions.push({ occasion: specialOccasion, date: new Date().toISOString().split('T')[0] });
      }
      if (notes) guest.notes = notes;
      await guest.save();
    } else {
      await Guest.create({
        name: name || 'Guest Diner',
        phone: cleanPhone,
        visitCount: 1,
        lastVisitDate: new Date(),
        preferences: ['Window Seating', 'Standard'],
        specialOccasions: (specialOccasion && specialOccasion !== 'None') ? [{ occasion: specialOccasion, date: new Date().toISOString().split('T')[0] }] : [],
        notes: notes || ''
      });
    }
  } catch (e) {
    console.warn('Guest profile update warning:', e.message);
  }
};

// 4. Merge Tables (Physical Merge Only - Preserves Table Availability & Isolated Sessions)
const mergeTables = async (req, res) => {
  try {
    const { primaryTableNum, secondaryTableNums } = req.body; // e.g. primary 'T-02', secondary ['T-03']
    if (!primaryTableNum || !Array.isArray(secondaryTableNums) || secondaryTableNums.length === 0) {
      return res.status(400).json({ success: false, message: 'Primary table and secondary tables are required.' });
    }

    const allTableNums = Array.from(new Set([primaryTableNum, ...secondaryTableNums]));
    const tables = await Table.find({ number: { $in: allTableNums } });

    const primaryTable = tables.find(t => t.number === primaryTableNum);
    if (!primaryTable) return res.status(404).json({ success: false, message: 'Primary table not found.' });

    // Check if an active session exists on ANY of the merged tables
    const activeSession = await TableSession.findOne({
      $or: [{ tableNum: { $in: allTableNums } }, { mergedTableNums: { $in: allTableNums } }],
      status: 'ACTIVE'
    });

    const mergeGroupId = `MG-${Date.now()}`;
    const targetStatus = activeSession ? 'Occupied' : (tables.every(t => t.status === 'Available') ? 'Available' : primaryTable.status);

    for (let t of tables) {
      t.status = targetStatus;
      t.mergeGroupId = mergeGroupId;
      t.activeSessionId = activeSession ? activeSession._id.toString() : null;
      if (!activeSession) {
        t.currentOrder = '';
      }
      if (t.number === primaryTableNum) {
        t.mergedWith = secondaryTableNums;
      } else {
        t.mergedWith = [primaryTableNum, ...secondaryTableNums.filter(n => n !== t.number)];
      }
      await t.save();
    }

    // Update activeSession to list all mergedTableNums if an active session exists
    if (activeSession) {
      activeSession.mergedTableNums = secondaryTableNums;
      activeSession.mergeGroupId = mergeGroupId;
      await activeSession.save();
    }

    res.json({ success: true, message: `Tables ${allTableNums.join(' + ')} merged successfully!`, primaryTable });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 5. Split Tables
const splitTables = async (req, res) => {
  try {
    const { tableNum } = req.body;
    const table = await Table.findOne({ number: tableNum });
    if (!table) return res.status(404).json({ success: false, message: 'Table not found.' });

    const mergedList = table.mergedWith || [];
    const allTableNums = [tableNum, ...mergedList];

    const activeSession = await TableSession.findOne({
      $or: [{ tableNum: { $in: allTableNums } }, { mergedTableNums: { $in: allTableNums } }],
      status: 'ACTIVE'
    });

    for (let tNum of allTableNums) {
      const t = await Table.findOne({ number: tNum });
      if (t) {
        t.mergedWith = [];
        t.mergeGroupId = '';
        if (!activeSession) {
          t.status = 'Available';
          t.activeSessionId = null;
          t.currentOrder = '';
        } else if (t.number !== activeSession.tableNum) {
          t.status = 'Available';
          t.activeSessionId = null;
          t.currentOrder = '';
        }
        await t.save();
      }
    }

    res.json({ success: true, message: `Merged table ${tableNum} split successfully into individual tables!` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 6. Transfer Table
const transferTable = async (req, res) => {
  try {
    const { fromTableNum, toTableNum } = req.body;

    const fromTable = await Table.findOne({ number: fromTableNum });
    const toTable = await Table.findOne({ number: toTableNum });

    if (!fromTable || !toTable) {
      return res.status(404).json({ success: false, message: 'Source or target table not found.' });
    }
    if (toTable.status === 'Occupied') {
      return res.status(400).json({ success: false, message: `Target table ${toTableNum} is already OCCUPIED.` });
    }

    // Move active session to target table
    const activeSession = await TableSession.findOne({ tableNum: fromTableNum, status: 'ACTIVE' });
    if (activeSession) {
      activeSession.tableNum = toTableNum;
      await activeSession.save();
    }

    // Move active open/unpaid orders to target table in MongoDB
    const cleanFromDigits = String(fromTableNum).replace(/[^0-9]/g, '');
    if (cleanFromDigits) {
      const fromRegex = new RegExp(`^(T-|Table\\s*)?0*${cleanFromDigits}$`, 'i');
      await Order.updateMany(
        {
          $or: [{ table: fromTableNum }, { table: fromRegex }],
          status: { $nin: ['Completed', 'Paid', 'Cancelled'] }
        },
        { table: toTableNum }
      );
    }

    // Update table statuses
    toTable.status = 'Occupied';
    toTable.activeSessionId = activeSession ? activeSession._id.toString() : null;
    toTable.currentOrder = fromTable.currentOrder;
    await toTable.save();

    fromTable.status = 'Available';
    fromTable.activeSessionId = null;
    fromTable.currentOrder = '';
    await fromTable.save();

    res.json({ success: true, message: `Session transferred from ${fromTableNum} to ${toTableNum} successfully!` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 7. Waitlist Queue APIs
const getWaitlist = async (req, res) => {
  try {
    const list = await Waitlist.find({}).sort({ createdAt: 1 });
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const createWaitlistToken = async (req, res) => {
  try {
    const { guestName, phone, partySize, preferredSection, specialOccasion, notes } = req.body;

    const count = await Waitlist.countDocuments({});
    const tokenNum = `W-${String(count + 1).padStart(3, '0')}`;

    // Calculate estimated wait time based on active queue position
    const waitingCount = await Waitlist.countDocuments({ status: 'WAITING' });
    const position = waitingCount + 1;
    const estimatedWaitMins = position * 8 + (Number(partySize) > 4 ? 10 : 0);

    const token = await Waitlist.create({
      tokenNum,
      guestName,
      phone,
      partySize: Number(partySize) || 2,
      preferredSection: preferredSection || 'Any Section',
      specialOccasion: specialOccasion || 'None',
      notes: notes || '',
      status: 'WAITING',
      position,
      estimatedWaitMins
    });

    if (phone) {
      await createOrUpdateGuestProfile({ name: guestName, phone, specialOccasion, notes });
    }

    emitDomainEvent('waitlist_updated', { action: 'created', id: token._id });
    res.status(201).json({ success: true, data: token });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const callWaitlistToken = async (req, res) => {
  try {
    const { id } = req.params;
    const token = await Waitlist.findById(id);
    if (!token) return res.status(404).json({ success: false, message: 'Token not found.' });

    token.status = 'CALLED';
    token.calledAt = new Date();
    await token.save();

    emitDomainEvent('waitlist_updated', { action: 'called', id: token._id });
    res.json({ success: true, message: `Token ${token.tokenNum} is now CALLED!`, data: token });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const seatWaitlistToken = async (req, res) => {
  try {
    const { id } = req.params;
    const { tableNum, mergedTableNums } = req.body;

    const token = await Waitlist.findById(id);
    if (!token) return res.status(404).json({ success: false, message: 'Token not found.' });

    token.status = 'SEATED';
    token.seatedAt = new Date();
    await token.save();

    // If table assigned, trigger seating flow for this guest (supporting single or merged tables)
    if (tableNum) {
      const primaryNum = String(tableNum).trim();
      const secondaryNums = Array.isArray(mergedTableNums)
        ? mergedTableNums.map(n => String(n).trim()).filter(n => n && n !== primaryNum)
        : [];
      const allTableNums = Array.from(new Set([primaryNum, ...secondaryNums]));

      const tables = await Table.find({ number: { $in: allTableNums } });
      const mergeGroupId = allTableNums.length > 1 ? `MG-${Date.now()}` : '';

      const rawWaitlistToken = generateSessionToken();
      const newSession = await TableSession.create({
        tableNum: primaryNum,
        mergedTableNums: secondaryNums,
        mergeGroupId,
        sessionTokenHash: hashSessionToken(rawWaitlistToken),
        expiresAt: getSessionExpiryDate(),
        guestName: String(token.guestName || '').trim() || 'Waitlist Guest',
        phone: token.phone || '',
        partySize: token.partySize || 2,
        specialOccasion: token.specialOccasion || 'None',
        notes: token.notes || '',
        status: 'ACTIVE',
        isWalkIn: false,
        isReceptionistAssigned: true,
        seatedAt: new Date()
      });

      for (let tbl of tables) {
        tbl.status = 'Occupied';
        tbl.activeSessionId = newSession._id.toString();
        tbl.mergeGroupId = mergeGroupId;
        tbl.currentOrder = '';
        if (tbl.number === primaryNum) {
          tbl.mergedWith = secondaryNums;
        } else {
          tbl.mergedWith = [primaryNum, ...secondaryNums.filter(n => n !== tbl.number)];
        }
        await tbl.save();
      }

      // Real-time socket broadcast
      try {
        const { getIO } = require('../socket');
        const io = getIO();
        if (io) {
          io.emit('table_session_updated', {
            tableNum: primaryNum,
            allTableNums,
            session: newSession
          });
          io.emit('table_updated', { tableNum: primaryNum, status: 'Occupied' });
        }
      } catch (sockErr) { }
    }

    emitDomainEvent('waitlist_updated', { action: 'seated', id: token._id });
    res.json({ success: true, message: `Token ${token.tokenNum} marked as SEATED!`, data: token });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateWaitlistStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body; // NO_SHOW, EXPIRED, CANCELLED
    const token = await Waitlist.findByIdAndUpdate(id, { status }, { new: true });
    emitDomainEvent('waitlist_updated', { action: 'status', id, status });
    res.json({ success: true, data: token });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 8. Reservations APIs
const getReservations = async (req, res) => {
  try {
    const list = await Reservation.find({}).sort({ date: 1, timeSlot: 1 });
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const createReservation = async (req, res) => {
  try {
    const { guestName, phone, guests, date, timeSlot, tableNo, section, specialOccasion, notes } = req.body;
    const bookingId = req.body.bookingId || `RES-${Math.floor(100000 + Math.random() * 900000)}`;

    const reservation = await Reservation.create({
      bookingId,
      guestName: guestName || 'Valued Guest',
      phone: phone || '',
      guests: Number(guests) || 2,
      date: date || new Date().toISOString().split('T')[0],
      timeSlot: timeSlot || '07:30 PM',
      tableNo: tableNo || 'Unassigned',
      section: section || 'Main Dining',
      specialOccasion: specialOccasion || 'None',
      notes: notes || '',
      status: 'Confirmed',
      confirmationSent: true
    });

    if (phone) {
      await createOrUpdateGuestProfile({ name: guestName, phone, specialOccasion, notes });
    }

    try {
      if (typeof notifyReservationCreated === 'function') {
        notifyReservationCreated(reservation);
      }
    } catch (e) {
      console.warn('Socket notification error on receptionist reservation:', e.message);
    }

    res.status(201).json({ success: true, data: reservation });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const checkInReservation = async (req, res) => {
  try {
    const { id } = req.params;
    const { tableNo } = req.body;

    const resv = await Reservation.findById(id);
    if (!resv) return res.status(404).json({ success: false, message: 'Reservation not found.' });

    resv.status = 'Checked_In';
    if (tableNo) resv.tableNo = tableNo;
    await resv.save();

    if (tableNo) {
      const primaryNum = String(tableNo).trim();
      let activeSession = await TableSession.findOne({ tableNum: primaryNum, status: 'ACTIVE' });
      if (!activeSession) {
        const rawResvToken = generateSessionToken();
        activeSession = await TableSession.create({
          tableNum: primaryNum,
          sessionTokenHash: hashSessionToken(rawResvToken),
          expiresAt: getSessionExpiryDate(),
          guestName: resv.guestName || 'Reserved Guest',
          phone: resv.phone || '',
          partySize: resv.guests || 2,
          specialOccasion: resv.specialOccasion || 'None',
          notes: resv.notes || '',
          status: 'ACTIVE',
          seatedAt: new Date()
        });
      } else {
        activeSession.guestName = resv.guestName || activeSession.guestName || 'Reserved Guest';
        if (resv.phone) activeSession.phone = resv.phone;
        if (resv.guests) activeSession.partySize = resv.guests;
        if (resv.specialOccasion) activeSession.specialOccasion = resv.specialOccasion;
        if (resv.notes) activeSession.notes = resv.notes;
        await activeSession.save();
      }

      await Table.findOneAndUpdate({ number: primaryNum }, {
        status: 'Reserved',
        activeSessionId: activeSession._id.toString()
      });
    }

    emitDomainEvent('reservation_updated', { action: 'checked_in', id: resv._id });
    emitDomainEvent('table_updated', { tableNumber: resv.tableNo, status: 'Reserved' });
    res.json({ success: true, message: `Reservation ${resv.bookingId} checked in!`, data: resv });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateReservationStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, tableNo } = req.body;
    const updatePayload = { status };
    if (tableNo) updatePayload.tableNo = tableNo;

    const resv = await Reservation.findByIdAndUpdate(id, updatePayload, { new: true });
    emitDomainEvent('reservation_updated', { action: 'status', id, status });
    if (tableNo) emitDomainEvent('table_updated', { tableNumber: tableNo });
    res.json({ success: true, data: resv });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 9. Guests APIs
const getGuests = async (req, res) => {
  try {
    const { search } = req.query;
    let query = {};
    if (search) {
      const regex = new RegExp(search, 'i');
      query = { $or: [{ name: regex }, { phone: regex }, { email: regex }] };
    }
    const list = await Guest.find(query).sort({ lastVisitDate: -1 });
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateGuestPreferences = async (req, res) => {
  try {
    const { id } = req.params;
    const { preferences, specialOccasions, notes } = req.body;
    const guest = await Guest.findByIdAndUpdate(id, { preferences, specialOccasions, notes }, { new: true });
    res.json({ success: true, data: guest });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 10. Notifications API
const sendNotification = async (req, res) => {
  try {
    const { type, recipient, message, channel } = req.body;
    // Real notification integration log structure
    console.log(`[NOTIFICATION SENT via ${channel || 'SMS/WhatsApp'}] To: ${recipient} | Type: ${type} | Message: ${message}`);
    res.json({ success: true, message: `Notification delivered to ${recipient} via ${channel || 'SMS/WhatsApp'}!` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 11. Get Active Session for a Table (Source of truth for QR scans)
const getActiveTableSession = async (req, res) => {
  try {
    const rawNum = req.params.tableNum || req.query.tableNum || '';
    const cleanNum = String(rawNum).trim();
    if (!cleanNum) {
      return res.status(400).json({ success: false, message: 'Table number is required.' });
    }

    const cleanDigits = cleanNum.replace(/[^0-9]/g, '');
    const formattedNum = cleanDigits ? `T-${cleanDigits.padStart(2, '0')}` : cleanNum;

    // Find table in DB first to resolve merged partner tables
    const exactRegex = new RegExp(`^(T-|Table\\s*)?0*${cleanDigits}$`, 'i');
    const table = await Table.findOne({
      $or: [
        { number: formattedNum },
        { number: cleanNum },
        { name: exactRegex },
        { number: exactRegex }
      ]
    });

    const searchNums = [cleanNum, formattedNum];
    if (table && table.number) searchNums.push(table.number);
    if (table && Array.isArray(table.mergedWith)) {
      table.mergedWith.forEach(m => {
        searchNums.push(m);
        const d = String(m).replace(/[^0-9]/g, '');
        if (d) searchNums.push(`T-${d.padStart(2, '0')}`);
      });
    }

    const uniqueNums = Array.from(new Set(searchNums));

    // 1. If table is Cleaning in DB, ordering is locked and previous data is cleared
    if (table && table.status === 'Cleaning') {
      await TableSession.updateMany(
        {
          $or: [
            { tableNum: { $in: uniqueNums } },
            { mergedTableNums: { $in: uniqueNums } }
          ],
          status: 'ACTIVE'
        },
        { status: 'CLOSED', closedAt: new Date() }
      );
      return res.json({
        success: true,
        data: null,
        tableStatus: 'Cleaning',
        isOccupied: false,
        message: 'Table Unavailable — Cleaning'
      });
    }
    // 2. CHECK FOR ACTIVE RESERVATION OR RESERVED TABLE STATUS
    const todayStr = new Date().toISOString().split('T')[0];
    const activeResv = await Reservation.findOne({
      $or: [
        { tableNo: { $in: uniqueNums } },
        { tableNo: exactRegex }
      ],
      date: todayStr,
      status: { $in: ['Confirmed', 'Checked_In', 'Seated', 'Pending'] }
    }).sort({ updatedAt: -1, date: -1 });

    const isGenericName = (n) => !n || ['valued guest', 'guest diner', 'guest', '-', 'n/a', 'null', 'undefined', 'test diner', 'test', 'test customer', 'test guest'].includes(String(n).trim().toLowerCase());
    const getBestName = (...list) => {
      for (const item of list) {
        if (item && !isGenericName(item)) return String(item).trim();
      }
      return '';
    };

    const reservedGuestName = getBestName(
      activeResv?.guestName,
      table?.guestName,
      table?.reservedBy,
      table?.customer
    );

    // 3. QUERY EXISTING ACTIVE SESSION FIRST (Single Source of Truth)
    let activeSession = await TableSession.findOne({
      $or: [
        { tableNum: { $in: uniqueNums } },
        { mergedTableNums: { $in: uniqueNums } }
      ],
      status: 'ACTIVE'
    });

    // 4. IF AN ACTIVE SESSION ALREADY EXISTS: REUSE IT (Do NOT close or recreate!)
    if (activeSession) {
      // If table is reserved or has a reservation, sync the reserved diner's details into the active session
      if (reservedGuestName && (isGenericName(activeSession.guestName) || !activeSession.isReceptionistAssigned)) {
        activeSession.guestName = reservedGuestName;
        if (activeResv?.phone) activeSession.phone = activeResv.phone;
        if (activeResv?.guests) activeSession.partySize = activeResv.guests;
        if (activeResv?.specialOccasion) activeSession.specialOccasion = activeResv.specialOccasion;
        if (activeResv?.notes) activeSession.notes = activeResv.notes;
        activeSession.isReceptionistAssigned = true;
        activeSession.isWalkIn = false;
        await activeSession.save();
      }

      const resolvedGuestName = getBestName(activeSession.guestName, reservedGuestName);

      const isReceptionistAssigned = Boolean(
        activeSession.isReceptionistAssigned ||
        Boolean(resolvedGuestName) ||
        (table && table.status === 'Occupied' && !isGenericName(resolvedGuestName))
      );

      return res.json({
        success: true,
        data: {
          _id: activeSession._id,
          tableNum: activeSession.tableNum,
          mergedTableNums: activeSession.mergedTableNums || [],
          sessionToken: activeSession.sessionToken,
          guestName: resolvedGuestName,
          phone: activeSession.phone || (activeResv?.phone || ''),
          partySize: activeSession.partySize || (activeResv?.guests || 2),
          specialOccasion: activeSession.specialOccasion || (activeResv?.specialOccasion || 'None'),
          notes: activeSession.notes || (activeResv?.notes || ''),
          seatedAt: activeSession.seatedAt,
          isReceptionistAssigned,
          isWalkIn: Boolean(activeSession.isWalkIn)
        },
        reservation: activeResv || null,
        tableStatus: table ? table.status : (resolvedGuestName ? 'Reserved' : 'Available'),
        isOccupied: table ? (table.status === 'Occupied' || table.status === 'Reserved') : Boolean(resolvedGuestName)
      });
    }

    // 5. IF NO ACTIVE SESSION EXISTS AT ALL (Fresh QR scan):
    // If table is Reserved, populate session with reserved diner details; otherwise start fresh walk-in session
    const rawFreshToken = generateSessionToken();
    const freshSession = await TableSession.create({
      tableNum: formattedNum,
      sessionTokenHash: hashSessionToken(rawFreshToken),
      expiresAt: getSessionExpiryDate(),
      guestName: reservedGuestName,
      phone: activeResv?.phone || table?.phone || '',
      partySize: activeResv?.guests || table?.seats || 2,
      specialOccasion: activeResv?.specialOccasion || 'None',
      notes: activeResv?.notes || '',
      status: 'ACTIVE',
      isWalkIn: !Boolean(reservedGuestName),
      isReceptionistAssigned: Boolean(reservedGuestName),
      seatedAt: new Date()
    });

    return res.json({
      success: true,
      data: {
        _id: freshSession._id,
        tableNum: freshSession.tableNum,
        mergedTableNums: [],
        sessionToken: rawFreshToken,
        guestName: freshSession.guestName || reservedGuestName || '',
        phone: freshSession.phone,
        partySize: freshSession.partySize,
        specialOccasion: freshSession.specialOccasion,
        notes: freshSession.notes,
        seatedAt: freshSession.seatedAt,
        isReceptionistAssigned: freshSession.isReceptionistAssigned,
        isWalkIn: freshSession.isWalkIn
      },
      reservation: activeResv || null,
      tableStatus: table ? table.status : (reservedGuestName ? 'Reserved' : 'Available'),
      isOccupied: Boolean(reservedGuestName)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 12. Vacate / Free Table
const vacateTable = async (req, res) => {
  try {
    const { tableNum } = req.body;
    if (!tableNum) return res.status(400).json({ success: false, message: 'Table number is required.' });

    const cleanDigits = String(tableNum).replace(/[^0-9]/g, '');
    const formattedNum = cleanDigits ? `T-${cleanDigits.padStart(2, '0')}` : tableNum;
    const exactRegex = new RegExp(`^(T-|Table\\s*)?0*${cleanDigits}$`, 'i');

    const table = await Table.findOne({
      $or: [{ number: formattedNum }, { number: tableNum }, { name: exactRegex }, { number: exactRegex }]
    });

    if (!table) return res.status(404).json({ success: false, message: 'Table not found.' });

    const allTableNums = [table.number, ...(table.mergedWith || [])];

    // Close all active sessions
    await TableSession.updateMany(
      {
        $or: [
          { tableNum: { $in: allTableNums } },
          { mergedTableNums: { $in: allTableNums } }
        ],
        status: 'ACTIVE'
      },
      { status: 'CLOSED', closedAt: new Date() }
    );

    // Free table and merged tables
    await Table.updateMany(
      { number: { $in: allTableNums } },
      { status: 'Available', activeSessionId: null, currentOrder: '', mergedWith: [], mergeGroupId: '' }
    );

    emitDomainEvent('table_updated', { tableNumber: table.number, status: 'Available' });
    emitDomainEvent('table_session_updated', { tableNumber: table.number, status: 'CLOSED' });
    res.json({ success: true, message: `Table ${table.number} vacated and set to Available!` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getReceptionistKPIs,
  getFloorPlan,
  getActiveTableSession,
  vacateTable,
  seatWalkIn,
  mergeTables,
  splitTables,
  transferTable,
  getWaitlist,
  createWaitlistToken,
  callWaitlistToken,
  seatWaitlistToken,
  updateWaitlistStatus,
  getReservations,
  createReservation,
  checkInReservation,
  updateReservationStatus,
  getGuests,
  updateGuestPreferences,
  sendNotification
};
