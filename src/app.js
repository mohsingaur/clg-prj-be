const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs');
const { createDatabase } = require('./db');
const { verifyToken } = require('./auth');
const { createPublicRouter } = require('./routes/public');
const { createAccountRouter } = require('./routes/account');
const { createAdminRouter } = require('./routes/admin');

function extractBearer(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function makeUploadMiddleware(destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destDir),
    filename: (_req, file, cb) => {
      const safeOriginal = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${Math.floor(Math.random() * 10000)}-${safeOriginal}`);
    },
  });
  return multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });
}

function createApp(options = {}) {
  const db = options.db || createDatabase(options.dbPath);

  const uploadDocsDir = options.uploadDocsDir || path.resolve(__dirname, '../uploads/documents');
  const uploadImagesDir = options.uploadImagesDir || path.resolve(__dirname, '../uploads/images');
  const legacyDocsDir = path.resolve(__dirname, '../../documents');
  const legacyImagesDir = path.resolve(__dirname, '../../images');

  const uploadDoc = makeUploadMiddleware(uploadDocsDir);
  const uploadImage = makeUploadMiddleware(uploadImagesDir);

  function optionalUser(req, _res, next) {
    const token = extractBearer(req);
    const payload = verifyToken(token);
    if (payload && payload.role === 'user') {
      req.user = payload;
    }
    next();
  }

  function requireUser(req, res, next) {
    const token = extractBearer(req);
    const payload = verifyToken(token);
    if (!payload || payload.role !== 'user') {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    req.user = payload;
    next();
  }

  function requireAdmin(req, res, next) {
    const token = extractBearer(req);
    const payload = verifyToken(token);
    if (!payload || payload.role !== 'admin') {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    req.admin = payload;
    next();
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'documento-backend' });
  });

  app.use(
    '/api',
    createPublicRouter(db, {
      requireUser,
      optionalUser,
      documentDirs: [uploadDocsDir, legacyDocsDir],
      imageDirs: [uploadImagesDir, legacyImagesDir],
    })
  );

  app.use('/api/account', createAccountRouter(db, { requireUser, uploadDoc, uploadImage }));
  app.use('/api/admin', createAdminRouter(db, { requireAdmin, uploadDoc, uploadImage }));

  // Serve built Angular app in production if present
  const distBrowserDir = path.resolve(__dirname, '../../frontend/dist/frontend/browser');
  if (fs.existsSync(distBrowserDir)) {
    app.use(express.static(distBrowserDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distBrowserDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return { app, db };
}

module.exports = { createApp };

