const menuRepository = require('../repositories/menuRepository');
const MenuItem = require('../models/MenuItem');
const { ensureCloudinaryUrl } = require('../utils/cloudinary');

const DEFAULT_MENU_ITEMS = [
  { name: 'Paneer Tikka Angara', category: 'Starters', price: 340, isVeg: true, spiceLevel: 'Spicy', prepTime: '15 mins', isBestseller: true, desc: 'Cottage cheese marinated in Kashmiri chili and tandoori spices.', img: '/hero_dish_1.png' },
  { name: 'Murgh Malai Kabab', category: 'Starters', price: 420, isVeg: false, spiceLevel: 'Mild', prepTime: '18 mins', isBestseller: true, desc: 'Tender chicken breast infused with cream, cheese, and cardamom.', img: '/carousel_3.png' },
  { name: 'Tandoori Murgh Full', category: 'Starters', price: 560, isVeg: false, spiceLevel: 'Medium', prepTime: '25 mins', isBestseller: false, desc: 'Whole chicken marinated in mustard oil & spices roasted in clay tandoori oven.', img: '/tandoor_oven.png' },
  { name: 'Dal Makhani Gold', category: 'Main Course', price: 380, isVeg: true, spiceLevel: 'Mild', prepTime: '15 mins', isBestseller: true, desc: 'Slow-cooked black lentils simmered overnight with white butter and cream.', img: '/carousel_2.png' },
  { name: 'Paneer Butter Masala', category: 'Main Course', price: 390, isVeg: true, spiceLevel: 'Mild', prepTime: '15 mins', isBestseller: true, desc: 'Soft cottage cheese cubes in rich tomato cashew gravy.', img: '/hero_dish_1.png' },
  { name: 'Butter Chicken Special', category: 'Main Course', price: 480, isVeg: false, spiceLevel: 'Medium', prepTime: '20 mins', isBestseller: true, desc: 'Charcoal-grilled chicken simmered in rich buttery tomato gravy.', img: '/hero_dish_2.png' },
  { name: 'Hyderabadi Dum Biryani (Chicken)', category: 'Biryani', price: 490, isVeg: false, spiceLevel: 'Spicy', prepTime: '25 mins', isBestseller: true, desc: 'Aromatic basmati rice layered with spiced marinated chicken cooked on dum.', img: '/hero_dish_2.png' },
  { name: 'Hyderabadi Veg Dum Biryani', category: 'Biryani', price: 420, isVeg: true, spiceLevel: 'Medium', prepTime: '20 mins', isBestseller: false, desc: 'Garden fresh vegetables layered with saffron rice and fragrant biryani spices.', img: '/carousel_2.png' },
  { name: 'Garlic Butter Naan', category: 'Breads', price: 90, isVeg: true, spiceLevel: 'Mild', prepTime: '8 mins', isBestseller: true, desc: 'Fresh clay tandoori bread brushed with melted butter & chopped garlic.', img: '/carousel_1.png' },
  { name: 'Butter Tandoori Roti', category: 'Breads', price: 50, isVeg: true, spiceLevel: 'Mild', prepTime: '8 mins', isBestseller: false, desc: 'Whole wheat flatbread baked fresh in clay tandoori oven.', img: '/tandoor_oven.png' },
  { name: 'Saffron Shahi Tukda', category: 'Desserts', price: 260, isVeg: true, spiceLevel: 'Mild', prepTime: '10 mins', isBestseller: false, desc: 'Crispy fried bread soaked in saffron rabri topped with pistachios.', img: '/chef_plating.png' },
  { name: 'Gulab Jamun with Ice Cream', category: 'Desserts', price: 220, isVeg: true, spiceLevel: 'Mild', prepTime: '10 mins', isBestseller: true, desc: 'Hot khoya dumplings served with cold vanilla bean ice cream.', img: '/carousel_3.png' },
  { name: 'Mango Lassi Delight', category: 'Beverages', price: 180, isVeg: true, spiceLevel: 'Mild', prepTime: '5 mins', isBestseller: true, desc: 'Thick churned sweet yogurt blended with Alphonsa mango pulp.', img: '/hero_dish_1.png' },
  { name: 'Masala Butter Milk', category: 'Beverages', price: 120, isVeg: true, spiceLevel: 'Mild', prepTime: '5 mins', isBestseller: false, desc: 'Refreshing churned buttermilk infused with roasted cumin, green chili & mint.', img: '/carousel_2.png' }
];

class MenuService {
  async ensureMenuSeeded() {
    const count = await MenuItem.countDocuments();
    if (count === 0) {
      await MenuItem.insertMany(DEFAULT_MENU_ITEMS);
    }
  }

  async getMenuItems() {
    await this.ensureMenuSeeded();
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
