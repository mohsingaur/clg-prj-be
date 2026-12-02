const express = require('express');
const path = require('node:path');
const { signToken, hashPassword, verifyPassword } = require('../auth');
const { sanitizeAdmin, getUploadCreditForCategory } = require('../helpers');

function createAdminRouter(db, { requireAdmin, uploadDoc, uploadImage }) {
  const router = express.Router();

  // Admin auth
  router.post('/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    const admin = db
      .prepare('SELECT * FROM administrator WHERE username = ? AND status = 1')
      .get(username.trim());
    if (!admin || !verifyPassword(password, admin.password, admin.password1)) {
      return res.status(401).json({ error: 'Enter correct username or password.' });
    }
    const token = signToken({ role: 'admin', admnid: admin.admnid, username: admin.username });
    res.json({ token, admin: sanitizeAdmin(admin) });
  });

  router.post('/auth/register', (req, res) => {
    const { username, fullname = '', email, mobileno = '', password } = req.body || {};
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Username, email, and password are required.' });
    }
    const existing = db.prepare('SELECT admnid FROM administrator WHERE username = ?').get(username.trim());
    if (existing) {
      return res.status(409).json({ error: 'Admin username already registered.' });
    }
    const pwdHash = hashPassword(password);
    db.prepare(
      `INSERT INTO administrator (username, fullname, email, mobileno, status, joiningdate, password, password1)
       VALUES (?, ?, ?, ?, 1, date('now'), ?, '')`
    ).run(username.trim(), fullname.trim(), email.trim(), mobileno.trim(), pwdHash);

    res.status(201).json({ message: 'Thanks for registration. You can now log in.' });
  });

  router.get('/auth/check-username', (req, res) => {
    const uname = String(req.query.username || '').trim();
    if (!uname) return res.json({ available: false });
    const existing = db.prepare('SELECT admnid FROM administrator WHERE username = ?').get(uname);
    res.json({ available: !existing });
  });

  router.post('/auth/forgot-password', (req, res) => {
    const { username, email } = req.body || {};
    if (!username || !email) {
      return res.status(400).json({ error: 'Username and email are required.' });
    }
    const admin = db
      .prepare('SELECT admnid, email FROM administrator WHERE username = ? AND email = ?')
      .get(username.trim(), email.trim());
    if (!admin) {
      return res.status(404).json({ error: 'Wrong username or email.' });
    }
    res.json({ message: `Password recovery details sent to ${admin.email}.` });
  });

  // Protected admin endpoints below
  router.use(requireAdmin);

  router.get('/auth/me', (req, res) => {
    const admin = db.prepare('SELECT * FROM administrator WHERE admnid = ?').get(req.admin.admnid);
    if (!admin) return res.status(404).json({ error: 'Admin not found.' });
    res.json({ admin: sanitizeAdmin(admin) });
  });

  router.get('/overview', (_req, res) => {
    const papers = db.prepare('SELECT COUNT(*) AS cnt FROM files').get().cnt;
    const pendingPapers = db.prepare('SELECT COUNT(*) AS cnt FROM files WHERE approve = 0').get().cnt;
    const faculties = db.prepare('SELECT COUNT(*) AS cnt FROM faculties').get().cnt;
    const courses = db.prepare('SELECT COUNT(*) AS cnt FROM course').get().cnt;
    const subjects = db.prepare('SELECT COUNT(*) AS cnt FROM subjects').get().cnt;
    const users = db.prepare('SELECT COUNT(*) AS cnt FROM od_users').get().cnt;
    const queries = db.prepare('SELECT COUNT(*) AS cnt FROM queries').get().cnt;
    res.json({
      stats: { papers, pendingPapers, faculties, courses, subjects, users, queries },
    });
  });

  // Papers management
  router.get('/papers', (_req, res) => {
    const papers = db
      .prepare(
        `SELECT f.*, s.sname, c.c_name, u.username, d.categoryname
         FROM files f
         LEFT JOIN course c ON f.courseid = c.cid
         LEFT JOIN subjects s ON s.sid = f.subjectid
         LEFT JOIN od_users u ON f.uid = u.uid
         LEFT JOIN od_category d ON d.catid = f.ctid
         ORDER BY f.fileid DESC`
      )
      .all()
      .map((row) => ({ ...row, username: row.username || 'Admin' }));
    res.json({ papers });
  });

  router.post('/papers', uploadDoc.single('paper'), (req, res) => {
    const {
      title,
      description = '',
      categoryId,
      courseId = 0,
      subjectId = 0,
      semester = 0,
      year = new Date().getFullYear(),
      status = 1,
    } = req.body || {};

    if (!title || !categoryId || !req.file) {
      return res.status(400).json({ error: 'Title, category, and paper file are required.' });
    }

    const catId = Number(categoryId);
    const credit = getUploadCreditForCategory(catId, db);
    const ext = path.extname(req.file.originalname).replace('.', '') || req.file.mimetype;

    const result = db
      .prepare(
        `INSERT INTO files (uid, title, description, filetmpname, filesize, ctid, credit, url, year, semester, filetype, courseid, subjectid, status, approve, postdate)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))`
      )
      .run(
        String(title).trim(),
        String(description),
        req.file.filename,
        req.file.size,
        catId,
        credit,
        `documents/${req.file.filename}`,
        Number(year) || 0,
        Number(semester) || 0,
        ext,
        Number(courseId) || 0,
        Number(subjectId) || 0,
        Number(status) === 0 ? 0 : 1
      );

    const paper = db.prepare('SELECT * FROM files WHERE fileid = ?').get(result.lastInsertRowid);
    res.status(201).json({ paper, message: 'Paper saved successfully.' });
  });

  router.put('/papers/:id', (req, res) => {
    const fileId = Number(req.params.id);
    const { title, description, categoryId, courseId, subjectId, semester, year } = req.body || {};
    const existing = db.prepare('SELECT * FROM files WHERE fileid = ?').get(fileId);
    if (!existing) return res.status(404).json({ error: 'Paper not found.' });

    db.prepare(
      `UPDATE files
       SET title = ?, description = ?, ctid = ?, courseid = ?, subjectid = ?, semester = ?, year = ?
       WHERE fileid = ?`
    ).run(
      title !== undefined ? String(title).trim() : existing.title,
      description !== undefined ? String(description) : existing.description,
      categoryId !== undefined ? Number(categoryId) : existing.ctid,
      courseId !== undefined ? Number(courseId) : existing.courseid,
      subjectId !== undefined ? Number(subjectId) : existing.subjectid,
      semester !== undefined ? Number(semester) : existing.semester,
      year !== undefined ? Number(year) : existing.year,
      fileId
    );

    const updated = db.prepare('SELECT * FROM files WHERE fileid = ?').get(fileId);
    res.json({ paper: updated });
  });

  router.patch('/papers/:id/approve', (req, res) => {
    const fileId = Number(req.params.id);
    const paper = db.prepare('SELECT fileid, approve FROM files WHERE fileid = ?').get(fileId);
    if (!paper) return res.status(404).json({ error: 'Paper not found.' });
    const nextApprove = paper.approve === 1 ? 0 : 1;
    db.prepare('UPDATE files SET approve = ? WHERE fileid = ?').run(nextApprove, fileId);
    res.json({ fileid: fileId, approve: nextApprove });
  });

  router.delete('/papers/:id', (req, res) => {
    const fileId = Number(req.params.id);
    const result = db.prepare('DELETE FROM files WHERE fileid = ?').run(fileId);
    if (result.changes === 0) return res.status(404).json({ error: 'Paper not found.' });
    res.json({ deleted: true });
  });

  // Faculties
  router.get('/faculties', (_req, res) => {
    const faculties = db.prepare('SELECT * FROM faculties ORDER BY fid ASC').all();
    res.json({ faculties });
  });

  router.post('/faculties', (req, res) => {
    const { facultyname, fac_status = 1 } = req.body || {};
    if (!facultyname) return res.status(400).json({ error: 'Faculty name is required.' });
    const result = db
      .prepare('INSERT INTO faculties (facultyname, fac_status) VALUES (?, ?)')
      .run(String(facultyname).trim(), Number(fac_status) === 0 ? 0 : 1);
    const faculty = db.prepare('SELECT * FROM faculties WHERE fid = ?').get(result.lastInsertRowid);
    res.status(201).json({ faculty });
  });

  router.patch('/faculties/:id/status', (req, res) => {
    const fid = Number(req.params.id);
    const row = db.prepare('SELECT fid, fac_status FROM faculties WHERE fid = ?').get(fid);
    if (!row) return res.status(404).json({ error: 'Faculty not found.' });
    const next = row.fac_status === 1 ? 0 : 1;
    db.prepare('UPDATE faculties SET fac_status = ? WHERE fid = ?').run(next, fid);
    res.json({ fid, fac_status: next });
  });

  // Courses
  router.get('/courses', (req, res) => {
    const fid = req.query.fid ? Number(req.query.fid) : null;
    const courses = fid
      ? db
        .prepare(
          `SELECT c.*, f.facultyname FROM course c LEFT JOIN faculties f ON c.fid = f.fid WHERE c.fid = ? ORDER BY c.cid ASC`
        )
        .all(fid)
      : db
        .prepare(
          `SELECT c.*, f.facultyname FROM course c LEFT JOIN faculties f ON c.fid = f.fid ORDER BY c.cid ASC`
        )
        .all();
    res.json({ courses });
  });

  router.post('/courses', uploadImage.single('image'), (req, res) => {
    const { c_name, fid = 0, lid = 0, crs_status = 1 } = req.body || {};
    if (!c_name) return res.status(400).json({ error: 'Course name is required.' });
    const imgName = req.file ? req.file.filename : '';
    const mimeType = req.file ? req.file.mimetype : '';
    const result = db
      .prepare(
        'INSERT INTO course (c_name, crs_image, mime_type, fid, lid, crs_status) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        String(c_name).trim(),
        imgName,
        mimeType,
        Number(fid) || 0,
        Number(lid) || 0,
        Number(crs_status) === 0 ? 0 : 1
      );
    const course = db.prepare('SELECT * FROM course WHERE cid = ?').get(result.lastInsertRowid);
    res.status(201).json({ course });
  });

  router.patch('/courses/:id/status', (req, res) => {
    const cid = Number(req.params.id);
    const row = db.prepare('SELECT cid, crs_status FROM course WHERE cid = ?').get(cid);
    if (!row) return res.status(404).json({ error: 'Course not found.' });
    const next = row.crs_status === 1 ? 0 : 1;
    db.prepare('UPDATE course SET crs_status = ? WHERE cid = ?').run(next, cid);
    res.json({ cid, crs_status: next });
  });

  // Subjects
  router.get('/subjects', (req, res) => {
    const cid = req.query.cid ? Number(req.query.cid) : null;
    const subjects = cid
      ? db
        .prepare(
          `SELECT s.*, c.c_name FROM subjects s LEFT JOIN course c ON s.cid = c.cid WHERE s.cid = ? ORDER BY s.sid ASC`
        )
        .all(cid)
      : db
        .prepare(
          `SELECT s.*, c.c_name FROM subjects s LEFT JOIN course c ON s.cid = c.cid ORDER BY s.sid ASC`
        )
        .all();
    res.json({ subjects });
  });

  router.post('/subjects', (req, res) => {
    const { sname, cid = 0, sub_status = 1 } = req.body || {};
    if (!sname) return res.status(400).json({ error: 'Subject name is required.' });
    const result = db
      .prepare('INSERT INTO subjects (sname, cid, sub_status) VALUES (?, ?, ?)')
      .run(String(sname).trim(), Number(cid) || 0, Number(sub_status) === 0 ? 0 : 1);
    const subject = db.prepare('SELECT * FROM subjects WHERE sid = ?').get(result.lastInsertRowid);
    res.status(201).json({ subject });
  });

  router.patch('/subjects/:id/status', (req, res) => {
    const sid = Number(req.params.id);
    const row = db.prepare('SELECT sid, sub_status FROM subjects WHERE sid = ?').get(sid);
    if (!row) return res.status(404).json({ error: 'Subject not found.' });
    const next = row.sub_status === 1 ? 0 : 1;
    db.prepare('UPDATE subjects SET sub_status = ? WHERE sid = ?').run(next, sid);
    res.json({ sid, sub_status: next });
  });

  // Contact queries
  router.get('/queries', (_req, res) => {
    const queries = db.prepare('SELECT * FROM queries ORDER BY qid DESC').all();
    res.json({ queries });
  });

  // Users

  router.get('/users', (_req, res) => {
    const users = db.prepare('SELECT * FROM od_users ORDER BY uid DESC').all();
    res.json({ users });
  });

  router.patch('/users/:id/status', (req, res) => {
    const uid = Number(req.params.id);
    const row = db.prepare('SELECT uid, ustatus FROM od_users WHERE uid = ?').get(uid);
    if (!row) return res.status(404).json({ error: 'User not found.' });
    const next = row.ustatus === 1 ? 0 : 1;
    db.prepare('UPDATE od_users SET ustatus = ? WHERE uid = ?').run(next, uid);
    res.json({ uid, ustatus: next });
  });

  return router;
}

module.exports = { createAdminRouter };

