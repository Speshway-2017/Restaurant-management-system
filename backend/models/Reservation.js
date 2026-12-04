const mongoose = require('mongoose');

const reservationSchema = new mongoose.Schema({
  bookingId: { type: String, required: true, unique: true },
  guestName: { type: String, required: true },
  phone: { type: String, required: true },
  guests: { type: Number, default: 2 },
  date: { type: String, required: true },
  timeSlot: { type: String, required: true },
  tableNo: { type: String, default: null },
  section: { type: String, default: 'Main Hall' },
  specialOccasion: { type: String, default: 'None' },
  notes: { type: String, default: '' },
  confirmationSent: { type: Boolean, default: false },
  reminderSent: { type: Boolean, default: false },
  status: {
    type: String,
    enum: ['Pending', 'Confirmed', 'Checked_In', 'Seated', 'Completed', 'Cancelled', 'No_Show'],
    default: 'Confirmed'
  }
}, { timestamps: true });

// Prevent double-booking of the same table + date + timeSlot for active reservations;
// Cancelled/Completed/No_Show reservations drop out of this partial index and free the slot.
reservationSchema.index(
  { tableNo: 1, date: 1, timeSlot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      tableNo: { $type: 'string' },
      status: { $in: ['Pending', 'Confirmed', 'Checked_In', 'Seated'] }
    }
  }
);

module.exports = mongoose.model('Reservation', reservationSchema);
