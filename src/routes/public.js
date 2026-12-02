const express = require('express');
const { signToken, hashPassword, verifyPassword } = require('../auth');
const {
  calculateUserCredits,
  sanitizeUser,
  enrichDocumentRows,
  resolveStoredFile,
} = require('../helpers');

function createPublicRouter(db, { requireUser, optionalUser, documentDirs, imageDirs }) {
  const router = express.Router();

  // Auth routes
  router.post('/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    const user = db
      .prepare('SELECT * FROM od_users WHERE (username = ? OR uemail = ?) AND ustatus = 1')
      .get(username.trim(), username.trim());

    if (!user || !verifyPassword(password, user.upwd, user.upwd1)) {
      return res.status(401).json({ error: 'Wrong username or password.' });
    }

    const credits = calculateUserCredits(db, user.uid);
    const token = signToken({ role: 'user', uid: user.uid, username: user.username });
    return res.json({ token, user: sanitizeUser(user, credits) });
  });

  router.post('/auth/signup', (req, res) => {
    const { username, email, password, confirmPassword } = req.body || {};
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Username, email, and password are required.' });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const existing = db.prepare('SELECT uid FROM od_users WHERE username = ?').get(username.trim());
    if (existing) {
      return res.status(409).json({ error: 'Username already registered. Try another username.' });
    }

    const pwdHash = hashPassword(password);
    const result = db
      .prepare(
        `INSERT INTO od_users (uemail, username, upwd, upwd1, udp, uaccopendate, ustatus, fcredits)
         VALUES (?, ?, ?, ?, 'userpic.png', date('now'), 1, 50)`
      )
      .run(email.trim(), username.trim(), pwdHash, confirmPassword);

    const user = db.prepare('SELECT * FROM od_users WHERE uid = ?').get(result.lastInsertRowid);
    const credits = calculateUserCredits(db, user.uid);
    const token = signToken({ role: 'user', uid: user.uid, username: user.username });
    return res.status(201).json({
      message: 'Thank you for registering with Documento.',
      token,
      user: sanitizeUser(user, credits),
    });
  });

  router.get('/auth/check-username', (req, res) => {
    const uname = String(req.query.username || '').trim();
    if (!uname) return res.json({ available: false });
    const existing = db.prepare('SELECT uid FROM od_users WHERE username = ?').get(uname);
    return res.json({ available: !existing });
  });

  router.post('/auth/forgot-password', (req, res) => {
    const { username, email } = req.body || {};
    if (!username || !email) {
      return res.status(400).json({ error: 'Username and email are required.' });
    }
    const user = db
      .prepare('SELECT uid, uemail FROM od_users WHERE username = ? AND uemail = ?')
      .get(username.trim(), email.trim());
    if (!user) {
      return res.status(404).json({ error: 'No matching account found for that username and email.' });
    }
    return res.json({ message: `Password reset instructions prepared for ${user.uemail}.` });
  });

  router.get('/auth/me', requireUser, (req, res) => {
    const user = db.prepare('SELECT * FROM od_users WHERE uid = ?').get(req.user.uid);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const credits = calculateUserCredits(db, user.uid);
    return res.json({ user: sanitizeUser(user, credits) });
  });

  // Categories
  router.get('/categories', (_req, res) => {
    const categories = db.prepare('SELECT * FROM od_category ORDER BY catid ASC').all();
    res.json({ categories });
  });

  // Live search
  router.get('/documents/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ results: [], total: 0 });
    const like = `%${q}%`;
    const results = db
      .prepare(
        `SELECT f.fileid, f.title, f.filetmpname, f.ctid, f.postdate, s.sname, o.categoryname
         FROM files f
         LEFT JOIN subjects s ON f.subjectid = s.sid
         LEFT JOIN od_category o ON f.ctid = o.catid
         WHERE f.status = 1 AND f.approve = 1 AND (f.title LIKE ? OR f.tags LIKE ? OR s.sname LIKE ?)
         ORDER BY f.postdate DESC
         LIMIT 15`
      )
      .all(like, like, like);
    res.json({ results, total: results.length });
  });

  // Public document feed
  router.get('/documents', (req, res) => {
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const q = String(req.query.q || '').trim();

    const conditions = ['f.status = 1', 'f.approve = 1'];
    const params = [];

    if (categoryId) {
      conditions.push('f.ctid = ?');
      params.push(categoryId);
    }
    if (q) {
      conditions.push('(f.title LIKE ? OR f.description LIKE ? OR f.tags LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM files f ${whereClause}`).get(...params);

    const rows = db
      .prepare(
        `SELECT f.*, c.c_name, s.sname, u.username, u.udp, o.categoryname
         FROM files f
         LEFT JOIN course c ON f.courseid = c.cid
         LEFT JOIN subjects s ON f.subjectid = s.sid
         LEFT JOIN od_category o ON f.ctid = o.catid
         LEFT JOIN od_users u ON f.uid = u.uid
         ${whereClause}
         ORDER BY f.postdate DESC, f.fileid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    res.json({
      documents: enrichDocumentRows(db, rows),
      total: Number(totalRow?.cnt || 0),
      limit,
      offset,
    });
  });

  // Single document by fileid or filetmpname
  router.get('/documents/:identifier', optionalUser, (req, res) => {
    const { identifier } = req.params;
    const isNumeric = /^\d+$/.test(identifier);
    const row = db
      .prepare(
        `SELECT f.*, c.c_name, s.sname, u.username, u.udp, o.categoryname
         FROM files f
         LEFT JOIN course c ON f.courseid = c.cid
         LEFT JOIN subjects s ON f.subjectid = s.sid
         LEFT JOIN od_category o ON f.ctid = o.catid
         LEFT JOIN od_users u ON f.uid = u.uid
         WHERE ${isNumeric ? 'f.fileid = ?' : 'f.filetmpname = ?'}
         LIMIT 1`
      )
      .get(isNumeric ? Number(identifier) : identifier);

    if (!row) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    if (row.status === 0 && (!req.user || req.user.uid !== row.uid)) {
      return res.status(403).json({ error: 'This document is private.' });
    }

    const [enriched] = enrichDocumentRows(db, [row]);
    res.json({ document: enriched });
  });

  // Upvote
  router.post('/documents/:id/upvote', requireUser, (req, res) => {
    const fileId = Number(req.params.id);
    const exists = db.prepare('SELECT fileid FROM files WHERE fileid = ?').get(fileId);
    if (!exists) return res.status(404).json({ error: 'Document not found.' });

    const already = db
      .prepare('SELECT upvoteid FROM upvote WHERE uid = ? AND fid = ?')
      .get(req.user.uid, fileId);
    if (already) {
      return res.status(409).json({ error: 'You already liked this document.', alreadyLiked: true });
    }

    db.prepare('INSERT INTO upvote (uid, fid, count) VALUES (?, ?, 1)').run(req.user.uid, fileId);
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM upvote WHERE fid = ?').get(fileId);
    res.json({ upvotes: Number(countRow.cnt) });
  });

  // Downvote
  router.post('/documents/:id/downvote', requireUser, (req, res) => {
    const fileId = Number(req.params.id);
    const exists = db.prepare('SELECT fileid FROM files WHERE fileid = ?').get(fileId);
    if (!exists) return res.status(404).json({ error: 'Document not found.' });

    const already = db
      .prepare('SELECT downid FROM downvote WHERE uid = ? AND fid = ?')
      .get(req.user.uid, fileId);
    if (already) {
      return res.status(409).json({ error: 'You already disliked this document.', alreadyDisliked: true });
    }

    db.prepare('INSERT INTO downvote (uid, fid, dcount) VALUES (?, ?, 1)').run(req.user.uid, fileId);
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM downvote WHERE fid = ?').get(fileId);
    res.json({ downvotes: Number(countRow.cnt) });
  });

  // Comments
  router.post('/documents/:id/comments', requireUser, (req, res) => {
    const fileId = Number(req.params.id);
    const text = String(req.body?.commentText || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Please write a comment before posting.' });
    }
    const exists = db.prepare('SELECT fileid FROM files WHERE fileid = ?').get(fileId);
    if (!exists) return res.status(404).json({ error: 'Document not found.' });

    const result = db
      .prepare("INSERT INTO comments (uid, fid, comment_text, comdate) VALUES (?, ?, ?, date('now'))")
      .run(req.user.uid, fileId, text);

    const comment = db
      .prepare(
        `SELECT c.comid, c.uid, c.fid, c.comment_text, c.comdate, u.username
         FROM comments c LEFT JOIN od_users u ON c.uid = u.uid WHERE c.comid = ?`
      )
      .get(result.lastInsertRowid);

    res.status(201).json({ comment });
  });

  // Download with credit verification & debit logging
  router.post('/documents/:id/download', requireUser, (req, res) => {
    const fileId = Number(req.params.id);
    const file = db.prepare('SELECT * FROM files WHERE fileid = ?').get(fileId);
    if (!file) return res.status(404).json({ error: 'Document not found.' });

    const credits = calculateUserCredits(db, req.user.uid);
    const requiredCredit = Number(file.credit || 0);

    if (requiredCredit > 0 && credits.totalCredits < requiredCredit) {
      return res.status(403).json({
        error: 'Short of credit points. Please upload documents to earn more credits.',
        totalCredits: credits.totalCredits,
        requiredCredit,
      });
    }

    db.prepare(
      "INSERT INTO downloadstatus (uid, fid, cid, credit, downloaddate) VALUES (?, ?, ?, ?, date('now'))"
    ).run(req.user.uid, file.fileid, Number(file.ctid || 0), requiredCredit);

    const updatedCredits = calculateUserCredits(db, req.user.uid);
    res.json({
      downloadUrl: `/api/files/documents/${encodeURIComponent(file.filetmpname)}?download=1`,
      totalCredits: updatedCredits.totalCredits,
    });
  });

  // Contact form
  router.post('/contact', (req, res) => {
    const { name, email, message } = req.body || {};
    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }
    db.prepare("INSERT INTO queries (name, email, message, querydate) VALUES (?, ?, ?, date('now'))").run(
      String(name).trim(),
      String(email).trim(),
      String(message).trim()
    );
    res.status(201).json({ message: 'Thanks! Our contact team will connect with you shortly.' });
  });

  // Serve stored document or image files (checks uploads first, then legacy directories)
  router.get('/files/documents/:filename', (req, res) => {
    const filePath = resolveStoredFile(req.params.filename, [...documentDirs, ...imageDirs]);
    if (!filePath) return res.status(404).json({ error: 'File not found.' });
    if (req.query.download === '1') {
      return res.download(filePath, req.params.filename);
    }
    return res.sendFile(filePath);
  });

  router.get('/files/images/:filename', (req, res) => {
    const filePath = resolveStoredFile(req.params.filename, [...imageDirs, ...documentDirs]);
    if (!filePath) return res.status(404).json({ error: 'Image not found.' });
    return res.sendFile(filePath);
  });

  return router;
}

module.exports = { createPublicRouter };

