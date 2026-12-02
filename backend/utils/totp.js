const crypto = require('crypto');
const { authenticator } = require('otplib');
const { getJwtSecret } = require('../config/env');

const getEncKey = () => {
  const source = process.env.TOTP_ENCRYPTION_KEY || getJwtSecret();
  return crypto.createHash('sha256').update(source).digest();
};

const encryptSecret = (plainSecret) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plainSecret), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

const decryptSecret = (encValue) => {
  const [ivHex, tagHex, dataHex] = String(encValue || '').split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Invalid encrypted TOTP secret');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
};

const generateTotpSetup = (email, issuer = 'Flavora Kitchen') => {
  const secret = authenticator.generateSecret();
  const otpauthUrl = authenticator.keyuri(email, issuer, secret);
  return { secret, otpauthUrl };
};

const verifyTotpWithReplayCheck = (code, encryptedSecret, lastTotpStep = -1) => {
  const secret = decryptSecret(encryptedSecret);
  const cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false, step: lastTotpStep };
  }
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  if (currentStep <= lastTotpStep) {
    return { valid: false, replayed: true, step: lastTotpStep };
  }
  const isValid = authenticator.check(cleanCode, secret);
  return { valid: isValid, replayed: false, step: isValid ? currentStep : lastTotpStep };
};

module.exports = {
  encryptSecret,
  decryptSecret,
  generateTotpSetup,
  verifyTotpWithReplayCheck
};
