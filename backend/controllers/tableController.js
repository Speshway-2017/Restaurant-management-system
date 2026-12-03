const crypto = require('crypto');
const Table = require('../models/Table');
const User = require('../models/User');
const QRCode = require('qrcode');
const { notifyTableUpdated, notifyWaiterAssigned, emitDomainEvent } = require('../socket');

const normalizeQrTableCode = (tableNum) => {
  const raw = String(tableNum || '').trim().toUpperCase();
  if (!raw) return '';
  const match = raw.match(/^(?:T-|TABLE\s*)?0*(\d+)$/i);
  if (match) return String(parseInt(match[1], 10));
  return raw;
};

const getQrSecret = () => process.env.QR_TOKEN_SECRET || process.env.JWT_SECRET || 'flavora-qr-secret-key';

const signTableQrToken = (tableNum) => {
  const code = normalizeQrTableCode(tableNum);
  if (!code) return '';
  return crypto
    .createHmac('sha256', getQrSecret())
    .update(`table:${code}`)
    .digest('hex')
    .slice(0, 24);
};

const verifyTableQrToken = (tableNum, token) => {
  if (!tableNum || !token || typeof token !== 'string') return false;
  const expected = signTableQrToken(tableNum);
  const actual = token.trim();
  if (!expected || expected.length !== actual.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
  } catch {
    return false;
  }
};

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

const Reservation = require('../models/Reservation');
const TableSession = require('../models/TableSession');

const isGenericDinerName = (name) => {
  if (!name || typeof name !== 'string') return true;
  const lower = name.trim().toLowerCase();
  return !lower || ['valued guest', 'guest diner', 'guest', '-', 'n/a', 'null', 'undefined', 'test diner', 'test', 'test customer', 'test guest'].includes(lower);
};

const getBestDinerName = (...candidates) => {
  for (const c of candidates) {
    if (!isGenericDinerName(c)) return c.trim();
  }
  for (const c of candidates) {
    if (c && typeof c === 'string' && c.trim()) return c.trim();
  }
  return '';
};

