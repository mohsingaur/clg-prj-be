const express = require('express');
const {
  calculateUserCredits,
  getUploadCreditForCategory,
  sanitizeUser,
} = require('../helpers');

function createAccountRouter(db, { requireUser, uploadDoc, uploadImage }) {
  const router = express.Router();
  router.use(requireUser);

  router.get('/dashboard', (req, res) => {
    const uid = req.user.uid;
    const docCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM files WHERE uid = ? AND ctid <> 7')
      .get(uid).cnt;
    const artCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM files WHERE uid = ? AND ctid = 7')
      .get(uid).cnt;
    const credits = calculateUserCredits(db, uid);
    const recentActivities = db
      .prepare(
        `SELECT f.fileid, f.title, f.description, f.filetmpname, f.postdate, f.ctid, f.status, f.credit, o.categoryname
         FROM files f
         LEFT JOIN od_category o ON f.ctid = o.catid
         WHERE f.uid = ?
         ORDER BY f.fileid DESC
         LIMIT 6`
      )
      .all(uid);

    res.json({
      stats: {
        documents: Number(docCount),
        articles: Number(artCount),
        messages: 0,
        totalCredits: credits.totalCredits,
      },
      recentActivities,
    });
  });

  router.get('/profile', (req, res) => {
    const user = db.prepare('SELECT * FROM od_users WHERE uid = ?').get(req.user.uid);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const credits = calculateUserCredits(db, user.uid);
    res.json({ user: sanitizeUser(user, credits) });
  });

  router.put('/profile', (req, res) => {
    const allowedFields = [
      'ufname',
      'umname',
      'ulname',
      'umobile',
      'uaddress',
      'ucity',
      'uaddpin',
      'ustate',
      'ucountry',
      'udob',
      'uoccupation',
      'gender',
    ];
    const updates = [];
    const values = [];

    for (const field of allowedFields) {
      if (req.body && req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(String(req.body[field]));
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid profile fields provided.' });
    }

    values.push(req.user.uid);
    db.prepare(`UPDATE od_users SET ${updates.join(', ')} WHERE uid = ?`).run(...values);
    const user = db.prepare('SELECT * FROM od_users WHERE uid = ?').get(req.user.uid);
    const credits = calculateUserCredits(db, user.uid);
    res.json({ user: sanitizeUser(user, credits), message: 'Profile updated successfully.' });
  });

  router.post('/profile/avatar', uploadImage.single('avatar'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an image file first.' });
    }
    db.prepare('UPDATE od_users SET udp = ?, upicsize = ?, upictype = ? WHERE uid = ?').run(
      req.file.filename,
      String(req.file.size),
      req.file.mimetype,
      req.user.uid
    );
    const user = db.prepare('SELECT * FROM od_users WHERE uid = ?').get(req.user.uid);
    const credits = calculateUserCredits(db, user.uid);
    res.json({ user: sanitizeUser(user, credits), message: 'Profile picture updated.' });
  });

  router.get('/credits', (req, res) => {
    const uid = req.user.uid;
    const credits = calculateUserCredits(db, uid);
    const uploads = db
      .prepare('SELECT fileid, title, credit, status, postdate FROM files WHERE uid = ? ORDER BY fileid DESC')
      .all(uid);
    const downloads = db
      .prepare(
        `SELECT d.did, d.fid, d.cid, d.credit, d.downloaddate, f.title
         FROM downloadstatus d
         LEFT JOIN files f ON d.fid = f.fileid
         WHERE d.uid = ?
         ORDER BY d.did DESC`
      )
      .all(uid);

    res.json({
      ...credits,
      uploads,
      downloads,
    });
  });

  // User Documents (non-articles)
  router.get('/documents', (req, res) => {
    const documents = db
      .prepare(
        `SELECT f.*, o.categoryname
         FROM files f
         LEFT JOIN od_category o ON f.ctid = o.catid
         WHERE f.uid = ? AND f.ctid <> 7
         ORDER BY f.fileid DESC`
      )
      .all(req.user.uid);
    res.json({ documents });
  });

  router.post('/documents', uploadDoc.single('file'), (req, res) => {
    const { title, categoryId, description = '', tags = '' } = req.body || {};
    if (!title || !categoryId || !req.file) {
      return res.status(400).json({ error: 'Category, document title, and file are required.' });
    }
    const catId = Number(categoryId);
    const credit = getUploadCreditForCategory(catId, db);

    const result = db
      .prepare(
        `INSERT INTO files (uid, title, description, tags, filetype, filesize, filetmpname, ctid, status, credit, url, approve, postdate)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, datetime('now'))`
      )
      .run(
        req.user.uid,
        String(title).trim(),
        String(description),
        String(tags),
        req.file.mimetype,
        req.file.size,
        req.file.filename,
        catId,
        credit,
        `documents/${req.file.filename}`
      );

    const doc = db
      .prepare('SELECT f.*, o.categoryname FROM files f LEFT JOIN od_category o ON f.ctid = o.catid WHERE f.fileid = ?')
      .get(result.lastInsertRowid);
    const credits = calculateUserCredits(db, req.user.uid);
    res.status(201).json({ document: doc, totalCredits: credits.totalCredits });
  });

  router.patch('/documents/:id/status', (req, res) => {
    const fileId = Number(req.params.id);
    const file = db.prepare('SELECT * FROM files WHERE fileid = ? AND uid = ?').get(fileId, req.user.uid);
    if (!file) return res.status(404).json({ error: 'Document not found.' });

    const nextStatus = file.status === 1 ? 0 : 1;
    db.prepare('UPDATE files SET status = ? WHERE fileid = ? AND uid = ?').run(nextStatus, fileId, req.user.uid);
    const credits = calculateUserCredits(db, req.user.uid);
    res.json({ fileid: fileId, status: nextStatus, totalCredits: credits.totalCredits });
  });

  router.patch('/documents/:id/title', (req, res) => {
    const fileId = Number(req.params.id);
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Title is required.' });

    const result = db
      .prepare('UPDATE files SET title = ? WHERE fileid = ? AND uid = ?')
      .run(title, fileId, req.user.uid);
    if (result.changes === 0) return res.status(404).json({ error: 'Document not found.' });
    res.json({ fileid: fileId, title });
  });

  router.delete('/documents/:id', (req, res) => {
    const fileId = Number(req.params.id);
    const result = db.prepare('DELETE FROM files WHERE fileid = ? AND uid = ?').run(fileId, req.user.uid);
    if (result.changes === 0) return res.status(404).json({ error: 'Document not found.' });
    const credits = calculateUserCredits(db, req.user.uid);
    res.json({ deleted: true, totalCredits: credits.totalCredits });
  });

  // User Articles (ctid = 7)
  router.get('/articles', (req, res) => {
    const articles = db
      .prepare('SELECT * FROM files WHERE uid = ? AND ctid = 7 ORDER BY fileid DESC')
      .all(req.user.uid);
    res.json({ articles });
  });

  router.post('/articles', uploadImage.single('image'), (req, res) => {
    const { title, description, tags = '' } = req.body || {};
    if (!title || !description) {
      return res.status(400).json({ error: 'Title and article content are required.' });
    }

    const filename = req.file ? req.file.filename : 'pap1.jpg';
    const mimetype = req.file ? req.file.mimetype : 'image/jpeg';
    const filesize = req.file ? req.file.size : 0;

    const result = db
      .prepare(
        `INSERT INTO files (uid, title, description, tags, filetype, filesize, filetmpname, ctid, status, credit, url, approve, postdate)
         VALUES (?, ?, ?, ?, ?, ?, ?, 7, 1, 0, ?, 1, datetime('now'))`
      )
      .run(
        req.user.uid,
        String(title).trim(),
        String(description),
        String(tags),
        mimetype,
        filesize,
        filename,
        `images/${filename}`
      );

    const article = db.prepare('SELECT * FROM files WHERE fileid = ?').get(result.lastInsertRowid);
    res.status(201).json({ article });
  });

  router.put('/articles/:id', (req, res) => {
    const fileId = Number(req.params.id);
    const { title, description, tags = '' } = req.body || {};
    if (!title || !description) {
      return res.status(400).json({ error: 'Title and content are required.' });
    }
    const result = db
      .prepare('UPDATE files SET title = ?, description = ?, tags = ? WHERE fileid = ? AND uid = ? AND ctid = 7')
      .run(String(title).trim(), String(description), String(tags), fileId, req.user.uid);
    if (result.changes === 0) return res.status(404).json({ error: 'Article not found.' });
    const article = db.prepare('SELECT * FROM files WHERE fileid = ?').get(fileId);
    res.json({ article });
  });

  router.delete('/articles/:id', (req, res) => {
    const fileId = Number(req.params.id);
    const result = db
      .prepare('DELETE FROM files WHERE fileid = ? AND uid = ? AND ctid = 7')
      .run(fileId, req.user.uid);
    if (result.changes === 0) return res.status(404).json({ error: 'Article not found.' });
    res.json({ deleted: true });
  });

  return router;
}

module.exports = { createAccountRouter };

