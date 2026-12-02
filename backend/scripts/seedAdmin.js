const { validateEnv } = require('../config/env');
const connectDB = require('../config/db');
const User = require('../models/User');

const seedAdmin = async () => {
  validateEnv();
  const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || '';
  const name = (process.env.SEED_ADMIN_NAME || 'System Admin').trim();

  if (!email || !password || password.length < 8) {
    console.error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 8 chars) must be set in environment.');
    process.exit(1);
  }

  await connectDB();
  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`Admin user already exists: ${email}`);
    process.exit(0);
  }

  await User.create({
    name,
    email,
    password,
    role: 'Admin',
    empId: 'RMSAD-01',
    status: 'Active'
  });

  console.log(`Seeded Admin user: ${email}`);
  process.exit(0);
};

seedAdmin().catch((err) => {
  console.error('Seed admin failed:', err.message);
  process.exit(1);
});
