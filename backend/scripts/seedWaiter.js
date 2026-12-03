const { validateEnv } = require('../config/env');
const connectDB = require('../config/db');
const User = require('../models/User');

const seedWaiter = async () => {
  validateEnv();
  const email = (process.env.SEED_WAITER_EMAIL || '').trim().toLowerCase();
  const password = process.env.SEED_WAITER_PASSWORD || '';
  const name = (process.env.SEED_WAITER_NAME || 'Verification Waiter').trim();

  if (!email || !password || password.length < 8) {
    console.error('SEED_WAITER_EMAIL and SEED_WAITER_PASSWORD (min 8 chars) must be set in environment.');
    process.exit(1);
  }

  await connectDB();
  let user = await User.findOne({ email });
  if (user) {
    user.name = name;
    user.password = password;
    user.role = 'Waiter';
    user.status = 'Active';
    await user.save();
    console.log(`Updated Waiter user: ${email}`);
    process.exit(0);
  }

  await User.create({
    name,
    email,
    password,
    role: 'Waiter',
    empId: 'RMSW-VER1',
    status: 'Active'
  });

  console.log(`Seeded Waiter user: ${email}`);
  process.exit(0);
};

seedWaiter().catch((err) => {
  console.error('Seed waiter failed:', err.message);
  process.exit(1);
});
