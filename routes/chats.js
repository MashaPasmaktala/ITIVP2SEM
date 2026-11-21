const express = require('express');
const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const Booking = require('../models/Booking');
const Message = require('../models/Message');
const { requireAuth } = require('../middleware/auth');
const { httpError, isValidId } = require('../utils/http');

const router = express.Router();
router.use(requireAuth);

// id поездок, в чатах которых участвует пользователь
async function myChatTripIds(user) {
  if (user.role === 'admin') return Message.distinct('trip'); // админ видит все чаты, где есть сообщения
  const [asDriver, asPassenger] = await Promise.all([
    Trip.distinct('_id', { driver: user.id }),
    Booking.distinct('trip', { user: user.id, status: 'active' }),
  ]);
  return [...asDriver, ...asPassenger];
}

// Статистика по чатам одной aggregation: последнее сообщение + сколько непрочитанных
async function chatStats(tripIds, userId) {
  const me = new mongoose.Types.ObjectId(userId);
  const rows = await Message.aggregate([
    { $match: { trip: { $in: tripIds } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$trip',
        last: { $first: '$$ROOT' },
        total: { $sum: 1 },
        unread: { $sum: { $cond: [{ $in: [me, '$readBy'] }, 0, 1] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

/* GET /chats — список моих чатов (как в мессенджере) */
router.get('/', async (req, res) => {
  const ids = await myChatTripIds(req.user);
  const [trips, stats] = await Promise.all([
    Trip.find({ _id: { $in: ids } })
      .select('from to departureAt status driver seats seatsTotal')
      .populate('driver', 'email profile'),
    chatStats(ids, req.user.id),
  ]);

  const chats = trips
    .map((trip) => {
      const s = stats.get(String(trip._id));
      return {
        trip,
        lastMessage: s
          ? { text: s.last.text, senderName: s.last.senderName, sender: s.last.sender, createdAt: s.last.createdAt }
          : null,
        messagesCount: s?.total || 0,
        unread: s?.unread || 0,
      };
    })
    // сначала чаты с последними сообщениями, потом — ближайшие поездки
    .sort((a, b) => {
      const ta = a.lastMessage ? new Date(a.lastMessage.createdAt) : new Date(0);
      const tb = b.lastMessage ? new Date(b.lastMessage.createdAt) : new Date(0);
      return tb - ta || new Date(a.trip.departureAt) - new Date(b.trip.departureAt);
    });

  res.json(chats);
});

/* GET /chats/unread-count — общее число непрочитанных (для бейджа в шапке) */
router.get('/unread-count', async (req, res) => {
  const ids = await myChatTripIds(req.user);
  const unread = await Message.countDocuments({ trip: { $in: ids }, readBy: { $ne: req.user.id } });
  res.json({ unread });
});

/* GET /chats/:tripId/messages?before=<ISO-дата>&limit=30 — история через REST (для Postman) */
router.get('/:tripId/messages', async (req, res) => {
  const { tripId } = req.params;
  if (!isValidId(tripId)) throw httpError(400, 'Некорректный id поездки');
  const ids = (await myChatTripIds(req.user)).map(String);
  if (req.user.role !== 'admin' && !ids.includes(tripId)) throw httpError(403, 'Нет доступа к этому чату');

  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const filter = { trip: tripId };
  if (req.query.before) filter.createdAt = { $lt: new Date(req.query.before) };
  const messages = (await Message.find(filter).sort({ createdAt: -1 }).limit(limit)).reverse();
  res.json(messages);
});

module.exports = router;
