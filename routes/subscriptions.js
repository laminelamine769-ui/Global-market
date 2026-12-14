const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db } = require('../db');
const { auth } = require('../middleware/auth');

const router = express.Router();

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, 'sub-' + Date.now() + '-' + file.originalname.replace(/\s/g, '_'))
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

const PLANS = {
  '1w':  { days: 7,  price: 1500, max: 5  },
  '2w':  { days: 14, price: 2000, max: 10 },
  '3w':  { days: 21, price: 2300, max: 15 },
  '1m':  { days: 30, price: 2500, max: 30 }
};

router.get('/plans', (req, res) => res.json(PLANS));

// Envoyer une demande d'abonnement (avec capture)
router.post('/submit', auth, upload.single('screenshot'), (req, res) => {
  const { plan } = req.body;
  if (!PLANS[plan]) return res.status(400).json({ error: 'Plan invalide' });
  if (!req.file) return res.status(400).json({ error: 'Capture requise' });
  const vendor = db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(req.user.id);
  if (!vendor) return res.status(403).json({ error: 'Pas de compte vendeur' });
  const screenshot = '/uploads/' + req.file.filename;
  const result = db.prepare(
    'INSERT INTO subscriptions (vendor_id, plan, amount, screenshot) VALUES (?, ?, ?, ?)'
  ).run(vendor.id, plan, PLANS[plan].price, screenshot);
  res.json({ id: result.lastInsertRowid, message: 'Demande envoyée. En attente de validation.' });
});

// Mes abonnements
router.get('/mine', auth, (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(req.user.id);
  if (!vendor) return res.json([]);
  const subs = db.prepare('SELECT * FROM subscriptions WHERE vendor_id = ? ORDER BY created_at DESC').all(vendor.id);
  res.json(subs);
});

module.exports = router;
module.exports.PLANS = PLANS;