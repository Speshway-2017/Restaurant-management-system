const Settings = require('../models/Settings');
const { ensureCloudinaryUrl } = require('../utils/cloudinary');

const getSettings = async (req, res) => {
  try {
    let settings = await Settings.findOne({}).sort({ updatedAt: -1 });
    if (!settings) {
      settings = await Settings.create({});
    } else {
      let needsSave = false;
      if (!settings.weekdayHours || settings.weekdayHours === '12:00 PM – 11:00 PM' || settings.weekdayHours === '11:00 AM – 10:00 PM' || settings.weekdayHours === '10:00 AM – 10:00 PM') {
        settings.weekdayHours = '10:00 AM – 6:00 PM';
        needsSave = true;
      }
      if (!settings.weekendHours || settings.weekendHours === '10:00 AM – 12:00 AM' || settings.weekendHours === '10:00 AM – 11:00 PM') {
        settings.weekendHours = '11:00 AM – 12:00 AM';
        needsSave = true;
      }
      if (needsSave) {
        await settings.save();
      }
    }
    const obj = settings.toObject ? settings.toObject() : { ...settings };
    const nameVal = obj.restaurantName || obj.brandName || obj.name || 'Flavora Kitchen';
    const logoVal = obj.logoUrl || obj.logo || obj.brandLogo || '/logo.png';

    obj.restaurantName = nameVal;
    obj.brandName = nameVal;
    obj.name = nameVal;
    obj.logoUrl = logoVal;
    obj.logo = logoVal;
    obj.brandLogo = logoVal;
    obj.weekdayHours = obj.weekdayHours || '10:00 AM – 6:00 PM';
    obj.weekendHours = obj.weekendHours || '11:00 AM – 12:00 AM';

    // Never return any secret/credential fields on public settings GET
    const secretKeys = ['smtpPass', 'smtpUser', 'paymentSecret', 'apiSecret', 'webhookSecret', 'gatewaySecret', 'jwtSecret'];
    secretKeys.forEach(k => delete obj[k]);

    res.json(obj);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateSettings = async (req, res) => {
  try {
    let settings = await Settings.findOne({}).sort({ updatedAt: -1 });
    const updateData = { ...req.body };

    const nameVal = updateData.restaurantName || updateData.brandName || updateData.name;
    if (nameVal) {
      updateData.restaurantName = nameVal;
      updateData.brandName = nameVal;
      updateData.name = nameVal;
    }

    let logoVal = updateData.logoUrl || updateData.logo || updateData.brandLogo;

    // Upload base64 data URI logo to Cloudinary
    if (logoVal && typeof logoVal === 'string' && logoVal.startsWith('data:')) {
      logoVal = await ensureCloudinaryUrl(logoVal, 'flavora_resto/branding');
    }

    if (logoVal) {
      updateData.logoUrl = logoVal;
      updateData.logo = logoVal;
      updateData.brandLogo = logoVal;
    }

    // Upload base64 data URIs in gallery array items to Cloudinary
    if (updateData.gallery && Array.isArray(updateData.gallery)) {
      updateData.gallery = await Promise.all(
        updateData.gallery.map(async (item) => {
          if (item && item.src && typeof item.src === 'string' && item.src.startsWith('data:')) {
            const url = await ensureCloudinaryUrl(item.src, 'flavora_resto/gallery');
            return { ...item, src: url };
          }
          return item;
        })
      );
    }

    // Upload base64 data URIs in blogs array items to Cloudinary
    if (updateData.blogs && Array.isArray(updateData.blogs)) {
      updateData.blogs = await Promise.all(
        updateData.blogs.map(async (blog) => {
          if (blog && blog.image && typeof blog.image === 'string' && blog.image.startsWith('data:')) {
            const url = await ensureCloudinaryUrl(blog.image, 'flavora_resto/blogs');
            return { ...blog, image: url };
          }
          return blog;
        })
      );
    }

    if (!settings) {
      settings = await Settings.create(updateData);
    } else {
      settings = await Settings.findByIdAndUpdate(settings._id, updateData, { new: true, upsert: true });
    }

    // Clean up duplicate settings records to maintain a single source of truth document
    try {
      const allSettings = await Settings.find({}).sort({ updatedAt: -1 });
      if (allSettings.length > 1) {
        const keepId = settings._id;
        await Settings.deleteMany({ _id: { $ne: keepId } });
      }
    } catch (cleanErr) {}

    const obj = settings.toObject ? settings.toObject() : { ...settings };
    const finalName = obj.restaurantName || obj.brandName || obj.name || 'Flavora Kitchen';
    const finalLogo = obj.logoUrl || obj.logo || obj.brandLogo || '/logo.png';

    obj.restaurantName = finalName;
    obj.brandName = finalName;
    obj.name = finalName;
    obj.logoUrl = finalLogo;
    obj.logo = finalLogo;
    obj.brandLogo = finalLogo;

    res.json(obj);
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(400).json({ message: error.message });
  }
};

module.exports = { getSettings, updateSettings };
