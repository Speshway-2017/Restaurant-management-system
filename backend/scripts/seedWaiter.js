const User = require('../models/User');

const ensureSeededWaiter = async () => {
  const email = (process.env.SEED_WAITER_EMAIL || 'verification@gmail.com').trim().toLowerCase();
  const password = process.env.SEED_WAITER_PASSWORD || 'verify@123';
  const name = (process.env.SEED_WAITER_NAME || 'Verification Waiter').trim();
  const phone = (process.env.SEED_WAITER_PHONE || '7702233931').trim();

  if (!email || !password || password.length < 8) {
    throw new Error('SEED_WAITER_EMAIL and SEED_WAITER_PASSWORD (min 8 chars) must be set.');
  }

  let user = await User.findOne({ email }).select('+password');
  if (user) {
    const matches = user.password ? await user.matchPassword(password) : false;
    if (!matches || user.status !== 'Active' || user.role !== 'Waiter') {
      user.name = user.name || name;
      if (!matches) user.password = password;
      user.role = 'Waiter';
      user.phone = user.phone || phone;
      user.status = 'Active';
      await user.save();
      console.log(`Updated Waiter user: ${email}`);
    }
    return user;
  }

  user = await User.create({
    name,
    email,
    password,
    role: 'Waiter',
    phone,
    empId: 'RMSW-VER1',
    status: 'Active'
  });

  console.log(`Seeded Waiter user: ${email}`);
  return user;
};

if (require.main === module) {
  const { validateEnv } = require('../config/env');
  const connectDB = require('../config/db');
  (async () => {
    validateEnv();
    await connectDB();
    await ensureSeededWaiter();
    process.exit(0);
  })().catch((err) => {
    console.error('Seed waiter failed:', err.message);
    process.exit(1);
  });
}

module.exports = { ensureSeededWaiter };
