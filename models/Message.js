const mongoose = require('mongoose');

// Сообщение в чате поездки (лаба 7: история сообщений хранится в MongoDB).
// Чат = комната Socket.IO `trip:<id>`: водитель + пассажиры с активной бронью (+ админ).
const messageSchema = new mongoose.Schema(
  {
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true }, // денормализация: имя не надо подтягивать populate'ом
    senderRole: { type: String, enum: ['user', 'driver', 'admin'] },
    text: {
      type: String,
      required: [true, 'Сообщение не может быть пустым'],
      trim: true,
      maxlength: [500, 'Сообщение длиннее 500 символов'],
    },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // кто уже прочитал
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

// История чата читается «последние N сообщений поездки» — составной индекс под этот запрос
messageSchema.index({ trip: 1, createdAt: -1 });

module.exports = mongoose.model('Message', messageSchema);