const getTables = async (req, res) => {
  try {
    let tables = await Table.find({}).sort({ number: 1 });
    if (!tables || tables.length === 0) {
      await Table.insertMany(defaultTablesList);
      tables = await Table.find({}).sort({ number: 1 });
    }

    // Auto-expire Cleaning tables to Available if 10 minutes have elapsed
    const now = new Date();
    for (let tbl of tables) {
      if (tbl.status === 'Cleaning' && tbl.cleaningUntil && now >= new Date(tbl.cleaningUntil)) {
        tbl.status = 'Available';
        tbl.cleaningUntil = null;
        tbl.currentOrder = '';
        await tbl.save();
      }
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const todayReservations = await Reservation.find({
      date: todayStr,
      status: { $in: ['Confirmed', 'Checked_In', 'Seated', 'Pending'] }
    }).sort({ updatedAt: -1 });

    const activeSessions = await TableSession.find({ status: 'ACTIVE' });

    const formattedTables = await Promise.all(tables.map(async (tbl) => {
      const cleanDigits = String(tbl.number || tbl.name || '').replace(/[^0-9]/g, '');
      const searchNums = [tbl.number, tbl.name];
      if (cleanDigits) {
        searchNums.push(`T-${cleanDigits.padStart(2, '0')}`);
        searchNums.push(`T-${cleanDigits}`);
        searchNums.push(cleanDigits);
        searchNums.push(String(parseInt(cleanDigits, 10)));
      }

      const activeResv = todayReservations.find(r => {
        if (!r.tableNo || r.tableNo === 'Unassigned') return false;
        const resvCleanDigits = String(r.tableNo).replace(/[^0-9]/g, '');
        if (searchNums.includes(r.tableNo)) return true;
        return Boolean(resvCleanDigits && cleanDigits && String(parseInt(resvCleanDigits, 10)) === String(parseInt(cleanDigits, 10)));
      });

      const activeSess = activeSessions.find(s => {
        const sessCleanDigits = String(s.tableNum).replace(/[^0-9]/g, '');
        if (searchNums.includes(s.tableNum)) return true;
        if (Array.isArray(s.mergedTableNums) && s.mergedTableNums.some(m => searchNums.includes(m))) return true;
        return Boolean(sessCleanDigits && cleanDigits && String(parseInt(sessCleanDigits, 10)) === String(parseInt(cleanDigits, 10)));
      });

      let currentStatus = tbl.status;
      if (activeResv && currentStatus === 'Available') {
        currentStatus = 'Reserved';
        tbl.status = 'Reserved';
        await tbl.save().catch(() => { });
      }

      const reservedDinerName = getBestDinerName(
        activeResv?.guestName,
        activeSess?.guestName,
        tbl?.guestName,
        tbl?.reservedBy,
        tbl?.customer
      );

      const tblObj = tbl.toObject ? tbl.toObject() : { ...tbl };
      tblObj.status = currentStatus;
      tblObj.reservation = activeResv || null;
      tblObj.reservedDinerName = reservedDinerName || (activeResv ? 'Valued Guest' : '');
      tblObj.guestName = reservedDinerName || (activeResv ? 'Valued Guest' : '');
      tblObj.customer = reservedDinerName || (activeResv ? 'Valued Guest' : '-');
      tblObj.guest = reservedDinerName || (activeResv ? 'Valued Guest' : '-');
      tblObj.qrToken = signTableQrToken(tblObj.number || tblObj.name);
      return tblObj;
    }));

    res.json(formattedTables);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateTableStatus = async (req, res) => {
  try {
    let status = req.body?.status;
    let currentOrder = req.body?.currentOrder || '';
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        status = parsed.status || parsed;
        currentOrder = parsed.currentOrder || '';
      } catch (e) {
        status = req.body;
      }
    }

    status = status || 'Available';
    const id = req.params.id;

    let updateData = { status, currentOrder: status === 'Available' ? '' : currentOrder };
    if (req.body?.assignedWaiterId !== undefined) updateData.assignedWaiterId = req.body.assignedWaiterId;
    if (req.body?.assignedWaiterName !== undefined) updateData.assignedWaiterName = req.body.assignedWaiterName;
    if (status === 'Cleaning') {
      // Set cleaning expiration to 10 minutes from now
      updateData.cleaningUntil = new Date(Date.now() + 10 * 60 * 1000);
      updateData.activeSessionId = null;
      updateData.currentOrder = '';
    } else if (status === 'Available') {
      updateData.cleaningUntil = null;
      updateData.currentOrder = '';
      updateData.activeSessionId = null;
    }

    let updated;
    if (typeof id === 'string' && id.match(/^[0-9a-fA-F]{24}$/)) {
      updated = await Table.findByIdAndUpdate(id, updateData, { new: true });
    } else {
      const cleanNum = String(id).replace(/[^0-9]/g, '');
      const exactRegex = cleanNum ? new RegExp(`^(T-|Table\\s*)?0*${cleanNum}$`, 'i') : new RegExp(id, 'i');
      updated = await Table.findOneAndUpdate(
        { $or: [{ name: exactRegex }, { number: exactRegex }, { tableNumber: exactRegex }] },
        updateData,
        { new: true }
      );
    }

    if (!updated) {
      const cleanNum = String(id).replace(/[^0-9]/g, '') || '01';
      updated = await Table.create({
        number: `T-${cleanNum.padStart(2, '0')}`,
        name: `Table ${cleanNum}`,
        section: 'Main Dining',
        seats: 4,
        status: status,
        currentOrder: status === 'Available' ? '' : currentOrder
      });
    }

    if (updated) {
      const TableSession = require('../models/TableSession');
      const allNums = [updated.number, ...(updated.mergedWith || [])];

      if (updated.mergedWith && updated.mergedWith.length > 0) {
        await Table.updateMany({ number: { $in: updated.mergedWith } }, updateData);
      }

      if (status === 'Available' || status === 'Cleaning') {
        await TableSession.updateMany(
          { $or: [{ tableNum: { $in: allNums } }, { mergedTableNums: { $in: allNums } }], status: 'ACTIVE' },
          { status: 'CLOSED', closedAt: new Date() }
        );
      }
    }

    if (updated) notifyTableUpdated(updated);
    res.json(updated || { message: 'Table status updated' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

const updateTableByNumber = async (req, res) => {
  try {
    let status = req.body?.status;
    let currentOrder = req.body?.currentOrder || '';
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        status = parsed.status || parsed;
        currentOrder = parsed.currentOrder || '';
      } catch (e) {
        status = req.body;
      }
    }

    status = status || 'Available';
    const rawNum = req.params.tableNum || '';
    const cleanNum = rawNum.toUpperCase().replace('TABLE', '').replace('T-', '').trim();
    const exactRegex = cleanNum ? new RegExp(`^(T-|Table\\s*)?0*${cleanNum}$`, 'i') : new RegExp(rawNum, 'i');

    let updateData = { status, currentOrder: status === 'Available' ? '' : currentOrder };
    if (req.body?.assignedWaiterId !== undefined) updateData.assignedWaiterId = req.body.assignedWaiterId;
    if (req.body?.assignedWaiterName !== undefined) updateData.assignedWaiterName = req.body.assignedWaiterName;
    if (status === 'Cleaning') {
      updateData.cleaningUntil = new Date(Date.now() + 10 * 60 * 1000);
      updateData.activeSessionId = null;
      updateData.currentOrder = '';
    } else if (status === 'Available') {
      updateData.cleaningUntil = null;
      updateData.currentOrder = '';
      updateData.activeSessionId = null;
    }

    let updated = await Table.findOneAndUpdate(
      { $or: [{ name: exactRegex }, { number: exactRegex }, { tableNumber: exactRegex }] },
      updateData,
      { new: true }
    );

    if (!updated) {
      updated = await Table.create({
        number: `T-${cleanNum.padStart(2, '0')}`,
        name: `Table ${cleanNum || rawNum}`,
        section: 'Main Dining',
        seats: 4,
        status: status,
        currentOrder: status === 'Available' ? '' : currentOrder
      });
    }

    if (updated && (status === 'Available' || status === 'Cleaning')) {
      const TableSession = require('../models/TableSession');
      const allNums = [cleanNum, `T-${cleanNum.padStart(2, '0')}`, rawNum, updated.number, ...(updated.mergedWith || [])];
      await TableSession.updateMany(
        {
          $or: [
            { tableNum: { $in: allNums } },
            { tableNum: exactRegex },
            { mergedTableNums: { $in: allNums } }
          ],
          status: 'ACTIVE'
        },
        { status: 'CLOSED', closedAt: new Date() }
      );
    }

    if (updated) notifyTableUpdated(updated);
    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Backend QR Code Generator using 'qrcode' package
const generateTableQr = async (req, res) => {
  try {
    const tableNum = req.body?.tableNum || req.params?.tableNum || 'T-01';

    // Resolve customer frontend base URL dynamically with priority to environment variables
    let frontendBase = process.env.FRONTEND_URL || process.env.CLIENT_URL || process.env.APP_URL;
    if (!frontendBase || frontendBase.trim() === '') {
      const isLocalhost = req.hostname === 'localhost' || req.hostname === '127.0.0.1';
      if (isLocalhost) {
        frontendBase = 'https://restaurant.speshway.site';
      } else {
        const protocol = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
        frontendBase = `${protocol}://${req.hostname}`;
      }
    }
    frontendBase = frontendBase.trim().replace(/\/+$/, '');

    const qrToken = signTableQrToken(tableNum);
    const defaultUrl = `${frontendBase}/?table=${encodeURIComponent(tableNum)}&qrToken=${encodeURIComponent(qrToken)}`;
    const targetUrl = req.body?.targetUrl || defaultUrl;

    // Generate base64 Data URL for table QR code
    const qrDataUrl = await QRCode.toDataURL(targetUrl, {
      color: {
        dark: '#0F2A1D',
        light: '#FFFFFF'
      },
      width: 320,
      margin: 2
    });

    res.json({
      success: true,
      tableNum,
      qrToken,
      targetUrl,
      qrDataUrl
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Public PNG QR Code Image endpoint (replaces external api.qrserver.com dependency)
const generateQrImage = async (req, res) => {
  try {
    const rawData = typeof req.query.data === 'string' && req.query.data.trim()
      ? req.query.data.trim()
      : 'https://restaurant.speshway.site/?table=T-01';
    const requestedSize = parseInt(req.query.size, 10);
    const width = Number.isFinite(requestedSize) ? Math.min(Math.max(requestedSize, 120), 800) : 360;

    const pngBuffer = await QRCode.toBuffer(rawData, {
      errorCorrectionLevel: 'H',
      type: 'png',
      width,
      margin: 2,
      color: {
        dark: '#0F2A1D',
        light: '#FFFFFF'
      }
    });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(pngBuffer);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const createTable = async (req, res) => {
  try {
    const { number, name, section, zone, seats, cap, status } = req.body || {};
    const numVal = number || name || 'T-13';
    const sectionVal = section || zone || 'Main Dining';
    const seatsVal = Number(seats || cap || 4);

    const newTbl = await Table.create({
      number: numVal,
      name: numVal,
      section: sectionVal,
      seats: seatsVal,
      status: status || 'Available'
    });

    notifyTableUpdated(newTbl);
    res.status(201).json(newTbl);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

const deleteTable = async (req, res) => {
  try {
    const id = req.params.id;
    let deleted;
    if (typeof id === 'string' && id.match(/^[0-9a-fA-F]{24}$/)) {
      deleted = await Table.findByIdAndDelete(id);
    } else {
      const cleanNum = String(id).replace(/[^0-9]/g, '');
      const exactRegex = cleanNum ? new RegExp(`^(T-|Table\\s*)?0*${cleanNum}$`, 'i') : new RegExp(id, 'i');
      deleted = await Table.findOneAndDelete({ $or: [{ name: exactRegex }, { number: exactRegex }] });
    }
    emitDomainEvent('table_updated', { action: 'deleted', id });
    res.json({ message: 'Table deleted successfully', deleted });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
const assignWaiter = async (req, res) => {
  try {
    const rawNum = req.params.tableNum || '';
    const cleanNum = rawNum.toUpperCase().replace('TABLE', '').replace('T-', '').trim();
    const exactRegex = cleanNum ? new RegExp(`^(T-|Table\\s*)?0*${cleanNum}$`, 'i') : new RegExp(rawNum, 'i');

    const actorRole = String(req.user?.role || '').toLowerCase();
    const isWaiterSelf = actorRole === 'waiter';

    let waiterId = req.user ? req.user._id.toString() : '';
    let waiterName = req.user ? (req.user.name || '') : '';

    if (!isWaiterSelf && req.body.waiterId) {
      const targetUser = await User.findById(req.body.waiterId).select('name role').lean();
      if (!targetUser) {
        return res.status(404).json({ message: 'Target waiter not found' });
      }
      waiterId = targetUser._id.toString();
      waiterName = targetUser.name || '';
    }

    const updated = await Table.findOneAndUpdate(
      { $or: [{ number: exactRegex }, { name: exactRegex }] },
      { assignedWaiterId: waiterId, assignedWaiterName: waiterName },
      { new: true }
    );
    if (updated) notifyWaiterAssigned({ table: updated, tableNumber: updated.number, assignedWaiterId: waiterId, assignedWaiterName: waiterName });
    res.json(updated || { message: 'Table assigned' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

const verifyTableQr = async (req, res) => {
  const tableNum = String(req.query.table || req.query.tableNum || '').trim();
  const qrToken = String(req.query.qrToken || req.query.token || '').trim();
  if (!tableNum || !qrToken || !verifyTableQrToken(tableNum, qrToken)) {
    return res.status(403).json({
      success: false,
      valid: false,
      message: 'Unauthorized table access. Please scan your dining table QR code.'
    });
  }
  return res.status(200).json({
    success: true,
    valid: true,
    tableNum
  });
};

module.exports = { getTables, createTable, updateTableStatus, updateTableByNumber, deleteTable, generateTableQr, generateQrImage, assignWaiter, verifyTableQr, signTableQrToken, verifyTableQrToken };

