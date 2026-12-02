const crypto = require('crypto');
const sharp = require('sharp');
const { uploadBufferToCloudinary } = require('../utils/cloudinary');
const { successResponse, errorResponse } = require('../utils/apiResponse');

const detectMagicMime = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return 'image/png';
  // WebP: RIFF....WEBP
  if (
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) return 'image/webp';
  return null;
};

const uploadMedia = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return errorResponse(res, 'Multipart image file is required (base64 and URL fetch are disabled)', 400);
    }

    const detected = detectMagicMime(req.file.buffer);
    if (!detected) {
      return errorResponse(res, 'Unsupported file type. Only JPEG, PNG, and WebP images are allowed.', 400);
    }

    // Re-encode with sharp (strips metadata/EXIF & validates image structure)
    const cleanBuffer = await sharp(req.file.buffer)
      .rotate()
      .webp({ quality: 85 })
      .toBuffer();

    const randomName = crypto.randomUUID();
    const result = await uploadBufferToCloudinary(cleanBuffer, randomName, 'flavora_resto/uploads');
    return successResponse(res, result, 'Image uploaded to Cloudinary successfully', 201);
  } catch (error) {
    return errorResponse(res, `Upload Error: ${error.message}`, 400);
  }
};

module.exports = { uploadMedia, detectMagicMime };
