import mongoose from 'mongoose';

const pendingActionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    chatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chat',
      required: true,
      index: true,
    },
    actionType: {
      type: String,
      enum: ['create_event', 'update_event'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled'],
      default: 'pending',
    },
    eventId: {
      type: String,
      default: '',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
    },
    startTime: {
      type: String, // HH:MM (24-hour)
      required: true,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 5,
      max: 1440,
      default: 60,
    },
    description: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    timezone: {
      type: String,
      default: 'UTC',
    },
    googleEventLink: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

export const PendingAction = mongoose.model(
  'PendingAction',
  pendingActionSchema
);
