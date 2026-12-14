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
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s/g, '_'))
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// Liste des produits (public)
router.get('/', (req, res) => {
  const { category, q } = req.query;
  let sql = `SELECT p.*, v.shop_name FROM products p
             JOIN vendors v ON p.vendor_id = v.id
             WHERE p.status = 'active'`;
  const params = [];
  if (category) { sql += ' AND p.category = ?'; params.push(category); }
  if (q) { sql += ' AND (p.title LIKE ? OR p.description LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY p.created_at DESC LIMIT 100';
  res.json(db.prepare(sql).all(...params));
});

// Détail d'un produit
router.get('/:id', (req, res) => {
  const p = db.prepare(`SELECT p.*, v.shop_name, v.description as shop_desc, v.user_id as seller_user_id
                        FROM products p JOIN vendors v ON p.vendor_id = v.id
                        WHERE p.id = ?`).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Produit introuvable' });
  res.json(p);
});

// Publier un produit (vendeur avec abonnement actif)
router.post('/', auth, upload.single('image'), (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(req.user.id);
  if (!vendor) return res.status(403).json({ error: 'Pas de compte vendeur' });
  const now = new Date();
  if (!vendor.plan_expires_at || new Date(vendor.plan_expires_at) < now || vendor.status !== 'active') {
    return res.status(403).json({ error: 'Abonnement inactif ou expiré' });
  }
  const { title, description, price, category } = req.body;
  if (!title || !price || !category) return res.status(400).json({ error: 'Champs manquants' });
  const image = req.file ? '/uploads/' + req.file.filename : null;
  const result = db.prepare(
    'INSERT INTO products (vendor_id, title, description, price, category, image) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(vendor.id, title, description || '', price, category, image);
  res.json({ id: result.lastInsertRowid, message: 'Produit publié' });
});

// Mes produits
router.get('/mine/list', auth, (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(req.user.id);
  if (!vendor) return res.json([]);
  const products = db.prepare('SELECT * FROM products WHERE vendor_id = ? ORDER BY created_at DESC').all(vendor.id);
  res.json(products);
});

// Supprimer mon produit
router.delete('/:id', auth, (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(req.user.id);
  if (!vendor) return res.status(403).json({ error: 'Accès refusé' });
  db.prepare('DELETE FROM products WHERE id = ? AND vendor_id = ?').run(req.params.id, vendor.id);
  res.json({ message: 'Supprimé' });
});

module.exports = router;