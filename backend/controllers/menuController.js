const menuService = require('../services/menuService');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const { recordAudit } = require('../utils/audit');
const { emitDomainEvent } = require('../socket');

const getMenuItems = async (req, res) => {
  try {
    const items = await menuService.getMenuItems();
    return successResponse(res, items, 'Menu items retrieved');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

const createMenuItem = async (req, res) => {
  try {
    const newItem = await menuService.createMenuItem(req.body);
    await recordAudit(req, {
      action: 'MENU_CREATED',
      resource: 'MenuItem',
      resourceId: newItem?._id?.toString(),
      details: { name: newItem?.name, price: newItem?.price }
    });
    emitDomainEvent('menu_updated', { action: 'created', id: newItem?._id });
    return successResponse(res, newItem, 'Menu item created', 201);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const updateMenuItem = async (req, res) => {
  try {
    const updated = await menuService.updateMenuItem(req.params.id, req.body);
    await recordAudit(req, {
      action: 'MENU_UPDATED',
      resource: 'MenuItem',
      resourceId: req.params.id,
      details: { price: updated?.price, name: updated?.name }
    });
    emitDomainEvent('menu_updated', { action: 'updated', id: req.params.id });
    return successResponse(res, updated, 'Menu item updated');
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const deleteMenuItem = async (req, res) => {
  try {
    await menuService.deleteMenuItem(req.params.id);
    await recordAudit(req, {
      action: 'MENU_DELETED',
      resource: 'MenuItem',
      resourceId: req.params.id
    });
    emitDomainEvent('menu_updated', { action: 'deleted', id: req.params.id });
    return successResponse(res, null, 'Menu item deleted');
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

module.exports = { getMenuItems, createMenuItem, updateMenuItem, deleteMenuItem };
