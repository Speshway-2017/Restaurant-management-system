const menuRepository = require('../repositories/menuRepository');
const { ensureCloudinaryUrl } = require('../utils/cloudinary');

class MenuService {
  async getMenuItems() {
    return await menuRepository.findAll();
  }

  async createMenuItem(data) {
    const payload = { ...data };
    if (payload.img) {
      payload.img = await ensureCloudinaryUrl(payload.img, 'flavora_resto/menu');
    }
    return await menuRepository.create(payload);
  }

  async updateMenuItem(id, data) {
    const payload = { ...data };
    if (payload.img) {
      payload.img = await ensureCloudinaryUrl(payload.img, 'flavora_resto/menu');
    }
    return await menuRepository.update(id, payload);
  }

  async deleteMenuItem(id) {
    return await menuRepository.delete(id);
  }
}

module.exports = new MenuService();
