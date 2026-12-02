const dotenv = require('dotenv');

let envLoaded = false;

const loadEnv = () => {
  if (!envLoaded) {
    dotenv.config();
    envLoaded = true;
  }
};

const getJwtSecret = () => {
  loadEnv();
  const secret = process.env.JWT_SECRET;
  if (!secret || typeof secret !== 'string') {
    throw new Error('FATAL: JWT_SECRET environment variable is missing.');
  }
  const trimmed = secret.trim();
  if (trimmed === 'flavora_secret_key' || trimmed === 'your_jwt_secret' || trimmed.includes('changeme')) {
    throw new Error('FATAL: JWT_SECRET cannot be a hardcoded or placeholder value.');
  }
  if (Buffer.byteLength(trimmed, 'utf8') < 64) {
    throw new Error('FATAL: JWT_SECRET must be at least 64 bytes.');
  }
  return trimmed;
};

const validateEnv = () => {
  loadEnv();
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri || typeof mongoUri !== 'string' || mongoUri.includes('user:password@cluster')) {
    throw new Error('FATAL: MONGODB_URI environment variable is missing or placeholder.');
  }
  getJwtSecret();
};

module.exports = { loadEnv, getJwtSecret, validateEnv };
