const express = require('express');
const Notification = require('../models/Notification');
const { requireAuth } = require('../middleware/auth');
const { httpError, isValidId } = require('../utils/http');

const router = express.Router();
router.use(requireAuth);

/* GET /notifications — последние 30 уведомлений + количество непрочитанных */
router.get('/', async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(30),
    Notification.countDocuments({ user: req.user.id, read: false }),
  ]);
  res.json({ items, unread });
});

/* PATCH /notifications/read-all — отметить все прочитанными */
router.patch('/read-all', async (req, res) => {
  const result = await Notification.updateMany({ user: req.user.id, read: false }, { read: true });
  res.json({ updated: result.modifiedCount });
});

/* PATCH /notifications/:id/read — отметить одно прочитанным */
router.patch('/:id/read', async (req, res) => {
  if (!isValidId(req.params.id)) throw httpError(400, 'Некорректный id уведомления');
  const doc = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { read: true },
    { returnDocument: 'after' }
  );
  if (!doc) throw httpError(404, 'Уведомление не найдено');
  res.json(doc);
});

/* DELETE /notifications — очистить все */
router.delete('/', async (req, res) => {
  const result = await Notification.deleteMany({ user: req.user.id });
  res.json({ deleted: result.deletedCount });
});

module.exports = router;
