const mongoose = require('mongoose');

// Уведомление пользователю. Сохраняется в MongoDB и сразу отправляется
// через Socket.IO в личную комнату `user:<id>` (если пользователь онлайн).
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['booking', 'booking-cancel', 'trip-cancel', 'trip-complete', 'review', 'role', 'system'],
      default: 'system',
    },
    title: { type: String, required: true },
    text: { type: String, default: '' },
    link: { type: String, default: '' }, // куда перейти по клику, например /trips/<id>
    read: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

notificationSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
