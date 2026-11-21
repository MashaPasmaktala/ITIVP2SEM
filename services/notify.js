const Notification = require('../models/Notification');
const { emitToUser } = require('../socket');

/**
 * Уведомить пользователей: сохранить уведомление в MongoDB
 * и сразу отправить его через Socket.IO в личную комнату `user:<id>`.
 * Если пользователь офлайн — увидит уведомление при следующем входе (GET /notifications).
 *
 * notify([driverId], { type: 'booking', title: 'Новая бронь', text: '...', link: '/trips/123' })
 *
 * Ошибки здесь не должны ломать основной запрос (бронь уже создана), поэтому только логируем.
 */
async function notify(userIds, data) {
  try {
    const ids = [...new Set([].concat(userIds).filter(Boolean).map(String))];
    if (!ids.length) return;
    const docs = await Notification.insertMany(ids.map((user) => ({ user, ...data })));
    docs.forEach((doc) => emitToUser(doc.user, 'notification:new', doc.toJSON()));
  } catch (err) {
    console.error('❌ Не удалось отправить уведомление:', err.message);
  }
}

module.exports = notify;
