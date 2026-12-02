const InventoryItem = require('../models/InventoryItem');
const AuditLog = require('../models/AuditLog');

const getInventory = async (req, res) => {
  try {
    const items = await InventoryItem.find({});
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateInventory = async (req, res) => {
  try {
    const updated = await InventoryItem.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!updated) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Atomic stock decrement: prevents overselling under concurrent requests
const decrementInventory = async (req, res) => {
  try {
    const qty = Number(req.body?.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ success: false, message: 'Quantity must be a positive number' });
    }

    const updated = await InventoryItem.findOneAndUpdate(
      { _id: req.params.id, stockQuantity: { $gte: qty } },
      { $inc: { stockQuantity: -qty } },
      { new: true }
    );

    if (!updated) {
      const exists = await InventoryItem.exists({ _id: req.params.id });
      if (!exists) {
        return res.status(404).json({ success: false, message: 'Inventory item not found' });
      }
      return res.status(409).json({ success: false, message: 'Insufficient stock for atomic decrement' });
    }

    const newStatus = updated.stockQuantity <= 0
      ? 'Out of Stock'
      : (updated.stockQuantity <= updated.reorderLevel ? 'Low Stock' : 'In Stock');
    if (updated.status !== newStatus) {
      updated.status = newStatus;
      await updated.save();
    }

    await AuditLog.create({
      actorId: req.user?._id?.toString() || '',
      actorRole: req.user?.role || '',
      action: 'INVENTORY_DECREMENT',
      resource: 'InventoryItem',
      resourceId: updated._id.toString(),
      details: { quantity: qty, remainingStock: updated.stockQuantity },
      ip: req.ip || ''
    });

    return res.json({ success: true, data: updated });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = { getInventory, updateInventory, decrementInventory };
