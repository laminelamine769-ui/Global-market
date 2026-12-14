const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../db');
const { auth, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

// Inscription
router.post('/register', (req, res) => {
  const { name, email, phone, password, shop_name } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Champs manquants' });
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(400).json({ error: 'Email déjà utilisé' });
  const hash = bcrypt.hashSync(password, 10);
  const result = db.prepare('INSERT INTO users (name, email, phone, password) VALUES (?, ?, ?, ?)')
    .run(name, email, phone || null, hash);
  const userId = result.lastInsertRowid;

  // Créer automatiquement une fiche vendeur
  db.prepare('INSERT INTO vendors (user_id, shop_name, status) VALUES (?, ?, ?)')
    .run(userId, shop_name || name, 'pending');

  const token = jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: userId, name, email, role: 'user' } });
});

// Connexion
router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(400).json({ error: 'Email ou mot de passe incorrect' });
  if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: 'Email ou mot de passe incorrect' });
  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

// Profil
router.get('/me', auth, (req, res) => {
  const vendor = db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(req.user.id);
  res.json({ user: req.user, vendor });
});

module.exports = router;