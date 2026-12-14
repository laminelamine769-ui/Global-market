const express = require('express');
const { db } = require('../db');
const { adminAuth } = require('../middleware/auth');

const router = express.Router();

// Stats
router.get('/stats', adminAuth, (req, res) => {
  const users = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const vendors = db.prepare('SELECT COUNT(*) as c FROM vendors').get().c;
  const products = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
  const pending = db.prepare("SELECT COUNT(*) as c FROM subscriptions WHERE status = 'pending'").get().c;
  res.json({ users, vendors, products, pending });
});

// Liste abonnements en attente
router.get('/subscriptions/pending', adminAuth, (req, res) => {
  const subs = db.prepare(`
    SELECT s.*, v.shop_name, u.name as seller_name, u.email as seller_email, u.phone as seller_phone
    FROM subscriptions s
    JOIN vendors v ON s.vendor_id = v.id
    JOIN users u ON v.user_id = u.id
    WHERE s.status = 'pending'
    ORDER BY s.created_at DESC
  `).all();
  res.json(subs);
});

// Valider un abonnement
router.post('/subscriptions/:id/validate', adminAuth, (req, res) => {
  const sub = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(req.params.id);
  if (!sub) return res.status(404).json({ error: 'Introuvable' });
  const PLANS = require('./subscriptions').PLANS;
  const plan = PLANS[sub.plan];
  const now = new Date();
  const expires = new Date(now.getTime() + plan.days * 24 * 60 * 60 * 1000);
  db.prepare("UPDATE subscriptions SET status = 'approved', validated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(sub.id);
  db.prepare("UPDATE vendors SET status = 'active', plan = ?, plan_expires_at = ? WHERE id = ?")
    .run(sub.plan, expires.toISOString(), sub.vendor_id);
  res.json({ message: 'Abonnement validé' });
});

// Refuser
router.post('/subscriptions/:id/reject', adminAuth, (req, res) => {
  db.prepare("UPDATE subscriptions SET status = 'rejected' WHERE id = ?").run(req.params.id);
  res.json({ message: 'Refusé' });
});

// Liste vendeurs
router.get('/vendors', adminAuth, (req, res) => {
  const vendors = db.prepare(`
    SELECT v.*, u.name, u.email, u.phone
    FROM vendors v JOIN users u ON v.user_id = u.id
    ORDER BY v.created_at DESC
  `).all();
  res.json(vendors);
});

// Toggle vendeur actif/inactif
router.post('/vendors/:id/toggle', adminAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM vendors WHERE id = ?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Introuvable' });
  const newStatus = v.status === 'active' ? 'suspended' : 'active';
  db.prepare('UPDATE vendors SET status = ? WHERE id = ?').run(newStatus, v.id);
  res.json({ status: newStatus });
});

// Liste produits (pour modération)
router.get('/products', adminAuth, (req, res) => {
  const products = db.prepare(`
    SELECT p.*, v.shop_name FROM products p JOIN vendors v ON p.vendor_id = v.id
    ORDER BY p.created_at DESC LIMIT 200
  `).all();
  res.json(products);
});

// Masquer/supprimer un produit
router.post('/products/:id/hide', adminAuth, (req, res) => {
  db.prepare("UPDATE products SET status = 'hidden' WHERE id = ?").run(req.params.id);
  res.json({ message: 'Masqué' });
});

router.delete('/products/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ message: 'Supprimé' });
});

module.exports = router;