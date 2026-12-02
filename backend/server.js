const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const { createClient: createLibsqlClient } = require('@libsql/client');

// Validate required JWT signing secret at startup (no hardcoded fallback)
const JWT_SECRET = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';
const KNOWN_INSECURE_SECRETS = new Set([
  'civicfix_secure_jwt_secret_key_2026',
  'civicfix_secret_key_change_in_production_2026',
  'secret',
  'changeme',
  'your-secret-key',
  'replace-with-a-cryptographically-random-32-plus-char-secret'
]);
if (!JWT_SECRET || JWT_SECRET.length < 32 || KNOWN_INSECURE_SECRETS.has(JWT_SECRET)) {
  console.error('[FATAL] Invalid or missing JWT_SECRET. Provide a strong JWT_SECRET (minimum 32 characters) via environment variables.');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;
const isVercelRuntime = Boolean(process.env.VERCEL);

// Proxy trust configuration (set TRUST_PROXY=1 when behind Nginx/Render/Vercel/Cloudflare; false locally)
const parseTrustProxy = (rawVal) => {
  if (!rawVal) return isVercelRuntime ? 1 : false;
  const val = String(rawVal).trim().toLowerCase();
  if (val === 'false' || val === '0' || val === '') return false;
  if (val === 'true') return true;
  const hops = Number(val);
  if (Number.isInteger(hops) && hops >= 0) return hops;
  return val;
};
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

// Security Headers via Helmet (cross-origin resource policy allows /uploads image embeds from configured frontend origin)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// Restricted CORS whitelist driven explicitly by environment variable CLIENT_ORIGIN & deployment host origins
const defaultDevOrigins = ['http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:3000', 'http://127.0.0.1:5173'];
const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .filter(Boolean)
  .map((host) => `https://${host.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`);
const configuredOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter((origin) => origin && origin !== '*');

const allowedOrigins = Array.from(new Set([...defaultDevOrigins, ...vercelOrigins, ...configuredOrigins]));

app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser clients (no Origin header) cleanly
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.trim().replace(/\/+$/, '');
    // Allow explicitly configured origins, local dev servers, or HTTPS *.onrender.com / *.vercel.app domains
    if (
      allowedOrigins.includes(normalizedOrigin) ||
      (normalizedOrigin.startsWith('https://') &&
        (normalizedOrigin.endsWith('.onrender.com') || normalizedOrigin.endsWith('.vercel.app')))
    ) {
      return callback(null, true);
    }
    const corsError = new Error('Origin not allowed by CORS policy');
    corsError.statusCode = 403;
    return callback(corsError);
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));

// Ensure SQLite schema & seed data are initialized before handling API requests (serverless safe)
let dbInitPromise = null;
const ensureDbInitialized = () => {
  if (!dbInitPromise) {
    dbInitPromise = initDatabase().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
};

app.use('/api', async (req, res, next) => {
  try {
    await ensureDbInitialized();
    return next();
  } catch (err) {
    return sendServerError(res, err, 'DB_INIT');
  }
});

// Authentication & Recovery Rate Limiters
const createAuthLimiter = (windowMs, max, errorMessage) => rateLimit({
  windowMs,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: errorMessage }
});

const authLoginLimiter = createAuthLimiter(
  15 * 60 * 1000,
  Number(process.env.LOGIN_RATE_LIMIT_MAX) || 10,
  'Too many login attempts from this IP. Please try again after 15 minutes.'
);

const authRegisterLimiter = createAuthLimiter(
  60 * 60 * 1000,
  Number(process.env.REGISTER_RATE_LIMIT_MAX) || 15,
  'Too many registration attempts from this IP. Please try again later.'
);

const passwordRecoveryLimiter = createAuthLimiter(
  15 * 60 * 1000,
  Number(process.env.RECOVERY_RATE_LIMIT_MAX) || 5,
  'Too many password recovery attempts. Please try again later.'
);

// Centralized Safe Server Error Logger & Responder
const logServerError = (req, err, context = 'API') => {
  const routeInfo = req ? `${req.method} ${req.originalUrl}` : context;
  console.error(`[CivicFix Error] (${routeInfo}):`, err?.code || 'ERR', err?.message || err);
  if (process.env.NODE_ENV !== 'production' && err?.stack) {
    console.error(err.stack);
  }
};

const sendServerError = (res, err, context = 'API') => {
  logServerError(res.req, err, context);
  const errMsg = String(err?.message || '');
  if (
    err &&
    (err.code === 'SQLITE_CONSTRAINT' ||
      String(err.code || '').startsWith('SQLITE_CONSTRAINT') ||
      errMsg.includes('SQLITE_CONSTRAINT') ||
      errMsg.includes('UNIQUE constraint') ||
      errMsg.includes('FOREIGN KEY constraint'))
  ) {
    return res.status(409).json({ error: 'Operation conflicts with an existing record or relational constraint.' });
  }
  return res.status(500).json({ error: 'An internal server error occurred. Please try again later.' });
};

// Ensure uploads directory exists (use /tmp/uploads on read-only Vercel serverless filesystem)
const bundledUploadDir = path.join(__dirname, 'uploads');
const defaultUploadDir = isVercelRuntime ? path.join('/tmp', 'uploads') : bundledUploadDir;
const configuredUploadDir = process.env.UPLOAD_DIR && process.env.UPLOAD_DIR.trim()
  ? process.env.UPLOAD_DIR.trim()
  : defaultUploadDir;

const uploadDir = path.isAbsolute(configuredUploadDir)
  ? configuredUploadDir
  : path.resolve(__dirname, configuredUploadDir);
const resolvedUploadRoot = path.resolve(uploadDir);
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const uploadsSecurityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'none'; script-src 'none'");
  next();
};
app.use('/uploads', uploadsSecurityHeaders, express.static(uploadDir, { dotfiles: 'deny', index: false }));
if (uploadDir !== bundledUploadDir && fs.existsSync(bundledUploadDir)) {
  app.use('/uploads', uploadsSecurityHeaders, express.static(bundledUploadDir, { dotfiles: 'deny', index: false }));
}
app.get('/uploads/:filename', uploadsSecurityHeaders, async (req, res, next) => {
  try {
    const filename = String(req.params.filename || '').trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes('..')) {
      return res.status(400).end();
    }
    await ensureDbInitialized();
    const fileRow = await dbGet('SELECT mime_type, data FROM uploaded_files WHERE filename = ?', [filename]);
    if (!fileRow || !fileRow.data) return next();
    res.setHeader('Content-Type', fileRow.mime_type || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(Buffer.from(fileRow.data));
  } catch (err) {
    return next();
  }
});

const ALLOWED_IMAGE_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

const cleanupUploadedFile = (filePath) => {
  if (!filePath) return;
  try {
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(resolvedUploadRoot + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch (err) {
    console.warn('[UPLOAD] Cleanup failed:', err.message);
  }
};

const resolveUploadFilePath = (storedUrl) => {
  if (!storedUrl || typeof storedUrl !== 'string') return null;
  const trimmed = storedUrl.trim();
  const uploadsIdx = trimmed.indexOf('/uploads/');
  if (uploadsIdx === -1) return null;
  const relativePart = trimmed.slice(uploadsIdx + '/uploads/'.length).split('?')[0];
  if (!relativePart || relativePart.includes('/') || relativePart.includes('\\') || relativePart.includes('..')) {
    return null;
  }
  const candidate = path.resolve(resolvedUploadRoot, relativePart);
  if (!candidate.startsWith(resolvedUploadRoot + path.sep)) return null;
  return candidate;
};

const hasValidImageSignature = (filePath, mimetype) => {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 4) return false;

    const mime = String(mimetype || '').toLowerCase();
    if (mime === 'image/jpeg' || mime === 'image/jpg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mime === 'image/png') {
      return bytesRead >= 8 &&
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
        buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
    }
    if (mime === 'image/gif') {
      if (bytesRead < 6) return false;
      const sig = buf.slice(0, 6).toString('ascii');
      return sig === 'GIF87a' || sig === 'GIF89a';
    }
    if (mime === 'image/webp') {
      if (bytesRead < 12) return false;
      return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
};

const validateImageFile = async (req, res, next) => {
  const allFiles = [];
  if (req.file) allFiles.push(req.file);
  if (req.files) {
    if (Array.isArray(req.files)) {
      allFiles.push(...req.files);
    } else {
      Object.values(req.files).forEach(fArr => {
        if (Array.isArray(fArr)) allFiles.push(...fArr);
        else if (fArr) allFiles.push(fArr);
      });
    }
  }

  if (allFiles.length === 0) return next();

  for (const f of allFiles) {
    if (!hasValidImageSignature(f.path, f.mimetype)) {
      allFiles.forEach(fileItem => cleanupUploadedFile(fileItem.path));
      req.file = undefined;
      req.files = undefined;
      return res.status(400).json({ error: 'Uploaded photo failed image integrity validation. Only genuine JPEG, PNG, WebP, or GIF images are allowed.' });
    }
  }

  // Persist verified image bytes into DB when using remote Turso/libSQL or serverless /tmp storage
  if (useLibsql || isVercelRuntime) {
    try {
      await ensureDbInitialized();
      for (const f of allFiles) {
        const bytes = fs.readFileSync(f.path);
        await dbRun(
          'INSERT OR REPLACE INTO uploaded_files (filename, mime_type, data, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
          [f.filename, String(f.mimetype || 'image/jpeg').toLowerCase(), bytes]
        );
      }
    } catch (persistErr) {
      console.warn('[UPLOAD] DB image persistence warning:', persistErr.message);
    }
  }

  return next();
};

// Multer storage for complaint photos & proof (cryptographic random filename, never trusts client filename)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = ALLOWED_IMAGE_MIME_TO_EXT[String(file.mimetype || '').toLowerCase()] || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(16).toString('hex')}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const mime = String(file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_MIME_TO_EXT, mime) && ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    cb(null, true);
  } else {
    const filterError = new Error('Only JPEG, PNG, WebP, and GIF images are allowed');
    filterError.statusCode = 400;
    cb(filterError, false);
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter
});

// Database Initialization (Turso/libSQL when configured; otherwise SQLite with enforced Foreign Keys)
const tursoUrl = (process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || '').trim();
const tursoAuthToken = (process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || '').trim();
const useLibsql = Boolean(tursoUrl);
const txStorage = new AsyncLocalStorage();
const sanitizeDbParams = (params = []) => (Array.isArray(params) ? params : []).map((v) => (v === undefined ? null : v));

let db = null;
let libsqlClient = null;

if (useLibsql) {
  libsqlClient = createLibsqlClient({
    url: tursoUrl,
    authToken: tursoAuthToken || undefined
  });
} else {
  const defaultDbFile = isVercelRuntime ? path.join('/tmp', 'civicfix.db') : 'civicfix.db';
  const configuredDbFile = process.env.DATABASE_FILE ? process.env.DATABASE_FILE.trim() : defaultDbFile;

  const dbPath = path.isAbsolute(configuredDbFile)
      ? configuredDbFile
      : (isVercelRuntime ? path.join('/tmp', configuredDbFile) : path.join(__dirname, configuredDbFile));

  // Create the database directory if it does not exist
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  db = new sqlite3.Database(dbPath);
  db.serialize(() => {
    db.run('PRAGMA foreign_keys = ON;', (fkErr) => {
      if (fkErr) {
        console.error('[FATAL] Failed to enable SQLite foreign_keys enforcement:', fkErr.message);
        process.exit(1);
      }
    });
  });
}

// Helper for Promisified DB queries (transparently supports both SQLite3 and Turso libSQL)
const dbRun = async (sql, params = []) => {
  const args = sanitizeDbParams(params);
  if (useLibsql) {
    const executor = txStorage.getStore() || libsqlClient;
    const res = await executor.execute({ sql, args });
    return {
      lastID: res.lastInsertRowid !== undefined && res.lastInsertRowid !== null ? Number(res.lastInsertRowid) : undefined,
      changes: res.rowsAffected ?? 0
    };
  }
  return new Promise((resolve, reject) => {
    db.run(sql, args, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

const dbGet = async (sql, params = []) => {
  const args = sanitizeDbParams(params);
  if (useLibsql) {
    const executor = txStorage.getStore() || libsqlClient;
    const res = await executor.execute({ sql, args });
    return res.rows && res.rows[0] ? { ...res.rows[0] } : undefined;
  }
  return new Promise((resolve, reject) => {
    db.get(sql, args, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

const dbAll = async (sql, params = []) => {
  const args = sanitizeDbParams(params);
  if (useLibsql) {
    const executor = txStorage.getStore() || libsqlClient;
    const res = await executor.execute({ sql, args });
    return (res.rows || []).map((row) => ({ ...row }));
  }
  return new Promise((resolve, reject) => {
    db.all(sql, args, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

// Atomic Transaction Helper (uses libSQL interactive transaction or SQLite BEGIN IMMEDIATE)
const runInTransaction = async (fn) => {
  if (useLibsql) {
    const tx = await libsqlClient.transaction('write');
    try {
      const result = await txStorage.run(tx, fn);
      await tx.commit();
      return result;
    } catch (txErr) {
      try { await tx.rollback(); } catch {}
      throw txErr;
    }
  }
  await dbRun('BEGIN IMMEDIATE');
  try {
    const result = await fn();
    await dbRun('COMMIT');
    return result;
  } catch (txErr) {
    try { await dbRun('ROLLBACK'); } catch {}
    throw txErr;
  }
};

// Safe Schema Migration Helper
const ensureColumns = async (tableName, requiredColumns) => {
  const existingCols = await dbAll(`PRAGMA table_info(${tableName})`);
  const colNames = existingCols.map(c => c.name);
  for (const col of requiredColumns) {
    if (!colNames.includes(col.name)) {
      try {
        await dbRun(`ALTER TABLE ${tableName} ADD COLUMN ${col.name} ${col.type}`);
        console.log(`Added column ${col.name} to ${tableName}`);
      } catch (e) {
        console.warn(`Could not add column ${col.name} to ${tableName}:`, e.message);
      }
    }
  }
};

// Initialize SQLite Tables
const initDatabase = async () => {
  try {
    // Verify foreign_keys enforcement on this application connection
    await dbRun('PRAGMA foreign_keys = ON');
    if (!useLibsql) {
      const fkStatus = await dbGet('PRAGMA foreign_keys');
      if (!fkStatus || fkStatus.foreign_keys !== 1) {
        throw new Error('SQLite PRAGMA foreign_keys could not be enabled');
      }
    }

    // Fast-path skip if schema & default accounts were already bootstrapped (critical for fast serverless cold starts)
    try {
      const bootRow = await dbGet("SELECT value FROM system_settings WHERE key = 'bootstrap_v2_complete'");
      if (bootRow && bootRow.value === '1') {
        const sampleStaff = await dbGet("SELECT id FROM users WHERE email = 'worker.fac05@civicfix.com'");
        if (sampleStaff) {
          return;
        }
      }
    } catch {}

    // 1. Departments table
    await dbRun(`CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      categories TEXT, -- JSON array of supported categories
      head_name TEXT,
      status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 2. Users table (Supports all 5 roles: CITIZEN, DEPT_ADMIN, WORKER, SUPER_ADMIN, UNIFIED_ADMIN)
    await dbRun(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password TEXT NOT NULL,
      role TEXT CHECK(role IN ('CITIZEN', 'DEPT_ADMIN', 'WORKER', 'SUPER_ADMIN', 'UNIFIED_ADMIN')) NOT NULL,
      department_id INTEGER,
      status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
      skills TEXT,
      worker_code TEXT,
      age INTEGER,
      duty_status TEXT DEFAULT 'AVAILABLE' CHECK(duty_status IN ('AVAILABLE', 'BUSY', 'OFF_DUTY', 'UNAVAILABLE')),
      max_capacity INTEGER DEFAULT 3,
      is_initial_setup INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    )`);

    // Non-destructive column parity checks for worker metadata
    await ensureColumns('users', [
      { name: 'worker_code', type: 'TEXT' },
      { name: 'age', type: 'INTEGER' },
      { name: 'duty_status', type: 'TEXT DEFAULT "AVAILABLE"' },
      { name: 'max_capacity', type: 'INTEGER DEFAULT 3' },
      { name: 'is_initial_setup', type: 'INTEGER DEFAULT 0' }
    ]);
    await dbRun('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_worker_code ON users(worker_code)');

    // Check if users table needs legacy constraint upgrade
    const userTableSql = await dbGet("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'");
    if (userTableSql && userTableSql.sql && userTableSql.sql.includes("role IN ('CITIZEN', 'ADMIN', 'WORKER')")) {
      console.log('Migrating users table to support all 5 roles...');
      await dbRun('DROP TABLE IF EXISTS users_v2');
      await dbRun(`CREATE TABLE users_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password TEXT NOT NULL,
        role TEXT CHECK(role IN ('CITIZEN', 'DEPT_ADMIN', 'WORKER', 'SUPER_ADMIN', 'UNIFIED_ADMIN')) NOT NULL,
        department_id INTEGER,
        status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
        skills TEXT,
        worker_code TEXT,
        age INTEGER,
        duty_status TEXT DEFAULT 'AVAILABLE' CHECK(duty_status IN ('AVAILABLE', 'BUSY', 'OFF_DUTY', 'UNAVAILABLE')),
        max_capacity INTEGER DEFAULT 3,
        is_initial_setup INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id)
      )`);
      await dbRun(`INSERT INTO users_v2 (id, name, email, phone, password, role, department_id, status, skills, created_at)
                   SELECT id, name, email, phone, password, 
                          CASE WHEN role = 'ADMIN' THEN 'DEPT_ADMIN' ELSE role END, 
                          department_id, status, skills, CURRENT_TIMESTAMP 
                   FROM users`);
      await dbRun('DROP TABLE users');
      await dbRun('ALTER TABLE users_v2 RENAME TO users');
      await dbRun('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_worker_code ON users(worker_code)');
      console.log('Users table upgraded successfully.');
    }

    // Check if complaints table needs constraint upgrade
    const complaintTableSql = await dbGet("SELECT sql FROM sqlite_master WHERE type='table' AND name='complaints'");
    if (complaintTableSql && complaintTableSql.sql && (complaintTableSql.sql.includes("CHECK(status IN ('PENDING'") || complaintTableSql.sql.includes("status IN ('PENDING'"))) {
      console.log('Migrating complaints table to support full workflow statuses...');
      await dbRun('DROP TABLE IF EXISTS complaints_v2');
      await dbRun(`CREATE TABLE complaints_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_code TEXT UNIQUE,
        citizen_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        category TEXT NOT NULL,
        department_id INTEGER,
        location TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        photo_url TEXT,
        priority TEXT DEFAULT 'Medium' CHECK(priority IN ('Low', 'Medium', 'High', 'Critical')),
        risk_level TEXT DEFAULT 'Normal' CHECK(risk_level IN ('Low', 'Normal', 'High', 'Severe')),
        status TEXT DEFAULT 'Submitted' CHECK(status IN (
          'Submitted', 'Under Review', 'Assigned', 'In Progress', 'Blocked',
          'Awaiting Verification', 'Resolved', 'Rejected', 'Cancelled'
        )),
        assigned_worker_id INTEGER,
        assigned_at DATETIME,
        deadline DATETIME,
        deadline_set_by INTEGER,
        deadline_set_at DATETIME,
        first_overdue_at DATETIME,
        is_overdue INTEGER DEFAULT 0,
        worker_notes TEXT,
        blocked_reason TEXT,
        rejection_reason TEXT,
        proof_url TEXT,
        proof_notes TEXT,
        completion_submitted_at DATETIME,
        verified_at DATETIME,
        verified_by INTEGER,
        verification_notes TEXT,
        is_deleted_by_citizen INTEGER DEFAULT 0,
        deleted_by_citizen_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (citizen_id) REFERENCES users(id),
        FOREIGN KEY (department_id) REFERENCES departments(id),
        FOREIGN KEY (assigned_worker_id) REFERENCES users(id),
        FOREIGN KEY (deadline_set_by) REFERENCES users(id),
        FOREIGN KEY (verified_by) REFERENCES users(id)
      )`);
      await dbRun(`INSERT INTO complaints_v2 (
        id, complaint_code, citizen_id, title, description, category, department_id, location,
        latitude, longitude, photo_url, priority, risk_level, status, assigned_worker_id,
        assigned_at, deadline, deadline_set_by, deadline_set_at, first_overdue_at, is_overdue,
        worker_notes, blocked_reason, rejection_reason, proof_url, proof_notes,
        completion_submitted_at, verified_at, verified_by, verification_notes,
        is_deleted_by_citizen, deleted_by_citizen_at, created_at, updated_at
      )
      SELECT 
        id, 
        COALESCE(complaint_code, 'CF-' || (1000 + id)), 
        citizen_id, title, description, category, department_id, location,
        latitude, longitude, photo_url, 
        COALESCE(priority, 'Medium'), 
        COALESCE(risk_level, 'Normal'), 
        CASE 
          WHEN status = 'PENDING' THEN 'Submitted'
          WHEN status = 'IN_PROGRESS' THEN 'In Progress'
          WHEN status = 'RESOLVED' THEN 'Resolved'
          WHEN status = 'ASSIGNED' THEN 'Assigned'
          ELSE COALESCE(status, 'Submitted')
        END,
        assigned_worker_id, assigned_at, deadline, deadline_set_by, deadline_set_at,
        first_overdue_at, COALESCE(is_overdue, 0), worker_notes, blocked_reason,
        rejection_reason, proof_url, proof_notes, completion_submitted_at, verified_at,
        verified_by, verification_notes, COALESCE(is_deleted_by_citizen, 0),
        deleted_by_citizen_at, created_at, COALESCE(updated_at, CURRENT_TIMESTAMP)
      FROM complaints`);
      await dbRun('DROP TABLE complaints');
      await dbRun('ALTER TABLE complaints_v2 RENAME TO complaints');
      console.log('Complaints table upgraded successfully.');
    }

    // 3. Complaints table
    await dbRun(`CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_code TEXT UNIQUE,
      citizen_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      category TEXT NOT NULL,
      department_id INTEGER,
      location TEXT NOT NULL,
      state TEXT,
      district TEXT,
      city TEXT,
      street TEXT,
      latitude REAL,
      longitude REAL,
      location_accuracy REAL,
      location_capture_method TEXT DEFAULT 'MANUAL',
      photo_url TEXT,
      photo_urls TEXT,
      priority TEXT DEFAULT 'Medium' CHECK(priority IN ('Low', 'Medium', 'High', 'Critical')),
      risk_level TEXT DEFAULT 'Normal' CHECK(risk_level IN ('Low', 'Normal', 'High', 'Severe')),
      status TEXT DEFAULT 'Submitted' CHECK(status IN (
        'Submitted', 'Under Review', 'Assigned', 'In Progress', 'Blocked',
        'Awaiting Verification', 'Resolved', 'Rejected', 'Cancelled'
      )),
      assigned_worker_id INTEGER,
      assigned_at DATETIME,
      deadline DATETIME, -- Resolution deadline (ISO string with timezone)
      deadline_set_by INTEGER,
      deadline_set_at DATETIME,
      first_overdue_at DATETIME,
      is_overdue INTEGER DEFAULT 0,
      worker_notes TEXT,
      blocked_reason TEXT,
      rejection_reason TEXT,
      cancellation_reason TEXT,
      cancellation_proof_url TEXT,
      proof_url TEXT,
      proof_notes TEXT,
      completion_submitted_at DATETIME,
      verified_at DATETIME,
      verified_by INTEGER,
      verification_notes TEXT,
      is_deleted_by_citizen INTEGER DEFAULT 0,
      deleted_by_citizen_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (citizen_id) REFERENCES users(id),
      FOREIGN KEY (department_id) REFERENCES departments(id),
      FOREIGN KEY (assigned_worker_id) REFERENCES users(id),
      FOREIGN KEY (deadline_set_by) REFERENCES users(id),
      FOREIGN KEY (verified_by) REFERENCES users(id)
    )`);

    // Check & migrate complaints table columns if already existed
    await ensureColumns('complaints', [
      { name: 'complaint_code', type: 'TEXT' },
      { name: 'department_id', type: 'INTEGER' },
      { name: 'latitude', type: 'REAL' },
      { name: 'longitude', type: 'REAL' },
      { name: 'location_accuracy', type: 'REAL' },
      { name: 'location_capture_method', type: 'TEXT DEFAULT "MANUAL"' },
      { name: 'priority', type: 'TEXT DEFAULT "Medium"' },
      { name: 'risk_level', type: 'TEXT DEFAULT "Normal"' },
      { name: 'assigned_at', type: 'DATETIME' },
      { name: 'deadline', type: 'DATETIME' },
      { name: 'deadline_set_by', type: 'INTEGER' },
      { name: 'deadline_set_at', type: 'DATETIME' },
      { name: 'first_overdue_at', type: 'DATETIME' },
      { name: 'is_overdue', type: 'INTEGER DEFAULT 0' },
      { name: 'blocked_reason', type: 'TEXT' },
      { name: 'rejection_reason', type: 'TEXT' },
      { name: 'cancellation_reason', type: 'TEXT' },
      { name: 'cancellation_proof_url', type: 'TEXT' },
      { name: 'proof_notes', type: 'TEXT' },
      { name: 'completion_submitted_at', type: 'DATETIME' },
      { name: 'verified_at', type: 'DATETIME' },
      { name: 'verified_by', type: 'INTEGER' },
      { name: 'verification_notes', type: 'TEXT' },
      { name: 'is_deleted_by_citizen', type: 'INTEGER DEFAULT 0' },
      { name: 'deleted_by_citizen_at', type: 'DATETIME' },
      { name: 'photo_urls', type: 'TEXT' },
      { name: 'state', type: 'TEXT' },
      { name: 'district', type: 'TEXT' },
      { name: 'city', type: 'TEXT' },
      { name: 'street', type: 'TEXT' },
      { name: 'updated_at', type: 'DATETIME' }
    ]);

    // Backfill any missing complaint_codes
    await dbRun(`UPDATE complaints SET complaint_code = 'CF-' || (1000 + id) WHERE complaint_code IS NULL`);

    // 4. Status History & Timeline table
    await dbRun(`CREATE TABLE IF NOT EXISTS complaint_timeline (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_id INTEGER,
      actor_name TEXT,
      actor_role TEXT,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    )`);

    // 5. Deadline Change History table
    await dbRun(`CREATE TABLE IF NOT EXISTS deadline_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL,
      old_deadline DATETIME,
      new_deadline DATETIME NOT NULL,
      changed_by INTEGER,
      changer_name TEXT,
      reason TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    )`);

    // 6. Citizen Reviews & Individual Worker Feedback tables
    await dbRun(`CREATE TABLE IF NOT EXISTS citizen_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER UNIQUE NOT NULL,
      citizen_id INTEGER NOT NULL,
      worker_id INTEGER,
      rating INTEGER CHECK(rating BETWEEN 1 AND 5) NOT NULL,
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
      FOREIGN KEY (citizen_id) REFERENCES users(id)
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS worker_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL,
      citizen_id INTEGER NOT NULL,
      worker_id INTEGER NOT NULL,
      department_id INTEGER,
      overall_rating INTEGER NOT NULL CHECK(overall_rating BETWEEN 1 AND 5),
      behaviour_rating INTEGER CHECK(behaviour_rating BETWEEN 1 AND 5),
      response_time_rating INTEGER CHECK(response_time_rating BETWEEN 1 AND 5),
      work_quality_rating INTEGER CHECK(work_quality_rating BETWEEN 1 AND 5),
      professionalism_rating INTEGER CHECK(professionalism_rating BETWEEN 1 AND 5),
      resolution_rating INTEGER CHECK(resolution_rating BETWEEN 1 AND 5),
      comments TEXT,
      sentiment TEXT CHECK(sentiment IN ('Positive', 'Neutral', 'Negative')),
      photo_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
      FOREIGN KEY (citizen_id) REFERENCES users(id),
      FOREIGN KEY (worker_id) REFERENCES users(id),
      FOREIGN KEY (department_id) REFERENCES departments(id),
      UNIQUE(complaint_id, worker_id, citizen_id)
    )`);

    await dbRun(`CREATE INDEX IF NOT EXISTS idx_wf_complaint ON worker_feedback(complaint_id)`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_wf_worker ON worker_feedback(worker_id)`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_wf_citizen ON worker_feedback(citizen_id)`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_wf_department ON worker_feedback(department_id)`);

    // 7. Notifications table
    await dbRun(`CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'INFO' CHECK(type IN ('INFO', 'WARNING', 'SUCCESS', 'ALERT')),
      complaint_id INTEGER,
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    // 8. Audit Logs table
    await dbRun(`CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT,
      user_role TEXT,
      action TEXT NOT NULL,
      details TEXT,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 9. Password Reset Tokens
    await dbRun(`CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT UNIQUE NOT NULL,
      expires_at DATETIME NOT NULL,
      used INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    // 10. Categories Table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        code TEXT UNIQUE,
        department_id INTEGER,
        description TEXT,
        icon TEXT,
        priority_default TEXT DEFAULT 'Medium',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
      )
    `);

    // 11. System Settings table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        description TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 12. Uploaded Files BLOB Storage (for serverless/cloud deployments where local disk is ephemeral)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS uploaded_files (
        filename TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        data BLOB NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Seed/Update all 10 Municipal Departments
    const municipalDepts = [
      {
        id: 1,
        name: 'Roads & Highways',
        code: 'ROADS',
        description: 'City roads, asphalt highways, potholes, pedestrian footpaths, curbs, and traffic dividers.',
        categories: JSON.stringify(['Potholes and Road Damage', 'Road Pothole', 'Roads and Footpaths', 'Damaged Pavement']),
        head_name: 'Superintendent Engineer V. Raman'
      },
      {
        id: 2,
        name: 'Water Supply & Reservoirs',
        code: 'WATER',
        description: 'Municipal water distribution, pipeline maintenance, overhead reservoirs, and leak repairs.',
        categories: JSON.stringify(['Water Leakage', 'Water Supply', 'Damaged Water Reservoir', 'Pipeline Burst', 'Low Water Pressure']),
        head_name: 'Chief Engineer P. Srinivasan'
      },
      {
        id: 3,
        name: 'Waste Management & Sanitation',
        code: 'SANITATION',
        description: 'Solid waste management, garbage collection, illegal dumping, public bins, and street sweeping.',
        categories: JSON.stringify(['Garbage and Sanitation', 'Garbage Accumulation', 'Environment and Pollution', 'Environment & Pollution', 'Illegal Waste Dumping']),
        head_name: 'Director of Sanitation K. Malathi'
      },
      {
        id: 4,
        name: 'Street Lighting & Electrical Infrastructure',
        code: 'LIGHTING',
        description: 'Streetlights, electrical junction boxes, LED fixtures, and underground municipal cabling.',
        categories: JSON.stringify(['Street Lighting', 'Broken Streetlight', 'Damaged Electrical Pole', 'Exposed Wire / Junction Box']),
        head_name: 'Executive Electrical Engineer M. Das'
      },
      {
        id: 5,
        name: 'Drainage & Sewerage',
        code: 'DRAINAGE',
        description: 'Stormwater drains, underground sewers, manhole covers, and urban flood prevention.',
        categories: JSON.stringify(['Drainage and Sewerage', 'Blocked Drain', 'Clogged Sewer Line', 'Open Manhole', 'Flood Control and Water Resources', 'Flood Control & Water Resources']),
        head_name: 'Drainage Division Head T. Anandan'
      },
      {
        id: 6,
        name: 'Parks & Public Spaces',
        code: 'PARKS',
        description: 'Public parks, community green spaces, roadside tree trimming, and playground maintenance.',
        categories: JSON.stringify(['Parks & Public Spaces', 'Parks and Public Spaces', 'Damaged Park Equipment', 'Fallen Tree / Overgrown Branches']),
        head_name: 'Horticulture Officer S. Mehra'
      },
      {
        id: 7,
        name: 'Public Buildings & Facilities',
        code: 'BUILDINGS',
        description: 'Civic centres, public library facilities, municipal dispensaries, and public restrooms.',
        categories: JSON.stringify(['Public Buildings and Facilities', 'Public Buildings & Facilities', 'Damaged Municipal Building', 'Public Toilet Damage']),
        head_name: 'Civil Works Director R. Kaul'
      },
      {
        id: 8,
        name: 'Public Health & Vector Control',
        code: 'HEALTH',
        description: 'Public health monitoring, mosquito and vector abatement, stagnant water disinfection, and sanitation inspections.',
        categories: JSON.stringify(['Public Health and Vector Control', 'Public Health & Vector Control', 'Mosquito Breeding', 'Stagnant Water Contamination']),
        head_name: 'Chief Health Officer Dr. Ananya Sen'
      },
      {
        id: 9,
        name: 'Traffic & Road Safety',
        code: 'TRAFFIC',
        description: 'Traffic signals, pedestrian crossings, speed humps, road signage, and road safety infrastructure.',
        categories: JSON.stringify(['Traffic and Road Safety', 'Traffic & Road Safety', 'Traffic Signal Failure', 'Damaged Road Signs and Dividers', 'Public Transport and Traffic Infrastructure', 'Public Transport Infrastructure']),
        head_name: 'Traffic Safety Commissioner K. Ramanathan'
      },
      {
        id: 10,
        name: 'Public Facilities & Community Infrastructure',
        code: 'FACILITIES',
        description: 'Community halls, crematoriums, bus shelters, public markets, and municipal civic amenities.',
        categories: JSON.stringify(['Public Facilities and Community Infrastructure', 'Public Facilities & Community Infrastructure', 'Community Hall Damage', 'Bus Shelter Damage']),
        head_name: 'Community Infrastructure Lead Deepak Patel'
      }
    ];

    for (const d of municipalDepts) {
      const existing = await dbGet('SELECT id FROM departments WHERE id = ? OR code = ?', [d.id, d.code]);
      if (existing) {
        await dbRun(`
          UPDATE departments 
          SET name = ?, code = ?, description = ?, categories = ?, head_name = ?, status = 'ACTIVE'
          WHERE id = ?
        `, [d.name, d.code, d.description, d.categories, d.head_name, existing.id]);
      } else {
        await dbRun(`
          INSERT INTO departments (id, name, code, description, categories, head_name, status)
          VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
        `, [d.id, d.name, d.code, d.description, d.categories, d.head_name]);
      }
    }

    // Seed/Update Categories table
    const categoryEntries = [
      { name: 'Potholes and Road Damage', code: 'POTHOLE', dept: 1, desc: 'Road craters, fissures, and broken asphalt.' },
      { name: 'Road Pothole', code: 'ROAD_POTHOLE', dept: 1, desc: 'Isolated potholes on municipal streets.' },
      { name: 'Roads and Footpaths', code: 'FOOTPATH', dept: 1, desc: 'Broken pedestrian sidewalks and curbs.' },
      { name: 'Damaged Pavement', code: 'PAVEMENT', dept: 1, desc: 'Interlocking paver displacement and cracks.' },
      { name: 'Water Leakage', code: 'WATER_LEAK', dept: 2, desc: 'Burst supply mains, leaking junctions, and roadside water loss.' },
      { name: 'Water Supply', code: 'WATER_SUPPLY', dept: 2, desc: 'Contaminated water supply or low distribution pressure.' },
      { name: 'Damaged Water Reservoir', code: 'WATER_RESERVOIR', dept: 2, desc: 'Cracked overhead tank or reservoir leakage.' },
      { name: 'Pipeline Burst', code: 'PIPELINE_BURST', dept: 2, desc: 'Underground municipal water pipeline rupture.' },
      { name: 'Garbage and Sanitation', code: 'GARBAGE', dept: 3, desc: 'Overflowing public bins, uncollected waste, and littering.' },
      { name: 'Garbage Accumulation', code: 'GARBAGE_ACCUM', dept: 3, desc: 'Heaps of uncollected solid municipal waste.' },
      { name: 'Environment and Pollution', code: 'ENVIRONMENT_AND', dept: 3, desc: 'Open plastic burning and toxic neighborhood smoke.' },
      { name: 'Environment & Pollution', code: 'ENVIRONMENT_AMP', dept: 3, desc: 'Air, noise, or industrial runoff pollution.' },
      { name: 'Illegal Waste Dumping', code: 'ILLEGAL_DUMP', dept: 3, desc: 'Unauthorized dumping in vacant municipal plots.' },
      { name: 'Street Lighting', code: 'STREET_LIGHT', dept: 4, desc: 'Dark street fixtures, damaged electric poles, and flickering lamps.' },
      { name: 'Broken Streetlight', code: 'BROKEN_LIGHT', dept: 4, desc: 'Non-functional street light or LED fixture.' },
      { name: 'Damaged Electrical Pole', code: 'ELEC_POLE', dept: 4, desc: 'Tilted or damaged municipal electrical utility pole.' },
      { name: 'Drainage and Sewerage', code: 'DRAINAGE', dept: 5, desc: 'Clogged storm drains, blocked sewer lines, and open manholes.' },
      { name: 'Blocked Drain', code: 'BLOCKED_DRAIN', dept: 5, desc: 'Sediment and trash blocking stormwater flow.' },
      { name: 'Open Manhole', code: 'OPEN_MANHOLE', dept: 5, desc: 'Missing or dislodged sewer manhole cover.' },
      { name: 'Flood Control and Water Resources', code: 'FLOOD_AND', dept: 5, desc: 'Retention pond overflow and seasonal monsoon waterlogging.' },
      { name: 'Flood Control & Water Resources', code: 'FLOOD_AMP', dept: 5, desc: 'Retention pond overflow and urban flood risks.' },
      { name: 'Parks & Public Spaces', code: 'PARKS_AMP', dept: 6, desc: 'Broken park benches, fallen trees, and overgrown vegetation.' },
      { name: 'Parks and Public Spaces', code: 'PARKS_AND', dept: 6, desc: 'Broken park benches, fallen trees, and overgrown vegetation.' },
      { name: 'Damaged Park Equipment', code: 'PARK_EQUIP', dept: 6, desc: 'Damaged children swings, slides, or fitness equipment.' },
      { name: 'Public Buildings and Facilities', code: 'BUILDINGS_AND', dept: 7, desc: 'Damaged civic centres, municipal dispensaries, and public restrooms.' },
      { name: 'Public Buildings & Facilities', code: 'BUILDINGS_AMP', dept: 7, desc: 'Damaged civic centres, municipal dispensaries, and public restrooms.' },
      { name: 'Damaged Municipal Building', code: 'MUNI_BUILDING', dept: 7, desc: 'Structural cracks or leaks in municipal public buildings.' },
      { name: 'Public Health and Vector Control', code: 'HEALTH_AND', dept: 8, desc: 'Mosquito breeding in stagnant water and vector abatement.' },
      { name: 'Public Health & Vector Control', code: 'HEALTH_AMP', dept: 8, desc: 'Mosquito breeding in stagnant water and vector abatement.' },
      { name: 'Mosquito Breeding', code: 'MOSQUITO', dept: 8, desc: 'Severe mosquito breeding hazards in stagnant municipal pools.' },
      { name: 'Traffic and Road Safety', code: 'TRAFFIC_AND', dept: 9, desc: 'Traffic signal failure, missing road signs, and damaged dividers.' },
      { name: 'Traffic & Road Safety', code: 'TRAFFIC_AMP', dept: 9, desc: 'Traffic signal failure, missing road signs, and damaged dividers.' },
      { name: 'Traffic Signal Failure', code: 'TRAFFIC_SIGNAL', dept: 9, desc: 'Blinking or dead junction traffic signals.' },
      { name: 'Public Transport Infrastructure', code: 'TRANSPORT_INFRA', dept: 9, desc: 'Damaged bus bays and commuter traffic amenities.' },
      { name: 'Public Transport and Traffic Infrastructure', code: 'TRANSPORT_AND', dept: 9, desc: 'Damaged bus bays and commuter traffic amenities.' },
      { name: 'Public Facilities and Community Infrastructure', code: 'FACILITIES_AND', dept: 10, desc: 'Community halls, bus shelters, and civic amenities.' },
      { name: 'Public Facilities & Community Infrastructure', code: 'FACILITIES_AMP', dept: 10, desc: 'Community halls, bus shelters, and civic amenities.' },
      { name: 'Bus Shelter Damage', code: 'BUS_SHELTER', dept: 10, desc: 'Broken roof or glass in municipal commuter shelters.' }
    ];

    for (const c of categoryEntries) {
      await dbRun(`
        INSERT INTO categories (name, code, department_id, description, priority_default)
        VALUES (?, ?, ?, ?, 'Medium')
        ON CONFLICT(name) DO UPDATE SET
          department_id = excluded.department_id,
          description = excluded.description,
          code = excluded.code
      `, [c.name, c.code, c.dept, c.desc]);
    }

    console.log('Departments and categories synchronized.');

    // Seed default platform accounts idempotently if missing (Citizens, 10 Dept Admins, 50 Workers, Unified Admin, Super Admin)
    const defaultAccounts = [
      { name: 'Super Administrator', email: 'superadmin@civicfix.com', phone: '+91 99999 00001', role: 'SUPER_ADMIN', dept: null, skills: null, code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Vikramaditya Roy (Chief Operations Admin)', email: 'unifiedadmin@civicfix.com', phone: '+91 94440 88776', role: 'UNIFIED_ADMIN', dept: null, skills: 'Citywide Logistics, Multi-Department Workforce Allocation, SLA Escalation, Cross-Department Routing', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Priya Sharma (Citizen)', email: 'citizen@civicfix.com', phone: '+91 98765 43210', role: 'CITIZEN', dept: null, skills: null, code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      // 10 Department Admins
      { name: 'Rajesh Varma (Roads Dept Admin)', email: 'admin@civicfix.com', phone: '+91 98450 11223', role: 'DEPT_ADMIN', dept: 1, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Sunita Rao (Water Supply Admin)', email: 'admin.water@civicfix.com', phone: '+91 98450 22334', role: 'DEPT_ADMIN', dept: 2, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Vikram Seth (Sanitation Admin)', email: 'admin.sanitation@civicfix.com', phone: '+91 98450 33445', role: 'DEPT_ADMIN', dept: 3, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Manoj Das (Electrical & Lighting Admin)', email: 'admin.lighting@civicfix.com', phone: '+91 98450 44556', role: 'DEPT_ADMIN', dept: 4, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'T. Anandan (Drainage & Sewerage Admin)', email: 'admin.drainage@civicfix.com', phone: '+91 98450 55667', role: 'DEPT_ADMIN', dept: 5, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Sonia Mehra (Parks & Horticulture Admin)', email: 'admin.parks@civicfix.com', phone: '+91 98450 66778', role: 'DEPT_ADMIN', dept: 6, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'R. K. Sharma (Public Buildings Admin)', email: 'admin.buildings@civicfix.com', phone: '+91 98450 77889', role: 'DEPT_ADMIN', dept: 7, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Dr. Ananya Sen (Public Health Admin)', email: 'admin.health@civicfix.com', phone: '+91 98450 88990', role: 'DEPT_ADMIN', dept: 8, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'K. Ramanathan (Traffic Safety Admin)', email: 'admin.traffic@civicfix.com', phone: '+91 98450 99001', role: 'DEPT_ADMIN', dept: 9, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      { name: 'Deepak Patel (Community Infrastructure Admin)', email: 'admin.facilities@civicfix.com', phone: '+91 98450 10102', role: 'DEPT_ADMIN', dept: 10, skills: 'Departmental Operations, Crew Scheduling, Quality Signoff', code: null, age: null, duty: 'AVAILABLE', setup: 0 },
      // Primary 10 Field Workers
      { name: 'Arun Kumar (Senior Field Technician)', email: 'worker@civicfix.com', phone: '+91 97890 55441', role: 'WORKER', dept: 1, skills: 'Asphalt Patching, Heavy Equipment, Road Leveling', code: 'RDS-W01', age: 38, duty: 'AVAILABLE', setup: 0 },
      { name: 'Gopal Krishna (Water Supply Technician)', email: 'worker.water@civicfix.com', phone: '+91 95678 90123', role: 'WORKER', dept: 2, skills: 'Pipeline Welding, Valve Replacement, Leak Detection', code: 'WAT-W01', age: 41, duty: 'AVAILABLE', setup: 0 },
      { name: 'Kavita Nair (Sanitation Lead)', email: 'worker.sanitation@civicfix.com', phone: '+91 93456 78901', role: 'WORKER', dept: 3, skills: 'Waste Clearance, Compactor Operation, Disinfection', code: 'SAN-W01', age: 34, duty: 'AVAILABLE', setup: 0 },
      { name: 'Suresh Raina (Electrical Crew)', email: 'worker.electric@civicfix.com', phone: '+91 91234 56780', role: 'WORKER', dept: 4, skills: 'High Voltage Wiring, LED Fixture Replacement, Pole Maintenance', code: 'ELE-W01', age: 36, duty: 'AVAILABLE', setup: 0 },
      { name: 'Mohan Lal (Drainage Specialist)', email: 'worker.drainage@civicfix.com', phone: '+91 94567 89012', role: 'WORKER', dept: 5, skills: 'Sewer Desilting, Suction Machine Operation, Manhole Replacement', code: 'DRN-W01', age: 45, duty: 'AVAILABLE', setup: 0 },
      { name: 'Ravi Shastri (Horticulture Specialist)', email: 'worker.parks@civicfix.com', phone: '+91 96789 01234', role: 'WORKER', dept: 6, skills: 'Tree Trimming, Landscaping, Turf Maintenance', code: 'PRK-W01', age: 39, duty: 'AVAILABLE', setup: 0 },
      { name: 'Amitabh Joshi (Civil Infrastructure Crew)', email: 'worker.buildings@civicfix.com', phone: '+91 97890 12345', role: 'WORKER', dept: 7, skills: 'Masonry, Plastering, Structural Maintenance', code: 'BLD-W01', age: 42, duty: 'AVAILABLE', setup: 0 },
      { name: 'Dr. Preeti Verma (Vector Control Field Officer)', email: 'worker.health@civicfix.com', phone: '+91 98901 23456', role: 'WORKER', dept: 8, skills: 'Larvicide Spraying, Fogging, Water Sampling', code: 'HLT-W01', age: 37, duty: 'AVAILABLE', setup: 0 },
      { name: 'S. Sundaram (Traffic Signals Specialist)', email: 'worker.traffic@civicfix.com', phone: '+91 99012 34567', role: 'WORKER', dept: 9, skills: 'Traffic Controller Programming, Signage Installation', code: 'TRF-W01', age: 43, duty: 'AVAILABLE', setup: 0 },
      { name: 'Naresh Goyal (Facilities Maintenance Lead)', email: 'worker.facilities@civicfix.com', phone: '+91 90123 45678', role: 'WORKER', dept: 10, skills: 'Public Amenities Repair, Roofing, Plumbing', code: 'FAC-W01', age: 46, duty: 'AVAILABLE', setup: 0 },
      // Additional 40 Setup-Profile Field Workers (4 per department)
      { code: 'RDS-W02', name: 'Vikram Singh (Setup Profile)', age: 32, email: 'worker.rds02@civicfix.com', phone: '+91 98451 10002', role: 'WORKER', dept: 1, skills: 'Bituminous Paving, Curb Laying & Sidewalk Restoration', duty: 'AVAILABLE', setup: 1 },
      { code: 'RDS-W03', name: 'Karthik Raja (Setup Profile)', age: 41, email: 'worker.rds03@civicfix.com', phone: '+91 98451 10003', role: 'WORKER', dept: 1, skills: 'Heavy Machinery, Road Milling & Compaction Operations', duty: 'AVAILABLE', setup: 1 },
      { code: 'RDS-W04', name: 'Manoj Pandian (Setup Profile)', age: 29, email: 'worker.rds04@civicfix.com', phone: '+91 98451 10004', role: 'WORKER', dept: 1, skills: 'Pot-Hole Rapid Patching, Traffic Cone & Barricade Safety', duty: 'OFF_DUTY', setup: 1 },
      { code: 'RDS-W05', name: 'Dinesh Babu (Setup Profile)', age: 36, email: 'worker.rds05@civicfix.com', phone: '+91 98451 10005', role: 'WORKER', dept: 1, skills: 'Thermal Asphalt Laser Profiling & Quality Testing', duty: 'AVAILABLE', setup: 1 },
      { code: 'WAT-W02', name: 'Senthil Nathan (Setup Profile)', age: 35, email: 'worker.wat02@civicfix.com', phone: '+91 98452 20002', role: 'WORKER', dept: 2, skills: 'High-Pressure Main Leak Repair & Sluice Valve Overhauls', duty: 'AVAILABLE', setup: 1 },
      { code: 'WAT-W03', name: 'Balaji Govind (Setup Profile)', age: 30, email: 'worker.wat03@civicfix.com', phone: '+91 98452 20003', role: 'WORKER', dept: 2, skills: 'Acoustic Pipe Leak Detection & Underground Sonar Tracing', duty: 'AVAILABLE', setup: 1 },
      { code: 'WAT-W04', name: 'Murugan Shanmugam (Setup Profile)', age: 44, email: 'worker.wat04@civicfix.com', phone: '+91 98452 20004', role: 'WORKER', dept: 2, skills: 'Overhead Reservoir Float Valves & Municipal Booster Pumps', duty: 'OFF_DUTY', setup: 1 },
      { code: 'WAT-W05', name: 'Praveen Kumar (Setup Profile)', age: 28, email: 'worker.wat05@civicfix.com', phone: '+91 98452 20005', role: 'WORKER', dept: 2, skills: 'Chlorination Level Sampling & Water Quality Meter Testing', duty: 'AVAILABLE', setup: 1 },
      { code: 'SAN-W02', name: 'Ganesh Moorthy (Setup Profile)', age: 37, email: 'worker.san02@civicfix.com', phone: '+91 98453 30002', role: 'WORKER', dept: 3, skills: 'Hydraulic Garbage Compactor Truck & Bin Loading Operations', duty: 'AVAILABLE', setup: 1 },
      { code: 'SAN-W03', name: 'Anand Natarajan (Setup Profile)', age: 33, email: 'worker.san03@civicfix.com', phone: '+91 98453 30003', role: 'WORKER', dept: 3, skills: 'Illegal Dumping Site Clearance & Soil Bio-Remediation', duty: 'AVAILABLE', setup: 1 },
      { code: 'SAN-W04', name: 'Lakshmi Narayanan (Setup Profile)', age: 42, email: 'worker.san04@civicfix.com', phone: '+91 98453 30004', role: 'WORKER', dept: 3, skills: 'Mechanical Street Sweeper Vehicle & Debris Removal', duty: 'OFF_DUTY', setup: 1 },
      { code: 'SAN-W05', name: 'Sanjay Pillai (Setup Profile)', age: 27, email: 'worker.san05@civicfix.com', phone: '+91 98453 30005', role: 'WORKER', dept: 3, skills: 'Commercial Market Organic Waste Segregation & Disinfection', duty: 'AVAILABLE', setup: 1 },
      { code: 'ELE-W02', name: 'Ajith Kumar (Setup Profile)', age: 31, email: 'worker.ele02@civicfix.com', phone: '+91 98454 40002', role: 'WORKER', dept: 4, skills: 'Smart LED Luminaire Telemetry & Underground Cable Fault Finding', duty: 'AVAILABLE', setup: 1 },
      { code: 'ELE-W03', name: 'Deepak Chawla (Setup Profile)', age: 45, email: 'worker.ele03@civicfix.com', phone: '+91 98454 40003', role: 'WORKER', dept: 4, skills: 'High-Tension Power Utility Lines & Transformer Step-Down Hubs', duty: 'AVAILABLE', setup: 1 },
      { code: 'ELE-W04', name: 'Kishore Iyer (Setup Profile)', age: 29, email: 'worker.ele04@civicfix.com', phone: '+91 98454 40004', role: 'WORKER', dept: 4, skills: 'Streetlight Timer Relays, Photo-Sensors & Circuit Breakers', duty: 'OFF_DUTY', setup: 1 },
      { code: 'ELE-W05', name: 'Venkatesh Prasad (Setup Profile)', age: 38, email: 'worker.ele05@civicfix.com', phone: '+91 98454 40005', role: 'WORKER', dept: 4, skills: 'Hydraulic Cherry-Picker Boom Lift & Mast Lighting Safety', duty: 'AVAILABLE', setup: 1 },
      { code: 'DRN-W02', name: 'Rajendran Selvam (Setup Profile)', age: 39, email: 'worker.drn02@civicfix.com', phone: '+91 98455 50002', role: 'WORKER', dept: 5, skills: 'High-Volume Stormwater Sump Pumping & Desilting Operations', duty: 'AVAILABLE', setup: 1 },
      { code: 'DRN-W03', name: 'Saravanan Velu (Setup Profile)', age: 34, email: 'worker.drn03@civicfix.com', phone: '+91 98455 50003', role: 'WORKER', dept: 5, skills: 'Reinforced Concrete Manhole Ring & Heavy Cover Installation', duty: 'AVAILABLE', setup: 1 },
      { code: 'DRN-W04', name: 'Harishankar Pandey (Setup Profile)', age: 47, email: 'worker.drn04@civicfix.com', phone: '+91 98455 50004', role: 'WORKER', dept: 5, skills: 'CCTV Pipeline Crawler Robotics & Sewer Obstruction Cleansing', duty: 'OFF_DUTY', setup: 1 },
      { code: 'DRN-W05', name: 'Vijay Raghavan (Setup Profile)', age: 29, email: 'worker.drn05@civicfix.com', phone: '+91 98455 50005', role: 'WORKER', dept: 5, skills: 'Monsoon Sluice Gate Automation & Culvert Silt Extraction', duty: 'AVAILABLE', setup: 1 },
      { code: 'PRK-W02', name: 'Manikandan Raju (Setup Profile)', age: 33, email: 'worker.prk02@civicfix.com', phone: '+91 98456 60002', role: 'WORKER', dept: 6, skills: 'Chainsaw Arborist & Emergency Fallen Timber Clearing', duty: 'AVAILABLE', setup: 1 },
      { code: 'PRK-W03', name: 'Sundar Pichaimuthu (Setup Profile)', age: 42, email: 'worker.prk03@civicfix.com', phone: '+91 98456 60003', role: 'WORKER', dept: 6, skills: 'Children Playground Swings, Slides & Metal Gym Repair', duty: 'AVAILABLE', setup: 1 },
      { code: 'PRK-W04', name: 'Ramesh Kannan (Setup Profile)', age: 26, email: 'worker.prk04@civicfix.com', phone: '+91 98456 60004', role: 'WORKER', dept: 6, skills: 'Drip Irrigation Systems, Lawn Aeration & Shrub Pruning', duty: 'OFF_DUTY', setup: 1 },
      { code: 'PRK-W05', name: 'Ashok Chakravarthy (Setup Profile)', age: 37, email: 'worker.prk05@civicfix.com', phone: '+91 98456 60005', role: 'WORKER', dept: 6, skills: 'Urban Micro-Forestry, Botanical Landscaping & Fence Mending', duty: 'AVAILABLE', setup: 1 },
      { code: 'BLD-W02', name: 'Selvaraj Thangam (Setup Profile)', age: 36, email: 'worker.bld02@civicfix.com', phone: '+91 98457 70002', role: 'WORKER', dept: 7, skills: 'Reinforced Structural Cracking Restoration & Waterproofing', duty: 'AVAILABLE', setup: 1 },
      { code: 'BLD-W03', name: 'Naveen Chandran (Setup Profile)', age: 31, email: 'worker.bld03@civicfix.com', phone: '+91 98457 70003', role: 'WORKER', dept: 7, skills: 'Municipal Dispensary Plumbing, Tiling & Public Restroom Fixtures', duty: 'AVAILABLE', setup: 1 },
      { code: 'BLD-W04', name: 'Baskar Srinivasan (Setup Profile)', age: 48, email: 'worker.bld04@civicfix.com', phone: '+91 98457 70004', role: 'WORKER', dept: 7, skills: 'Carpentry, Civic Hall Door Locks, Window Glazing & Roof Flashing', duty: 'OFF_DUTY', setup: 1 },
      { code: 'BLD-W05', name: 'Girish Bhatt (Setup Profile)', age: 28, email: 'worker.bld05@civicfix.com', phone: '+91 98457 70005', role: 'WORKER', dept: 7, skills: 'Anti-Corrosive Industrial Painting & Weatherproof Sealing', duty: 'AVAILABLE', setup: 1 },
      { code: 'HLT-W02', name: 'Dr. Sanjay Deshmukh (Setup Profile)', age: 40, email: 'worker.hlt02@civicfix.com', phone: '+91 98458 80002', role: 'WORKER', dept: 8, skills: 'Thermal Fogging Machine Operation & Vector Abatement Protocols', duty: 'AVAILABLE', setup: 1 },
      { code: 'HLT-W03', name: 'Meenakshi Sundari (Setup Profile)', age: 32, email: 'worker.hlt03@civicfix.com', phone: '+91 98458 80003', role: 'WORKER', dept: 8, skills: 'Stagnant Water Larvicidal Treatment & Larva Dip Testing', duty: 'AVAILABLE', setup: 1 },
      { code: 'HLT-W04', name: 'Pradeep Kulshrestha (Setup Profile)', age: 45, email: 'worker.hlt04@civicfix.com', phone: '+91 98458 80004', role: 'WORKER', dept: 8, skills: 'Epidemic Source Elimination & Neighborhood Disinfection Spraying', duty: 'OFF_DUTY', setup: 1 },
      { code: 'HLT-W05', name: 'Anitha Radhakrishnan (Setup Profile)', age: 29, email: 'worker.hlt05@civicfix.com', phone: '+91 98458 80005', role: 'WORKER', dept: 8, skills: 'Public Health Sanitation Auditing & Open Water Reservoir Testing', duty: 'AVAILABLE', setup: 1 },
      { code: 'TRF-W02', name: 'Vigneshwaran Chettiar (Setup Profile)', age: 35, email: 'worker.trf02@civicfix.com', phone: '+91 98459 90002', role: 'WORKER', dept: 9, skills: 'Microprocessor Traffic Signal Timing & Loop Sensor Replacement', duty: 'AVAILABLE', setup: 1 },
      { code: 'TRF-W03', name: 'Senthilkumar Paulraj (Setup Profile)', age: 38, email: 'worker.trf03@civicfix.com', phone: '+91 98459 90003', role: 'WORKER', dept: 9, skills: 'High-Visibility Thermoplastic Road Striping & Zebra Crossings', duty: 'AVAILABLE', setup: 1 },
      { code: 'TRF-W04', name: 'Imran Farooq (Setup Profile)', age: 31, email: 'worker.trf04@civicfix.com', phone: '+91 98459 90004', role: 'WORKER', dept: 9, skills: 'Steel Crash Barrier & Median Traffic Divider Re-alignment', duty: 'OFF_DUTY', setup: 1 },
      { code: 'TRF-W05', name: 'Kailash Chand (Setup Profile)', age: 46, email: 'worker.trf05@civicfix.com', phone: '+91 98459 90005', role: 'WORKER', dept: 9, skills: 'Retro-Reflective Cautionary Road Signage & Speed Hump Installation', duty: 'AVAILABLE', setup: 1 },
      { code: 'FAC-W02', name: 'Govindaraj Murthi (Setup Profile)', age: 38, email: 'worker.fac02@civicfix.com', phone: '+91 98460 00002', role: 'WORKER', dept: 10, skills: 'Bus Shelter Polycarbonate Roofing & Steel Truss Reinforcement', duty: 'AVAILABLE', setup: 1 },
      { code: 'FAC-W03', name: 'Karthikeyan Venkat (Setup Profile)', age: 33, email: 'worker.fac03@civicfix.com', phone: '+91 98460 00003', role: 'WORKER', dept: 10, skills: 'Community Centre Electrical Switchgear & Ventilation Servicing', duty: 'AVAILABLE', setup: 1 },
      { code: 'FAC-W04', name: 'Subramani Muthu (Setup Profile)', age: 50, email: 'worker.fac04@civicfix.com', phone: '+91 98460 00004', role: 'WORKER', dept: 10, skills: 'Public Toilet Water Cisterns, Urinal Sensors & Sewage Outlets', duty: 'OFF_DUTY', setup: 1 },
      { code: 'FAC-W05', name: 'Akash Deep Sharma (Setup Profile)', age: 27, email: 'worker.fac05@civicfix.com', phone: '+91 98460 00005', role: 'WORKER', dept: 10, skills: 'Civic Auditorium Seating, Handicap Ramp Access & Railing Mending', duty: 'AVAILABLE', setup: 1 }
    ];

    const existingUsersRows = await dbAll('SELECT email, worker_code FROM users');
    const existingEmails = new Set(existingUsersRows.map((u) => String(u.email || '').toLowerCase()));
    const existingWorkerCodes = new Set(existingUsersRows.map((u) => u.worker_code).filter(Boolean));
    const missingAccounts = defaultAccounts.filter(
      (acc) => !existingEmails.has(acc.email.toLowerCase()) && (!acc.code || !existingWorkerCodes.has(acc.code))
    );

    if (missingAccounts.length > 0) {
      const defaultPasswordHash = bcrypt.hashSync('password123', 10);
      for (const acc of missingAccounts) {
        await dbRun(`
          INSERT OR IGNORE INTO users (
            name, email, phone, password, role, department_id, status,
            skills, worker_code, age, duty_status, max_capacity, is_initial_setup
          ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, 3, ?)
        `, [
          acc.name,
          acc.email,
          acc.phone,
          defaultPasswordHash,
          acc.role,
          acc.dept,
          acc.skills,
          acc.code,
          acc.age,
          acc.duty,
          acc.setup
        ]);
      }
      console.log(`Seeded ${missingAccounts.length} default CivicFix account(s).`);
    }

    await dbRun(`
      INSERT INTO system_settings (key, value, description, updated_at)
      VALUES ('bootstrap_v2_complete', '1', 'Schema and default accounts seeded', CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = CURRENT_TIMESTAMP
    `);
  } catch (err) {
    console.error('Database initialization error:', err);
    throw err;
  }
};

// --- Background Overdue Monitoring Engine ---
// Evaluates active complaints against backend server time
const evaluateOverdueComplaints = async () => {
  try {
    const nowIso = new Date().toISOString();
    // A complaint is overdue when:
    // 1. deadline is set and deadline < now
    // 2. Status is NOT 'Resolved', 'Rejected', or 'Cancelled'
    // 3. is_overdue is currently 0
    const pendingOverdues = await dbAll(`
      SELECT c.id, c.complaint_code, c.title, c.deadline, c.department_id, c.assigned_worker_id
      FROM complaints c
      WHERE c.deadline IS NOT NULL 
        AND c.deadline < ?
        AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled')
        AND c.is_overdue = 0
    `, [nowIso]);

    for (const comp of pendingOverdues) {
      await dbRun(`
        UPDATE complaints 
        SET is_overdue = 1, 
            first_overdue_at = COALESCE(first_overdue_at, ?)
        WHERE id = ?
      `, [nowIso, comp.id]);

      // Record in audit log
      await dbRun(`
        INSERT INTO audit_logs (user_id, user_name, user_role, action, details)
        VALUES (NULL, 'System Clock Daemon', 'SYSTEM', 'SLA_BREACH_DETECTED', ?)
      `, [`Complaint ${comp.complaint_code} breached deadline (${comp.deadline}) and is marked overdue.`]);

      // Notify Super Admin, Unified Admin & Dept Admin
      const admins = await dbAll(`
        SELECT id FROM users 
        WHERE status = 'ACTIVE'
          AND (
            role IN ('SUPER_ADMIN', 'UNIFIED_ADMIN')
            OR (role = 'DEPT_ADMIN' AND department_id = ?)
          )
      `, [comp.department_id]);

      for (const adm of admins) {
        await dbRun(`
          INSERT INTO notifications (user_id, title, message, type, complaint_id)
          VALUES (?, 'Resolution Deadline Exceeded', ?, 'ALERT', ?)
        `, [
          adm.id,
          `Complaint ${comp.complaint_code} (${comp.title}) is now OVERDUE. Immediate dispatch attention required.`,
          comp.id
        ]);
      }
    }
  } catch (err) {
    console.error('Overdue monitoring cycle error:', err);
  }
};

// Check every 30 seconds in long-running server processes (skip background interval on serverless runtimes)
if (!isVercelRuntime) {
  setInterval(evaluateOverdueComplaints, 30000);
}

// --- Security Constants & Shared Validation Helpers ---
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';
const DUMMY_BCRYPT_HASH = bcrypt.hashSync('civicfix_timing_protection_constant_2026', 10);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_PRIORITIES = new Set(['Low', 'Medium', 'High', 'Critical']);
const ALLOWED_RISK_LEVELS = new Set(['Low', 'Normal', 'High', 'Severe']);
const ALLOWED_DUTY_STATUSES = new Set(['AVAILABLE', 'OFF_DUTY', 'UNAVAILABLE']);
const ALLOWED_USER_STATUSES = new Set(['ACTIVE', 'INACTIVE']);

const validatePasswordStrength = (password) => {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password must be a valid string' };
  }
  if (password.length < 8 || password.length > 128) {
    return { valid: false, error: 'Password must be between 8 and 128 characters' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one letter and one number' };
  }
  return { valid: true };
};

const parsePositiveInt = (val, min = 1, max = 525600) => {
  const num = Number(val);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
};

const sanitizeMediaUrl = (rawUrl) => {
  if (rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === '') {
    return { valid: true, value: null };
  }
  const s = String(rawUrl).trim();
  if (s.length > 500 || /[\x00-\x1f\x7f]/.test(s)) {
    return { valid: false, error: 'Invalid media URL' };
  }
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(s) && !s.includes('..')) {
    return { valid: true, value: s };
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { valid: true, value: s };
    }
  } catch {
    // Rejected below
  }
  return { valid: false, error: 'Unsupported media URL protocol' };
};

const assertDeptAdminJurisdiction = (req, complaint) => {
  if (!req.user || req.user.role !== 'DEPT_ADMIN') return null;
  if (!req.user.department_id || !complaint.department_id || Number(complaint.department_id) !== Number(req.user.department_id)) {
    return 'Access denied: Out of your departmental jurisdiction.';
  }
  return null;
};

// Shared atomic worker provisioning helper (used by Unified Admin, Super Admin & Dept Admin)
const createWorkerAccount = async ({ name, email, phone, password, departmentId, skills, age, dutyStatus, maxCapacity }) => {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!cleanName || !cleanEmail || !password || !departmentId) {
    const err = new Error('Name, email, password, and department are required');
    err.statusCode = 400;
    throw err;
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    const err = new Error('Invalid email address format');
    err.statusCode = 400;
    throw err;
  }
  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.valid) {
    const err = new Error(pwCheck.error);
    err.statusCode = 400;
    throw err;
  }

  const parsedAge = age !== undefined && age !== null && age !== '' ? parsePositiveInt(Number(age), 18, 80) : 30;
  if (parsedAge === null) {
    const err = new Error('Worker age must be an integer between 18 and 80');
    err.statusCode = 400;
    throw err;
  }
  const parsedCap = maxCapacity !== undefined && maxCapacity !== null && maxCapacity !== '' ? parsePositiveInt(Number(maxCapacity), 1, 20) : 3;
  if (parsedCap === null) {
    const err = new Error('Max capacity must be an integer between 1 and 20');
    err.statusCode = 400;
    throw err;
  }
  const cleanDuty = dutyStatus ? String(dutyStatus).trim().toUpperCase() : 'AVAILABLE';
  if (!ALLOWED_DUTY_STATUSES.has(cleanDuty)) {
    const err = new Error('Invalid duty_status. Must be AVAILABLE, OFF_DUTY, or UNAVAILABLE');
    err.statusCode = 400;
    throw err;
  }

  const dept = await dbGet('SELECT * FROM departments WHERE id = ? AND status = ?', [departmentId, 'ACTIVE']);
  if (!dept) {
    const err = new Error('Target active department does not exist');
    err.statusCode = 404;
    throw err;
  }

  const hashedPassword = bcrypt.hashSync(password, 10);

  return runInTransaction(async () => {
    const existingEmail = await dbGet('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existingEmail) {
      const err = new Error('Account with this email already exists');
      err.statusCode = 400;
      throw err;
    }

    const prefix = `${dept.code}-W`;
    const deptWorkers = await dbAll('SELECT worker_code FROM users WHERE department_id = ? AND role = ?', [dept.id, 'WORKER']);
    let maxNum = 0;
    for (const w of deptWorkers) {
      if (w.worker_code && w.worker_code.startsWith(prefix)) {
        const suffix = parseInt(w.worker_code.slice(prefix.length), 10);
        if (Number.isInteger(suffix) && suffix > maxNum) maxNum = suffix;
      }
    }
    const nextNum = Math.max(maxNum, deptWorkers.length) + 1;
    const worker_code = `${prefix}${String(nextNum).padStart(2, '0')}`;

    const result = await dbRun(`
      INSERT INTO users (name, email, phone, password, role, department_id, skills, worker_code, age, duty_status, max_capacity, status, is_initial_setup)
      VALUES (?, ?, ?, ?, 'WORKER', ?, ?, ?, ?, ?, ?, 'ACTIVE', 0)
    `, [
      cleanName,
      cleanEmail,
      phone ? String(phone).trim() : null,
      hashedPassword,
      dept.id,
      skills ? String(skills).trim() : `${dept.name} Field Operations`,
      worker_code,
      parsedAge,
      cleanDuty,
      parsedCap
    ]);

    return {
      id: result.lastID,
      worker_code,
      department_id: dept.id,
      department_name: dept.name,
      name: cleanName,
      email: cleanEmail
    };
  });
};

// --- JWT Auth Middleware (DB-backed status & role refresh) ---
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Authentication token required' });
  }

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err || !decoded || !decoded.id) {
      return res.status(401).json({ error: 'Session expired or invalid token' });
    }
    try {
      const user = await dbGet(`
        SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.status,
               d.name AS department_name, d.code AS department_code
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.id = ?
      `, [decoded.id]);

      if (!user) {
        return res.status(401).json({ error: 'Authentication session is no longer valid' });
      }
      if (user.status !== 'ACTIVE') {
        return res.status(403).json({ error: 'Account deactivated. Access revoked.' });
      }

      req.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        department_id: user.department_id,
        department_name: user.department_name,
        department_code: user.department_code,
        status: user.status
      };
      next();
    } catch (dbErr) {
      return sendServerError(res, dbErr, 'AUTH');
    }
  });
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access Denied: Requires one of [${allowedRoles.join(', ')}] role`
      });
    }
    next();
  };
};

// Log administrative action helper
const recordAudit = async (req, action, details) => {
  try {
    const userId = req.user ? req.user.id : null;
    const userName = req.user ? req.user.name : 'Unauthenticated';
    const userRole = req.user ? req.user.role : 'GUEST';
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    await dbRun(
      'INSERT INTO audit_logs (user_id, user_name, user_role, action, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, userName, userRole, action, details, ip]
    );
  } catch (e) {
    console.error('Audit logging error:', e);
  }
};

// Format IST display string helper
const formatToIST = (dateStr) => {
  if (!dateStr) return 'Not set';
  const d = new Date(dateStr);
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }) + ' IST';
};

// ==========================================
// 1. AUTHENTICATION ROUTES
// ==========================================

// Citizen Registration
app.post('/api/auth/register', authRegisterLimiter, async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and password are required' });
    }

    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    if (!cleanName || !EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid name and email address' });
    }

    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      return res.status(400).json({ error: pwCheck.error });
    }

    const existing = await dbGet('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    const hashed = bcrypt.hashSync(password, 10);
    const result = await dbRun(
      `INSERT INTO users (name, email, phone, password, role, status) VALUES (?, ?, ?, ?, 'CITIZEN', 'ACTIVE')`,
      [cleanName, cleanEmail, phone ? String(phone).trim() : null, hashed]
    );

    const newUserId = result.lastID;
    const token = jwt.sign(
      { id: newUserId, name: cleanName, email: cleanEmail, role: 'CITIZEN' },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    // Initial welcome notification
    await dbRun(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [newUserId, 'Welcome to CivicFix', 'Thank you for joining. Report any civic issue in your neighborhood to initiate real-time municipal resolution.', 'INFO']
    );

    await recordAudit({ user: { id: newUserId, name: cleanName, role: 'CITIZEN' }, ip: req.ip }, 'USER_REGISTERED', `Citizen ${cleanName} registered account.`);

    res.json({
      message: 'Account created successfully',
      token,
      user: { id: newUserId, name: cleanName, email: cleanEmail, role: 'CITIZEN' }
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Standard Login (All Roles)
app.post('/api/auth/login', authLoginLimiter, async (req, res) => {
  try {
    const { email, password, expectedRole } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await dbGet(`
      SELECT u.*, d.name AS department_name, d.code AS department_code 
      FROM users u 
      LEFT JOIN departments d ON u.department_id = d.id 
      WHERE u.email = ?
    `, [cleanEmail]);

    // Constant-timing bcrypt verification before revealing account state (prevents enumeration)
    const passwordToCheck = user && typeof user.password === 'string' ? user.password : DUMMY_BCRYPT_HASH;
    const validPassword = bcrypt.compareSync(String(password), passwordToCheck);
    if (!user || !validPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'This account has been deactivated. Please contact municipal administration.' });
    }

    // Role check if logging in via role-specific portal
    if (expectedRole && user.role !== expectedRole) {
      return res.status(403).json({
        error: `Role mismatch: This login portal is reserved for ${expectedRole}. Your account role is ${user.role}.`
      });
    }

    const token = jwt.sign(
      { 
        id: user.id, 
        name: user.name, 
        email: user.email, 
        role: user.role, 
        department_id: user.department_id,
        department_name: user.department_name,
        department_code: user.department_code
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    await recordAudit({ user, ip: req.ip }, 'USER_LOGIN', `User logged in to ${user.role} portal (${user.department_name || 'System'}).`);

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        department_id: user.department_id,
        department_name: user.department_name,
        department_code: user.department_code
      }
    });
  } catch (err) {
    return sendServerError(res, err, 'LOGIN');
  }
});

// Forgot Password Request (Temporarily disabled until secure recovery channel is implemented)
app.post('/api/auth/forgot-password', passwordRecoveryLimiter, (req, res) => {
  return res.status(503).json({
    error: 'Password recovery is temporarily unavailable while security upgrades are underway. Please contact a municipal administrator for assistance.'
  });
});

// Reset Password with Token (Temporarily disabled until secure recovery channel is implemented)
app.post('/api/auth/reset-password', passwordRecoveryLimiter, (req, res) => {
  return res.status(503).json({
    error: 'Password recovery is temporarily unavailable while security upgrades are underway. Please contact a municipal administrator for assistance.'
  });
});

// Current User Profile & Notifications
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await dbGet(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.status, u.skills,
              d.name AS department_name, d.code AS department_code
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?`,
      [req.user.id]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Notifications List (strictly user-owned)
app.get('/api/notifications', authenticateToken, async (req, res) => {
  try {
    const items = await dbAll(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      [req.user.id]
    );
    res.json(items);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Mark single notification read (strictly user-owned)
app.patch('/api/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    const result = await dbRun(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!result.changes) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json({ success: true });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Mark all notifications read (strictly user-owned)
app.patch('/api/notifications/mark-all-read', authenticateToken, async (req, res) => {
  try {
    await dbRun('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// ==========================================
// 2. PUBLIC & COMMON DATA ROUTES
// ==========================================

// Departments List
app.get('/api/departments', async (req, res) => {
  try {
    const depts = await dbAll(`
      SELECT d.*, 
             COUNT(DISTINCT c.id) AS total_complaints,
             COUNT(DISTINCT w.id) AS worker_count
      FROM departments d
      LEFT JOIN complaints c ON c.department_id = d.id AND c.is_deleted_by_citizen = 0
      LEFT JOIN users w ON w.department_id = d.id AND w.role = 'WORKER'
      WHERE d.status = 'ACTIVE'
      GROUP BY d.id
      ORDER BY d.name ASC
    `);
    res.json(depts);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Categories List with Department Mapping
app.get('/api/categories', async (req, res) => {
  try {
    const cats = await dbAll(`
      SELECT c.*, d.name AS department_name, d.code AS department_code
      FROM categories c
      LEFT JOIN departments d ON c.department_id = d.id
      ORDER BY c.name ASC
    `);
    res.json(cats);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Department-to-Category Auto-routing helper (Database-backed)
const resolveDepartmentForCategory = async (categoryInput) => {
  if (!categoryInput) return null;
  const normalized = categoryInput.trim().toLowerCase();

  // 1. Direct match in categories table by name or code
  const catRecord = await dbGet(`
    SELECT department_id FROM categories 
    WHERE LOWER(TRIM(name)) = ? OR LOWER(TRIM(code)) = ?
  `, [normalized, normalized]);

  if (catRecord && catRecord.department_id) {
    return catRecord.department_id;
  }

  // 2. Flexible matching (handling '&' vs 'and', extra spacing)
  const altNormalized = normalized.replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ');
  const catRecordFuzzy = await dbGet(`
    SELECT department_id FROM categories 
    WHERE LOWER(REPLACE(REPLACE(name, '&', 'and'), '  ', ' ')) = ?
  `, [altNormalized]);

  if (catRecordFuzzy && catRecordFuzzy.department_id) {
    return catRecordFuzzy.department_id;
  }

  // 3. Fallback: inspect departments table JSON categories
  const depts = await dbAll('SELECT id, categories FROM departments WHERE status = "ACTIVE"');
  for (const d of depts) {
    try {
      const cats = JSON.parse(d.categories || '[]');
      for (const c of cats) {
        const cNorm = c.toLowerCase().trim();
        const cAlt = cNorm.replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ');
        if (cNorm === normalized || cAlt === altNormalized) {
          return d.id;
        }
      }
    } catch (e) {}
  }

  // 4. Return null if unmapped (Super Admin exception queue, no arbitrary defaults)
  return null;
};

// ==========================================
// 2.5 REVERSE GEOCODING SERVICE & CACHE
// ==========================================
// In-memory reverse-geocoding cache to respect Nominatim policy & rate limits
const geocodeCache = new Map();
const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24-hour cache

function formatNominatimAddress(data, lat, lon) {
  if (!data) return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  const addr = data.address || {};
  const parts = [];

  // Specific place / building / landmark
  const place = addr.amenity || addr.building || addr.shop || addr.office || addr.leisure || addr.historic || addr.tourism;
  if (place && !parts.includes(place)) parts.push(place);

  // Street / road
  const road = addr.road || addr.street || addr.pedestrian || addr.footway || addr.path || addr.highway;
  if (road && !parts.includes(road)) parts.push(road);

  // Locality / Neighborhood / Ward
  const subArea = addr.suburb || addr.neighbourhood || addr.residential || addr.quarter || addr.city_district || addr.ward;
  if (subArea && !parts.includes(subArea)) parts.push(subArea);

  // City / Town / Village / Municipality
  const city = addr.city || addr.town || addr.village || addr.municipality || addr.county;
  if (city && !parts.includes(city)) parts.push(city);

  // State / Province / District
  const state = addr.state || addr.province || addr.state_district;
  if (state && !parts.includes(state)) parts.push(state);

  // Postal code
  if (addr.postcode && !parts.includes(addr.postcode)) parts.push(addr.postcode);

  // Country
  if (addr.country && !parts.includes(addr.country)) parts.push(addr.country);

  if (parts.length > 0) {
    return parts.join(', ');
  }
  return data.display_name || `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

// Reverse Geocode Endpoint (Secured by token authentication, rate-limited via in-memory cache)
app.get('/api/location/reverse-geocode', authenticateToken, async (req, res) => {
  try {
    const { lat, lng } = req.query;
    if (!lat || !lng) {
      return res.status(400).json({ error: 'Latitude (lat) and longitude (lng) query parameters are required' });
    }

    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);

    if (isNaN(latNum) || latNum < -90 || latNum > 90) {
      return res.status(400).json({ error: 'Invalid latitude. Must be a decimal number between -90 and 90.' });
    }
    if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      return res.status(400).json({ error: 'Invalid longitude. Must be a decimal number between -180 and 180.' });
    }

    // Cache key with 4 decimal places (~11 meters precision)
    const cacheKey = `${latNum.toFixed(4)},${lngNum.toFixed(4)}`;
    const cached = geocodeCache.get(cacheKey);
    const now = Date.now();

    if (cached && (now - cached.timestamp < GEOCODE_CACHE_TTL_MS)) {
      return res.json({
        success: true,
        address: cached.address,
        displayName: cached.displayName,
        components: cached.components,
        coordinates: { latitude: latNum, longitude: lngNum },
        cached: true,
        attribution: 'Data © OpenStreetMap contributors, ODbL 1.0'
      });
    }

    // Call OpenStreetMap Nominatim reverse geocoder
    const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latNum)}&lon=${encodeURIComponent(lngNum)}&zoom=18&addressdetails=1`;
    
    // 7-second abort controller timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    try {
      const response = await fetch(nominatimUrl, {
        headers: {
          'User-Agent': 'CivicFix-Municipal-Portal/1.0 (contact@civicfix.gov.in)',
          'Accept': 'application/json',
          'Accept-Language': 'en'
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Nominatim returned HTTP ${response.status}`);
      }

      const data = await response.json();
      const formattedAddress = formatNominatimAddress(data, latNum, lngNum);
      const components = data.address || {};
      const state = components.state || '';
      const district = (components.county || components.district || components.state_district || '').replace(/ district$/i, '').trim();
      const city = components.city || components.town || components.village || components.suburb || components.municipality || '';
      const street = components.road || components.street || components.neighbourhood || components.suburb || data.name || '';

      // Store in memory cache
      geocodeCache.set(cacheKey, {
        address: formattedAddress,
        displayName: data.display_name || formattedAddress,
        state,
        district,
        city,
        street,
        components,
        timestamp: now
      });

      return res.json({
        success: true,
        address: formattedAddress,
        displayName: data.display_name || formattedAddress,
        state,
        district,
        city,
        street,
        components,
        coordinates: { latitude: latNum, longitude: lngNum },
        cached: false,
        attribution: 'Data © OpenStreetMap contributors, ODbL 1.0'
      });
    } catch (fetchErr) {
      clearTimeout(timeoutId);
      console.warn('Reverse geocoding fetch error:', fetchErr.message);
      return res.status(503).json({
        success: false,
        error: 'Reverse-geocoding service is temporarily unreachable. Coordinates have been captured; please enter your landmark address manually.',
        coordinates: { latitude: latNum, longitude: lngNum }
      });
    }
  } catch (err) {
    return sendServerError(res, err);
  }
});

// ==========================================
// HIERARCHICAL LOCATION ENGINE (State -> District -> City -> Street)
// ==========================================
const INDIAN_STATES = [
  'Tamil Nadu', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Punjab', 'Rajasthan', 'Sikkim', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'
];

const DISTRICTS_MAP = {
  'Tamil Nadu': [
    'Ariyalur', 'Chengalpattu', 'Chennai', 'Coimbatore', 'Cuddalore',
    'Dharmapuri', 'Dindigul', 'Erode', 'Kallakurichi', 'Kanchipuram',
    'Kanyakumari', 'Karur', 'Krishnagiri', 'Madurai', 'Mayiladuthurai',
    'Nagapattinam', 'Namakkal', 'Nilgiris', 'Perambalur', 'Pudukkottai',
    'Ramanathapuram', 'Ranipet', 'Salem', 'Sivaganga', 'Tenkasi',
    'Thanjavur', 'Theni', 'Thoothukudi', 'Tiruchirappalli', 'Tirunelveli',
    'Tirupathur', 'Tiruppur', 'Tiruvallur', 'Tiruvannamalai', 'Tiruvarur',
    'Vellore', 'Viluppuram', 'Virudhunagar'
  ],
  'Kerala': [
    'Alappuzha', 'Ernakulam', 'Idukki', 'Kannur', 'Kasaragod',
    'Kollam', 'Kottayam', 'Kozhikode', 'Malappuram', 'Palakkad',
    'Pathanamthitta', 'Thiruvananthapuram', 'Thrissur', 'Wayanad'
  ],
  'Karnataka': [
    'Bagalkot', 'Ballari', 'Belagavi', 'Bengaluru Rural', 'Bengaluru Urban',
    'Bidar', 'Chamarajanagar', 'Chikkaballapur', 'Chikkamagaluru', 'Chitradurga',
    'Dakshina Kannada', 'Davanagere', 'Dharwad', 'Gadag', 'Hassan',
    'Haveri', 'Kalaburagi', 'Kodagu', 'Kolar', 'Koppal',
    'Mandya', 'Mysuru', 'Raichur', 'Ramanagara', 'Shivamogga',
    'Tumakuru', 'Udupi', 'Uttara Kannada', 'Vijayapura', 'Yadgir'
  ],
  'Andhra Pradesh': [
    'Alluri Sitharama Raju', 'Anakapalli', 'Ananthapuramu', 'Annamayya', 'Bapatla',
    'Chittoor', 'Dr. B.R. Ambedkar Konaseema', 'East Godavari', 'Eluru', 'Guntur',
    'Kakinada', 'Krishna', 'Kurnool', 'Nandyal', 'NTR',
    'Palnadu', 'Parvathipuram Manyam', 'Prakasam', 'Sri Potti Sriramulu Nellore', 'Sri Sathya Sai',
    'Srikakulam', 'Tirupati', 'Visakhapatnam', 'Vizianagaram', 'West Godavari', 'YSR Kadapa'
  ],
  'Telangana': [
    'Adilabad', 'Bhadradri Kothagudem', 'Hyderabad', 'Jagtial', 'Jangaon',
    'Jayashankar Bhupalpally', 'Jogulamba Gadwal', 'Kamareddy', 'Karimnagar', 'Khammam',
    'Komaram Bheem Asifabad', 'Mahabubabad', 'Mahabubnagar', 'Mancherial', 'Medak',
    'Medchal-Malkajgiri', 'Mulugu', 'Nagarkurnool', 'Nalgonda', 'Narayanpet',
    'Nirmal', 'Nizamabad', 'Peddapalli', 'Rajanna Sircilla', 'Rangareddy',
    'Sangareddy', 'Siddipet', 'Suryapet', 'Vikarabad', 'Wanaparthy', 'Warangal', 'Hanamkonda', 'Yadadri Bhuvanagiri'
  ],
  'Maharashtra': [
    'Ahmednagar', 'Akola', 'Amravati', 'Aurangabad', 'Beed', 'Bhandara',
    'Buldhana', 'Chandrapur', 'Dhule', 'Gadchiroli', 'Gondia', 'Hingoli',
    'Jalgaon', 'Jalna', 'Kolhapur', 'Latur', 'Mumbai City', 'Mumbai Suburban',
    'Nagpur', 'Nanded', 'Nandurbar', 'Nashik', 'Osmanabad', 'Palghar',
    'Parbhani', 'Pune', 'Raigad', 'Ratnagiri', 'Sangli', 'Satara',
    'Sindhudurg', 'Solapur', 'Thane', 'Wardha', 'Washim', 'Yavatmal'
  ],
  'Delhi': [
    'Central Delhi', 'East Delhi', 'New Delhi', 'North Delhi', 'North East Delhi',
    'North West Delhi', 'Shahdara', 'South Delhi', 'South East Delhi', 'South West Delhi', 'West Delhi'
  ]
};

const CITIES_MAP = {
  'Chennai': [
    'Anna Nagar', 'T. Nagar', 'Adyar', 'Velachery', 'Mylapore', 'Tambaram',
    'Guindy', 'Ambattur', 'Royapettah', 'Thiruvanmiyur', 'Besant Nagar', 'Alwarpet',
    'Kodambakkam', 'Kilpauk', 'Perambur', 'Tondiarpet', 'Purasawalkam', 'Nungambakkam',
    'Pammal', 'Chromepet', 'Pallavaram', 'Madipakkam', 'Sholinganallur', 'Porur',
    'Egmore', 'Triplicane', 'Saidapet', 'Royapuram', 'Vadapalani', 'Koyambedu', 'Ashok Nagar'
  ],
  'Madurai': [
    'Madurai City', 'Iyer Bungalow', 'K.K. Nagar', 'Anna Nagar', 'Villapuram',
    'Sellur', 'Goripalayam', 'Teppakulam', 'Simmakkal', 'Thiruparankundram', 'Melur',
    'Usilampatti', 'Vadipatti', 'Thirumangalam', 'Alanganallur', 'Sholavandan', 'Othakadai',
    'Tallakulam', 'Arapalayam', 'Pudur', 'Bibikulam', 'Kochadai'
  ],
  'Coimbatore': [
    'Coimbatore City', 'Gandhipuram', 'RS Puram', 'Peelamedu', 'Singanallur',
    'Saibaba Colony', 'Saravanampatti', 'Ukkadam', 'Pollachi', 'Mettupalayam',
    'Sulur', 'Thondamuthur', 'Annur', 'Kinathukadavu', 'Valparai', 'Ramanathapuram', 'Vadavalli'
  ],
  'Tiruchirappalli': [
    'Tiruchirappalli City', 'Thillai Nagar', 'Srirangam', 'K.K. Nagar', 'Cantonment',
    'Ponmalai', 'Thuvakudi', 'Lalgudi', 'Manapparai', 'Musiri', 'Thiruverumbur',
    'Woraiyur', 'Palakkarai', 'Ariyamangalam', 'Golden Rock'
  ],
  'Salem': [
    'Salem City', 'Fairlands', 'Hasthampatti', 'Suramangalam', 'Shevapet',
    'Ammapet', 'Attur', 'Mettur', 'Omalur', 'Edappadi', 'Sankagiri', 'Yercaud'
  ],
  'Tirunelveli': [
    'Tirunelveli City', 'Palayamkottai', 'Vannarpettai', 'Melapalayam', 'Tirunelveli Town',
    'Ambasamudram', 'Nanguneri', 'Radhapuram', 'Cheranmahadevi', 'Tenkasi Border', 'Valliyur'
  ],
  'Erode': [
    'Erode City', 'Perundurai', 'Bhavani', 'Gobichettipalayam', 'Sathyamangalam',
    'Anthiyur', 'Kodumudi', 'Modakkurichi', 'Chithode', 'Surampatti'
  ],
  'Tiruppur': [
    'Tiruppur City', 'Avinashi', 'Dharapuram', 'Kangeyam', 'Madathukulam',
    'Palladam', 'Udumalaipettai', 'Vellakoil', 'Uthukuli'
  ],
  'Vellore': [
    'Vellore City', 'Katpadi', 'Gudiyatham', 'Anaicut', 'Kaniyambadi',
    'Sathuvachari', 'Bagayam', 'Thorapadi', 'Otteri'
  ],
  'Thanjavur': [
    'Thanjavur City', 'Kumbakonam', 'Papanasam', 'Pattukkottai', 'Peravurani',
    'Orathanadu', 'Thiruvaiyaru', 'Budalur', 'Medical College Area'
  ],
  'Dindigul': [
    'Dindigul City', 'Palani', 'Kodaikanal', 'Oddanchatram', 'Natham',
    'Nilakkottai', 'Vedasandur', 'Attur', 'Batlagundu'
  ],
  'Kanchipuram': [
    'Kanchipuram City', 'Sriperumbudur', 'Walajabad', 'Uthiramerur', 'Kundrathur'
  ],
  'Chengalpattu': [
    'Chengalpattu City', 'Tambaram South', 'Maraimalai Nagar', 'Mahabalipuram',
    'Kelambakkam', 'Guduvanchery', 'Singaperumal Koil', 'Thiruporur', 'Madurantakam'
  ],
  'Tiruvallur': [
    'Tiruvallur City', 'Avadi', 'Poonamallee', 'Gummidipoondi', 'Ponneri',
    'Thiruninravur', 'Tiruttani', 'Minjur', 'Uthukkottai'
  ],
  'Cuddalore': [
    'Cuddalore City', 'Chidambaram', 'Panruti', 'Vridhachalam', 'Neyveli',
    'Kattumannarkoil', 'Kurinjipadi', 'Bhuvanagiri'
  ],
  'Thoothukudi': [
    'Thoothukudi City', 'Kovilpatti', 'Tiruchendur', 'Sathankulam', 'Srivaikuntam',
    'Ottapidaram', 'Ettayapuram', 'Vilathikulam'
  ]
};

// 1. Get States (all Indian states & UTs, with search filtering)
app.get('/api/location/states', authenticateToken, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  let list = INDIAN_STATES;
  if (q) {
    list = list.filter(s => s.toLowerCase().includes(q));
  }
  res.json(list);
});

// 2. Get Districts by State
app.get('/api/location/districts', authenticateToken, async (req, res) => {
  const state = String(req.query.state || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let districts = DISTRICTS_MAP[state] || [];
  if (districts.length === 0 && state) {
    const foundState = Object.keys(DISTRICTS_MAP).find(s => s.toLowerCase() === state.toLowerCase());
    if (foundState) districts = DISTRICTS_MAP[foundState];
  }

  if (districts.length === 0 && state) {
    try {
      const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(state)}&limit=25`;
      const pRes = await fetch(pUrl);
      if (pRes.ok) {
        const pData = await pRes.json();
        const dSet = new Set();
        (pData.features || []).forEach(f => {
          const county = f.properties?.county || f.properties?.district;
          if (county) dSet.add(county.replace(/ district$/i, '').trim());
        });
        districts = Array.from(dSet);
      }
    } catch (e) {
      console.warn('Dynamic district fetch failed:', e.message);
    }
  }

  if (q) {
    districts = districts.filter(d => d.toLowerCase().includes(q));
  }
  res.json(districts);
});

// 3. Get Cities / Towns / Taluks by District & State
app.get('/api/location/cities', authenticateToken, async (req, res) => {
  const district = String(req.query.district || '').trim();
  const state = String(req.query.state || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let cities = CITIES_MAP[district] || [];
  if (cities.length === 0 && district) {
    const foundDist = Object.keys(CITIES_MAP).find(d => d.toLowerCase() === district.toLowerCase());
    if (foundDist) cities = CITIES_MAP[foundDist];
  }

  if (district || q) {
    try {
      const searchTerms = [q, district, state].filter(Boolean).join(' ');
      const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(searchTerms)}&limit=15`;
      const pRes = await fetch(pUrl);
      if (pRes.ok) {
        const pData = await pRes.json();
        const cSet = new Set(cities);
        (pData.features || []).forEach(f => {
          const cName = f.properties?.city || f.properties?.town || f.properties?.village || f.properties?.name;
          if (cName && cName.length < 35 && !cSet.has(cName)) {
            cSet.add(cName);
          }
        });
        cities = Array.from(cSet);
      }
    } catch (e) {}
  }

  if (q) {
    cities = cities.filter(c => c.toLowerCase().includes(q));
  }
  res.json(cities.slice(0, 30));
});

const DISTRICT_CENTERS = {
  'Madurai': { lat: 9.9252, lon: 78.1198, radiusKm: 55 },
  'Chennai': { lat: 13.0827, lon: 80.2707, radiusKm: 35 },
  'Coimbatore': { lat: 11.0168, lon: 76.9558, radiusKm: 55 },
  'Tiruchirappalli': { lat: 10.7905, lon: 78.7047, radiusKm: 55 },
  'Salem': { lat: 11.6643, lon: 78.1460, radiusKm: 55 },
  'Tirunelveli': { lat: 8.7139, lon: 77.7567, radiusKm: 55 },
  'Erode': { lat: 11.3410, lon: 77.7172, radiusKm: 50 },
  'Tiruppur': { lat: 11.1085, lon: 77.3411, radiusKm: 50 },
  'Vellore': { lat: 12.9165, lon: 79.1325, radiusKm: 50 },
  'Thanjavur': { lat: 10.7870, lon: 79.1378, radiusKm: 50 },
  'Dindigul': { lat: 10.3673, lon: 77.9803, radiusKm: 55 },
  'Kanchipuram': { lat: 12.8342, lon: 79.7036, radiusKm: 45 },
  'Chengalpattu': { lat: 12.6841, lon: 79.9836, radiusKm: 45 },
  'Tiruvallur': { lat: 13.1432, lon: 79.9074, radiusKm: 45 },
  'Cuddalore': { lat: 11.7480, lon: 79.7714, radiusKm: 50 },
  'Thoothukudi': { lat: 8.7642, lon: 78.1348, radiusKm: 55 },
  'Theni': { lat: 10.0104, lon: 77.4768, radiusKm: 45 },
  'Virudhunagar': { lat: 9.5872, lon: 77.9579, radiusKm: 50 },
  'Sivaganga': { lat: 9.8433, lon: 78.4809, radiusKm: 55 },
  'Ramanathapuram': { lat: 9.3639, lon: 78.8395, radiusKm: 55 },
  'Kanyakumari': { lat: 8.0883, lon: 77.5385, radiusKm: 40 },
  'Karur': { lat: 10.9601, lon: 78.0766, radiusKm: 45 },
  'Namakkal': { lat: 11.2189, lon: 78.1674, radiusKm: 45 },
  'Dharmapuri': { lat: 12.1211, lon: 78.1582, radiusKm: 50 },
  'Krishnagiri': { lat: 12.5186, lon: 78.2137, radiusKm: 55 },
  'Tiruvannamalai': { lat: 12.2253, lon: 79.0747, radiusKm: 50 },
  'Viluppuram': { lat: 11.9401, lon: 79.4861, radiusKm: 50 },
  'Kallakurichi': { lat: 11.7383, lon: 78.9639, radiusKm: 45 },
  'Ranipet': { lat: 12.9274, lon: 79.3330, radiusKm: 40 },
  'Tirupathur': { lat: 12.4958, lon: 78.5678, radiusKm: 40 },
  'Mayiladuthurai': { lat: 11.1075, lon: 79.6524, radiusKm: 40 },
  'Nagapattinam': { lat: 10.7672, lon: 79.8449, radiusKm: 40 },
  'Tiruvarur': { lat: 10.7725, lon: 79.6365, radiusKm: 40 },
  'Pudukkottai': { lat: 10.3797, lon: 78.8208, radiusKm: 50 },
  'Perambalur': { lat: 11.2342, lon: 78.8821, radiusKm: 40 },
  'Ariyalur': { lat: 11.1401, lon: 79.0786, radiusKm: 40 },
  'Nilgiris': { lat: 11.4102, lon: 76.6950, radiusKm: 45 },
  'Tenkasi': { lat: 8.9594, lon: 77.3161, radiusKm: 45 },
  'Bengaluru Urban': { lat: 12.9716, lon: 77.5946, radiusKm: 40 },
  'Hyderabad': { lat: 17.3850, lon: 78.4867, radiusKm: 45 },
  'Ernakulam': { lat: 9.9816, lon: 76.2999, radiusKm: 45 },
  'Thiruvananthapuram': { lat: 8.5241, lon: 76.9366, radiusKm: 45 }
};

const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Shared helper for multi-source street lookup (used by both /api/location/streets and /api/location/search)
const findStreetsForQuery = async ({ streetQuery = '', city = '', district = '', state = 'Tamil Nadu' }) => {
  const cleanStreet = String(streetQuery).trim();
  if (!cleanStreet || cleanStreet.length < 2) {
    return [];
  }

  const cleanDistrict = String(district).replace(/ district$/i, '').trim();
  const cleanCity = String(city).replace(/ City$/i, '').trim();

  // Determine district center coordinate for strict spatial filtering
  let center = DISTRICT_CENTERS[cleanDistrict] || null;
  if (!center && cleanDistrict) {
    const matchKey = Object.keys(DISTRICT_CENTERS).find(k => k.toLowerCase() === cleanDistrict.toLowerCase());
    if (matchKey) center = DISTRICT_CENTERS[matchKey];
  }

  // Dynamic center lookup if not in pre-mapped dictionary
  if (!center && cleanDistrict) {
    try {
      const dUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent([cleanDistrict, state, 'India'].filter(Boolean).join(' '))}&limit=1`;
      const dRes = await fetch(dUrl, { signal: AbortSignal.timeout(2000) });
      if (dRes.ok) {
        const dData = await dRes.json();
        const first = dData.features?.[0];
        if (first && first.geometry?.coordinates) {
          center = {
            lat: first.geometry.coordinates[1],
            lon: first.geometry.coordinates[0],
            radiusKm: 55
          };
        }
      }
    } catch (e) {}
  }

  if (!center) {
    center = { lat: 9.9252, lon: 78.1198, radiusKm: 60 };
  }

  const results = [];
  const seen = new Set();

  function addStreetResult(item) {
    const key = (item.name || item.street || '').toLowerCase().trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    results.push(item);
  }

  const allDistrictsInState = DISTRICTS_MAP[state] || DISTRICTS_MAP['Tamil Nadu'] || [];

  // Helper: detect if a string mentions a conflicting district
  function hasConflictingDistrict(text) {
    if (!text || !cleanDistrict) return false;
    const t = text.toLowerCase();
    const targetDistLower = cleanDistrict.toLowerCase();
    if (t.includes(targetDistLower)) return false;

    for (const otherD of allDistrictsInState) {
      const otherDLower = otherD.toLowerCase();
      if (otherDLower === targetDistLower) continue;
      if (t.includes(otherDLower)) {
        return true; // Conflicting district detected!
      }
    }
    return false;
  }

  // 1. Query Google Maps / Search Live Suggestions for real-world streets in this City
  const googleQueries = [
    `${cleanStreet} street ${cleanCity || cleanDistrict}`,
    `${cleanStreet} nagar ${cleanCity || cleanDistrict}`,
    `${cleanStreet} road ${cleanCity || cleanDistrict}`,
    `${cleanStreet} ${cleanCity || cleanDistrict}`
  ];

  await Promise.all(googleQueries.map(async (gq) => {
    try {
      const gUrl = `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(gq)}`;
      const gRes = await fetch(gUrl, { signal: AbortSignal.timeout(2500) });
      if (gRes.ok) {
        const gData = await gRes.json();
        const suggestions = gData[1] || [];
        for (const s of suggestions) {
          if (hasConflictingDistrict(s)) continue;
          if (/food|hospital|pincode|pin code|contact|number|photo|vs|timing|zone|review|news/i.test(s)) continue;

          // Remove trailing city/district if repeated
          let cleanedName = s.replace(new RegExp(`\\s*(?:in\\s*)?${cleanCity || cleanDistrict}\\s*.*$`, 'i'), '').trim();
          if (cleanedName.length >= 2) {
            const formatted = cleanedName.replace(/\b\w/g, c => c.toUpperCase());
            const fullAddress = `${formatted}, ${cleanCity ? cleanCity + ', ' : ''}${cleanDistrict}, ${state}, India`;
            addStreetResult({
              name: formatted,
              street: formatted,
              city: cleanCity || cleanDistrict,
              district: cleanDistrict,
              state,
              display_name: fullAddress,
              lat: center.lat,
              lon: center.lon,
              latitude: center.lat,
              longitude: center.lon,
              source: 'google_maps',
              type: 'street'
            });
          }
        }
      }
    } catch (e) {}
  }));

  // 2. Query Photon Engine with spatial biasing and strict distance radius
  try {
    const pQueries = [
      cleanStreet,
      [cleanStreet, cleanCity].filter(Boolean).join(' '),
      [cleanStreet, cleanDistrict].filter(Boolean).join(' ')
    ];

    for (const pq of pQueries) {
      if (!pq) continue;
      try {
        const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(pq)}&lat=${center.lat}&lon=${center.lon}&limit=12`;
        const pRes = await fetch(pUrl, { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(2500) });
        if (pRes.ok) {
          const data = await pRes.json();
          for (const f of (data.features || [])) {
            const p = f.properties || {};
            const coords = f.geometry?.coordinates || [];
            const name = p.name || p.street || '';
            if (!name) continue;

            const lat = coords[1];
            const lon = coords[0];
            if (!lat || !lon) continue;

            // Strict Spatial Radius Filter
            if (center && calculateDistanceKm(center.lat, center.lon, lat, lon) > center.radiusKm) {
              continue;
            }

            // Strict Conflicting District Rejection
            if (hasConflictingDistrict(p.county || '') || hasConflictingDistrict(p.city || '')) {
              continue;
            }

            const rCity = p.city || p.town || p.village || cleanCity || cleanDistrict;
            const rDistrict = (p.county || p.district || cleanDistrict).replace(/ district$/i, '');
            const fullAddress = [name, p.street && p.street !== name ? p.street : null, rCity, rDistrict, state, p.country || 'India']
              .filter(Boolean)
              .join(', ');

            addStreetResult({
              name,
              street: p.street || name,
              city: rCity,
              district: rDistrict,
              state,
              display_name: fullAddress,
              lat,
              lon,
              latitude: lat,
              longitude: lon,
              source: 'osm',
              type: p.osm_value || p.type || 'street'
            });
          }
        }
      } catch (err) {}
      if (results.length >= 12) break;
    }
  } catch (e) {}

  // 3. Exact user-typed street in this city (guarantees ANY street user wants is available and selectable)
  if (cleanStreet && cleanStreet.length >= 2) {
    const formattedUserStreet = cleanStreet.replace(/\b\w/g, c => c.toUpperCase());
    const fullAddress = `${formattedUserStreet}, ${cleanCity ? cleanCity + ', ' : ''}${cleanDistrict}, ${state}, India`;
    addStreetResult({
      name: formattedUserStreet,
      street: formattedUserStreet,
      city: cleanCity || cleanDistrict,
      district: cleanDistrict,
      state,
      display_name: fullAddress,
      lat: center.lat,
      lon: center.lon,
      latitude: center.lat,
      longitude: center.lon,
      source: 'city_direct',
      type: 'street'
    });
  }

  return results.slice(0, 20);
};

// 4. Get Streets & Localities (Multi-source street engine: Google Suggest + Photon + Nominatim strictly scoped to City & District)
app.get('/api/location/streets', authenticateToken, async (req, res) => {
  try {
    const list = await findStreetsForQuery({
      streetQuery: req.query.street || req.query.q || '',
      city: req.query.city || '',
      district: req.query.district || '',
      state: req.query.state || 'Tamil Nadu'
    });
    res.json(list);
  } catch (err) {
    return sendServerError(res, err, 'LOCATION_STREETS');
  }
});

// Backward-compatible search endpoint
app.get('/api/location/search', authenticateToken, async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();
    if (!query || query.length < 2) return res.json([]);
    const list = await findStreetsForQuery({ streetQuery: query });
    return res.json(list);
  } catch (err) {
    return res.json([]);
  }
});

// ==========================================
// 3. CITIZEN COMPLAINT WORKFLOW
// ==========================================

// Citizen Submit Complaint (Supports /api/citizen/complaints and /api/complaints, up to 5 photos)
app.post(['/api/citizen/complaints', '/api/complaints'], authenticateToken, requireRole('CITIZEN'), upload.fields([{ name: 'photos', maxCount: 5 }, { name: 'photo', maxCount: 5 }]), validateImageFile, async (req, res) => {
  const getUploadedFiles = () => {
    if (req.files && Array.isArray(req.files.photos) && req.files.photos.length > 0) {
      return req.files.photos;
    }
    if (req.files && Array.isArray(req.files.photo) && req.files.photo.length > 0) {
      return req.files.photo;
    }
    if (req.file) return [req.file];
    return [];
  };

  const cleanupAndRespond = (status, body) => {
    const files = getUploadedFiles();
    files.forEach(f => cleanupUploadedFile(f && f.path));
    return res.status(status).json(body);
  };

  try {
    const {
      title,
      description,
      category,
      location,
      latitude,
      longitude,
      location_accuracy,
      location_capture_method,
      priority,
      state,
      district,
      city,
      street
    } = req.body;

    const cleanState = state ? String(state).trim() : null;
    const cleanDistrict = district ? String(district).trim() : null;
    const cleanCity = city ? String(city).trim() : null;
    const cleanStreet = street ? String(street).trim() : null;
    const assembledLocation = [cleanStreet, cleanCity, cleanDistrict, cleanState].filter(Boolean).join(', ');
    const cleanLocation = String(location || assembledLocation || '').trim();

    if (!title || !String(title).trim() || !category || !String(category).trim() || !cleanLocation) {
      return cleanupAndRespond(400, { error: 'Title, category, and location are required' });
    }

    const cleanPriority = priority ? String(priority).trim() : 'Medium';
    if (!ALLOWED_PRIORITIES.has(cleanPriority)) {
      return cleanupAndRespond(400, { error: 'Invalid priority level. Must be Low, Medium, High, or Critical.' });
    }

    // Validate coordinate ranges
    let parsedLat = null;
    let parsedLng = null;
    let parsedAccuracy = null;
    let captureMethod = 'MANUAL';

    if (latitude !== undefined && latitude !== null && latitude !== '') {
      const latVal = parseFloat(latitude);
      if (isNaN(latVal) || latVal < -90 || latVal > 90) {
        return cleanupAndRespond(400, { error: 'Invalid latitude. Must be a decimal number between -90 and 90.' });
      }
      parsedLat = latVal;
    }

    if (longitude !== undefined && longitude !== null && longitude !== '') {
      const lngVal = parseFloat(longitude);
      if (isNaN(lngVal) || lngVal < -180 || lngVal > 180) {
        return cleanupAndRespond(400, { error: 'Invalid longitude. Must be a decimal number between -180 and 180.' });
      }
      parsedLng = lngVal;
    }

    if (location_accuracy !== undefined && location_accuracy !== null && location_accuracy !== '') {
      const accVal = parseFloat(location_accuracy);
      if (!isNaN(accVal) && accVal >= 0) {
        parsedAccuracy = accVal;
      }
    }

    if (location_capture_method && typeof location_capture_method === 'string') {
      captureMethod = location_capture_method.trim().toUpperCase() === 'GPS' ? 'GPS' : 'MANUAL';
    } else if (parsedLat !== null && parsedLng !== null) {
      captureMethod = 'GPS';
    }

    // Auto-route category to matching department
    const targetDeptId = await resolveDepartmentForCategory(category);

    const uploadedFiles = getUploadedFiles().slice(0, 5);
    const photoUrls = uploadedFiles.map(f => `/uploads/${f.filename}`);
    const photoUrl = photoUrls[0] || null;
    const photoUrlsJson = photoUrls.length > 0 ? JSON.stringify(photoUrls) : null;

    const nowIso = new Date().toISOString();
    const cleanTitle = String(title).trim();
    const cleanDescription = description ? String(description).trim() : '';
    const cleanCategory = String(category).trim();

    let complaintCode;
    let complaintId;

    // Atomic sequential complaint_code generation + initial records
    await runInTransaction(async () => {
      const maxRow = await dbGet(`
        SELECT COALESCE(MAX(CAST(SUBSTR(complaint_code, 4) AS INTEGER)), 1000) AS max_num
        FROM complaints
        WHERE complaint_code GLOB 'CF-[0-9]*'
      `);
      const nextNum = (maxRow && maxRow.max_num ? maxRow.max_num : 1000) + 1;
      complaintCode = `CF-${nextNum}`;

      const insertResult = await dbRun(`
        INSERT INTO complaints (
          complaint_code, citizen_id, title, description, category, department_id,
          location, state, district, city, street, latitude, longitude, location_accuracy, location_capture_method,
          photo_url, photo_urls, priority, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?)
      `, [
        complaintCode,
        req.user.id,
        cleanTitle,
        cleanDescription,
        cleanCategory,
        targetDeptId,
        cleanLocation,
        cleanState,
        cleanDistrict,
        cleanCity,
        cleanStreet,
        parsedLat,
        parsedLng,
        parsedAccuracy,
        captureMethod,
        photoUrl,
        photoUrlsJson,
        cleanPriority,
        nowIso,
        nowIso
      ]);

      complaintId = insertResult.lastID;

      const routingNote = targetDeptId
        ? 'Complaint registered and automatically routed to department queue.'
        : 'Complaint registered with unmapped category. Placed in Super Admin Exception Queue for sector routing.';
      await dbRun(`
        INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
        VALUES (?, 'Submitted', 'COMPLAINT_REGISTERED', ?, ?, 'CITIZEN', ?, ?)
      `, [complaintId, req.user.id, req.user.name, routingNote, nowIso]);

      // Send confirmation notification to citizen
      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'Complaint Registered', ?, 'SUCCESS', ?)
      `, [
        req.user.id,
        `Your complaint "${cleanTitle}" was logged with ID ${complaintCode}. Assigned to municipal department for verification.`,
        complaintId
      ]);

      // Notify active Department Admins if mapped, or active Super Admins if unmapped
      if (targetDeptId) {
        const deptAdmins = await dbAll(
          "SELECT id FROM users WHERE role = 'DEPT_ADMIN' AND department_id = ? AND status = 'ACTIVE'",
          [targetDeptId]
        );
        for (const admin of deptAdmins) {
          await dbRun(`
            INSERT INTO notifications (user_id, title, message, type, complaint_id)
            VALUES (?, 'New Issue Submitted', ?, 'INFO', ?)
          `, [
            admin.id,
            `New ${cleanCategory} reported: ${complaintCode} at ${cleanLocation}. Requires validation and crew dispatch.`,
            complaintId
          ]);
        }
      } else {
        const superAdmins = await dbAll("SELECT id FROM users WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE'");
        for (const sa of superAdmins) {
          await dbRun(`
            INSERT INTO notifications (user_id, title, message, type, complaint_id)
            VALUES (?, 'Unmapped Complaint Alert', ?, 'ALERT', ?)
          `, [
            sa.id,
            `Complaint ${complaintCode} has an unmapped category "${cleanCategory}". Manual department routing required.`,
            complaintId
          ]);
        }
      }
    });

    await recordAudit(req, 'COMPLAINT_SUBMITTED', `Citizen created complaint ${complaintCode} (${cleanCategory}) -> Dept: ${targetDeptId || 'UNMAPPED'}`);

    res.status(201).json({
      message: 'Complaint submitted successfully',
      complaint: {
        id: complaintId,
        complaint_code: complaintCode,
        title: cleanTitle,
        category: cleanCategory,
        department_id: targetDeptId,
        location: cleanLocation,
        state: cleanState,
        district: cleanDistrict,
        city: cleanCity,
        street: cleanStreet,
        latitude: parsedLat,
        longitude: parsedLng,
        location_accuracy: parsedAccuracy,
        location_capture_method: captureMethod,
        status: 'Submitted',
        created_at: nowIso,
        photo_url: photoUrl
      }
    });
  } catch (err) {
    cleanupUploadedFile(req.file && req.file.path);
    return sendServerError(res, err);
  }
});

// Helper to safely parse multi-photo URLs array from DB record
const parseComplaintPhotoUrls = (r) => {
  if (!r) return [];
  let urls = [];
  if (r.photo_urls) {
    if (Array.isArray(r.photo_urls)) {
      urls = r.photo_urls;
    } else if (typeof r.photo_urls === 'string') {
      try {
        const parsed = JSON.parse(r.photo_urls);
        if (Array.isArray(parsed)) urls = parsed;
      } catch (e) {}
    }
  }
  if (urls.length === 0 && r.photo_url) {
    urls = [r.photo_url];
  }
  urls = urls.filter(u => u && typeof u === 'string');

  // Deduplicate files by checking content hash if files exist on disk
  const uniqueUrls = [];
  const seenHashes = new Set();
  for (const u of urls) {
    try {
      const relPath = path.join(__dirname, u.startsWith('/') ? u.slice(1) : u);
      if (fs.existsSync(relPath)) {
        const h = crypto.createHash('md5').update(fs.readFileSync(relPath)).digest('hex');
        if (!seenHashes.has(h)) {
          seenHashes.add(h);
          uniqueUrls.push(u);
        }
      } else {
        if (!uniqueUrls.includes(u)) uniqueUrls.push(u);
      }
    } catch (e) {
      if (!uniqueUrls.includes(u)) uniqueUrls.push(u);
    }
  }
  return uniqueUrls;
};

// Citizen: Get My Complaints (Strictly authenticated citizen's own records)
app.get('/api/citizen/my-complaints', authenticateToken, requireRole('CITIZEN'), async (req, res) => {
  try {
    const { sort, category, status, search } = req.query;

    let query = `
      SELECT c.*, 
             d.name AS department_name,
             w.name AS worker_name,
             w.id AS worker_id,
             w.skills AS worker_skills,
             COALESCE(wf.overall_rating, r.rating) AS citizen_rating,
             COALESCE(wf.comments, r.comment) AS citizen_comment,
             wf.id AS feedback_id
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users w ON c.assigned_worker_id = w.id
      LEFT JOIN citizen_reviews r ON r.complaint_id = c.id
      LEFT JOIN worker_feedback wf ON wf.complaint_id = c.id AND wf.citizen_id = c.citizen_id
      WHERE c.citizen_id = ? AND c.is_deleted_by_citizen = 0
    `;
    const params = [req.user.id];

    if (category && category !== 'All Categories') {
      query += ' AND c.category = ?';
      params.push(category);
    }

    if (status && status !== 'All Statuses') {
      query += ' AND c.status = ?';
      params.push(status);
    }

    if (search && search.trim() !== '') {
      query += ' AND (c.complaint_code LIKE ? OR c.title LIKE ? OR c.location LIKE ? OR c.description LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }

    // FCFS and other sorting options
    switch (sort) {
      case 'oldest':
      case 'fcfs':
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
      case 'priority':
        query += ` ORDER BY CASE c.priority 
                    WHEN 'Critical' THEN 1 
                    WHEN 'High' THEN 2 
                    WHEN 'Medium' THEN 3 
                    WHEN 'Low' THEN 4 
                    ELSE 5 END ASC, c.created_at ASC`;
        break;
      case 'deadline':
        query += ' ORDER BY c.deadline ASC NULLS LAST, c.created_at ASC';
        break;
      case 'newest':
      default:
        query += ' ORDER BY c.created_at DESC, c.id DESC';
        break;
    }

    const rows = await dbAll(query, params);

    // Compute live overdue status from backend time
    const now = new Date();
    const enriched = rows.map(r => {
      const isOverdueNow = r.deadline && new Date(r.deadline) < now && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(r.status);
      const photoUrls = parseComplaintPhotoUrls(r);
      return {
        ...r,
        photo_urls: photoUrls,
        photo_url: photoUrls[0] || r.photo_url || null,
        is_overdue: isOverdueNow ? 1 : r.is_overdue,
        formatted_submitted: formatToIST(r.created_at),
        formatted_deadline: formatToIST(r.deadline)
      };
    });

    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Citizen / Admin: Delete Complaint with Ownership Verification & Cascade Cleanup
const handleDeleteComplaint = async (req, res) => {
  try {
    const identifier = req.params.id;
    if (!identifier) {
      return res.status(400).json({ error: 'Complaint ID or complaint code is required' });
    }

    // Lookup complaint by numeric ID or unique complaint code (e.g. CF-1001)
    const complaint = await dbGet(
      'SELECT * FROM complaints WHERE id = ? OR complaint_code = ?',
      [identifier, identifier]
    );

    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found or has already been deleted' });
    }

    // Security & Ownership Validation: citizens can only delete their own complaints (Super Admin exception)
    if (complaint.citizen_id !== req.user.id && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You can only delete your own complaints.' });
    }

    // Restriction: Cannot delete once officially verified and resolved (preserves historical municipal audit)
    if (complaint.status === 'Resolved' && req.user.role !== 'SUPER_ADMIN') {
      return res.status(400).json({
        error: `Cannot delete complaint ${complaint.complaint_code} because it has already been verified and resolved as completed municipal work.`
      });
    }

    const complaintId = complaint.id;
    const complaintCode = complaint.complaint_code;

    // Delete cascading records first inside atomic DB transaction, then remove files on disk
    await runInTransaction(async () => {
      await dbRun('DELETE FROM worker_feedback WHERE complaint_id = ?', [complaintId]);
      await dbRun('DELETE FROM complaint_timeline WHERE complaint_id = ?', [complaintId]);
      await dbRun('DELETE FROM deadline_history WHERE complaint_id = ?', [complaintId]);
      await dbRun('DELETE FROM citizen_reviews WHERE complaint_id = ?', [complaintId]);
      await dbRun('DELETE FROM notifications WHERE complaint_id = ?', [complaintId]);
      await dbRun('DELETE FROM complaints WHERE id = ?', [complaintId]);
    });

    // If a worker was assigned, notify them so their active job queue is cleared
    if (complaint.assigned_worker_id) {
      await dbRun(
        'INSERT INTO notifications (user_id, title, message, type, created_at) VALUES (?, ?, ?, ?, ?)',
        [complaint.assigned_worker_id, `Complaint ${complaintCode} Removed`, `Citizen removed complaint ${complaintCode}. Assignment has been cleared.`, 'INFO', new Date().toISOString()]
      );
    }

    // Remove uploaded photo and proof files from disk after DB commit
    cleanupUploadedFile(resolveUploadFilePath(complaint.photo_url));
    cleanupUploadedFile(resolveUploadFilePath(complaint.proof_url));
    cleanupUploadedFile(resolveUploadFilePath(complaint.cancellation_proof_url));

    // Record administrative / user audit trail
    await recordAudit(req, 'CITIZEN_DELETE_COMPLAINT', `Citizen deleted complaint ${complaintCode} (ID: ${complaintId}) permanently.`);

    res.json({
      success: true,
      message: `Complaint ${complaintCode} was successfully deleted.`,
      deleted_code: complaintCode,
      deleted_id: complaintId
    });
  } catch (err) {
    return sendServerError(res, err);
  }
};

app.delete('/api/citizen/complaints/:id', authenticateToken, requireRole('CITIZEN', 'SUPER_ADMIN'), handleDeleteComplaint);
app.delete('/api/complaints/:id', authenticateToken, requireRole('CITIZEN', 'SUPER_ADMIN'), handleDeleteComplaint);

// Citizen: Cancel Complaint with Reason & Valid Proof Upload
app.post('/api/citizen/complaints/:id/cancel-request', authenticateToken, requireRole('CITIZEN', 'SUPER_ADMIN'), upload.single('proof'), validateImageFile, async (req, res) => {
  try {
    const identifier = req.params.id;
    const { reason, notes } = req.body || {};
    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ? OR complaint_code = ?', [identifier, identifier]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    if (complaint.citizen_id !== req.user.id && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You can only cancel your own complaints.' });
    }

    if (complaint.status === 'Resolved') {
      return res.status(400).json({ error: 'Cannot cancel an issue that has already been verified and resolved.' });
    }

    const cancelReason = (reason || notes || 'Submitted by mistake / resolution no longer required.').trim();
    const cancellationProofUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const nowIso = new Date().toISOString();

    await dbRun(`
      UPDATE complaints 
      SET status = 'Cancelled',
          cancellation_reason = ?,
          cancellation_proof_url = COALESCE(?, cancellation_proof_url),
          updated_at = ?
      WHERE id = ?
    `, [cancelReason, cancellationProofUrl, nowIso, complaint.id]);

    await dbRun(
      'INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [complaint.id, 'Cancelled', 'COMPLAINT_CANCELLED', req.user.id, req.user.name, req.user.role, `Citizen cancelled complaint: ${cancelReason}${cancellationProofUrl ? ' (Valid proof attached)' : ''}`, nowIso]
    );

    if (complaint.department_id) {
      const admins = await dbAll('SELECT id FROM users WHERE role = "DEPT_ADMIN" AND department_id = ?', [complaint.department_id]);
      for (const a of admins) {
        await dbRun(
          'INSERT INTO notifications (user_id, complaint_id, title, message, type, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [a.id, complaint.id, `Complaint Cancelled (${complaint.complaint_code})`, `Citizen cancelled complaint ${complaint.complaint_code}. Reason: ${cancelReason}`, 'ALERT', nowIso]
        );
      }
    }

    if (complaint.assigned_worker_id) {
      await dbRun(
        'INSERT INTO notifications (user_id, complaint_id, title, message, type, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [complaint.assigned_worker_id, complaint.id, `Task Cancelled (${complaint.complaint_code})`, `Citizen cancelled complaint ${complaint.complaint_code}. Reason: ${cancelReason}. Assignment cleared.`, 'ALERT', nowIso]
      );
    }

    await recordAudit(req, 'CITIZEN_CANCEL_COMPLAINT', `Citizen cancelled complaint ${complaint.complaint_code}: ${cancelReason}`);

    res.json({
      success: true,
      message: `Complaint ${complaint.complaint_code} was successfully cancelled with valid proof.`,
      status: 'Cancelled',
      cancellation_proof_url: cancellationProofUrl
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Citizen: Check Review Eligibility & Assigned Workers
app.get('/api/citizen/complaints/:id/feedback-eligibility', authenticateToken, requireRole('CITIZEN'), async (req, res) => {
  try {
    const complaint = await dbGet(`
      SELECT c.*, d.name AS department_name 
      FROM complaints c 
      LEFT JOIN departments d ON c.department_id = d.id 
      WHERE c.id = ?
    `, [req.params.id]);

    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    if (complaint.citizen_id !== req.user.id) {
      return res.status(403).json({ error: 'Security violation: Only the reporting citizen can view feedback eligibility.' });
    }

    const isResolved = complaint.status === 'Resolved';

    // Collect all officially assigned workers for this complaint
    let workers = [];
    if (complaint.assigned_worker_id) {
      const primaryWorker = await dbGet(`
        SELECT u.id, u.name, u.skills, u.department_id, d.name AS department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.id = ?
      `, [complaint.assigned_worker_id]);
      if (primaryWorker) workers.push(primaryWorker);
    }

    // Include any previous/collaborating technicians from timeline
    const timelineWorkers = await dbAll(`
      SELECT DISTINCT u.id, u.name, u.skills, u.department_id, d.name AS department_name
      FROM complaint_timeline ct
      INNER JOIN users u ON ct.actor_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE ct.complaint_id = ? AND ct.actor_role = 'WORKER'
    `, [complaint.id]);

    for (const tw of timelineWorkers) {
      if (!workers.find(w => w.id === tw.id)) {
        workers.push(tw);
      }
    }

    // Get any existing feedback submitted by this citizen
    const existingFeedback = await dbAll(`
      SELECT wf.*, u.name AS worker_name, u.skills AS worker_skills
      FROM worker_feedback wf
      LEFT JOIN users u ON wf.worker_id = u.id
      WHERE wf.complaint_id = ? AND wf.citizen_id = ?
    `, [complaint.id, req.user.id]);

    const alreadyReviewed = workers.length > 0
      ? existingFeedback.length >= workers.length
      : existingFeedback.length > 0;

    res.json({
      eligible: isResolved && workers.length > 0 && !alreadyReviewed,
      status: complaint.status,
      is_resolved: isResolved,
      complaint: {
        id: complaint.id,
        complaint_code: complaint.complaint_code,
        title: complaint.title,
        status: complaint.status,
        department_name: complaint.department_name,
        location: complaint.location,
        verified_at: complaint.verified_at,
        created_at: complaint.created_at
      },
      assigned_workers: workers,
      existing_feedback: existingFeedback,
      already_reviewed: alreadyReviewed
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Citizen: Submit Individual Worker Ratings & Feedback
app.post('/api/citizen/complaints/:id/feedback', authenticateToken, requireRole('CITIZEN'), upload.single('photo'), validateImageFile, async (req, res) => {
  const cleanupAndRespond = (status, body) => {
    cleanupUploadedFile(req.file && req.file.path);
    return res.status(status).json(body);
  };

  try {
    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return cleanupAndRespond(404, { error: 'Complaint not found' });

    // 1. Only citizen who submitted complaint can review
    if (complaint.citizen_id !== req.user.id) {
      return cleanupAndRespond(403, { error: 'Security violation: Only the citizen who submitted the complaint can provide feedback.' });
    }

    // 2. Only Resolved complaints can be reviewed
    if (complaint.status !== 'Resolved') {
      return cleanupAndRespond(400, { error: 'Feedback is only permitted after official verified resolution.' });
    }

    // Sanitize optional feedback photo_url before touching DB
    let photoUrl = null;
    if (req.file) {
      photoUrl = `/uploads/${req.file.filename}`;
    } else if (req.body.photo_url !== undefined) {
      const mediaCheck = sanitizeMediaUrl(req.body.photo_url);
      if (!mediaCheck.valid) {
        return cleanupAndRespond(400, { error: mediaCheck.error });
      }
      photoUrl = mediaCheck.value;
    }

    // Parse worker reviews payload
    let reviewsToInsert = [];
    if (req.body.worker_ratings) {
      try {
        reviewsToInsert = typeof req.body.worker_ratings === 'string'
          ? JSON.parse(req.body.worker_ratings)
          : req.body.worker_ratings;
      } catch (e) {
        return cleanupAndRespond(400, { error: 'Invalid worker_ratings payload format.' });
      }
    } else {
      reviewsToInsert = [{
        worker_id: req.body.worker_id || complaint.assigned_worker_id,
        overall_rating: Number(req.body.overall_rating || req.body.rating),
        behaviour_rating: Number(req.body.behaviour_rating || req.body.overall_rating || req.body.rating),
        response_time_rating: Number(req.body.response_time_rating || req.body.overall_rating || req.body.rating),
        work_quality_rating: Number(req.body.work_quality_rating || req.body.overall_rating || req.body.rating),
        professionalism_rating: Number(req.body.professionalism_rating || req.body.overall_rating || req.body.rating),
        resolution_rating: Number(req.body.resolution_rating || req.body.overall_rating || req.body.rating),
        comments: req.body.comments || req.body.comment || '',
        sentiment: req.body.sentiment
      }];
    }

    if (!Array.isArray(reviewsToInsert) || reviewsToInsert.length === 0) {
      return cleanupAndRespond(400, { error: 'At least one worker rating is required.' });
    }

    // Fetch valid assigned worker IDs for this complaint
    const assignedWorkerIds = new Set();
    if (complaint.assigned_worker_id) assignedWorkerIds.add(complaint.assigned_worker_id);
    const timelineWorkers = await dbAll(
      "SELECT actor_id FROM complaint_timeline WHERE complaint_id = ? AND actor_role = 'WORKER'",
      [complaint.id]
    );
    timelineWorkers.forEach(w => assignedWorkerIds.add(w.actor_id));

    const overallComment = req.body.overall_comment ? req.body.overall_comment.trim() : null;

    // Pre-validate all worker IDs & duplicates before inserting so an invalid entry never partially persists
    for (const r of reviewsToInsert) {
      const workerId = Number(r.worker_id);
      if (!workerId) {
        return cleanupAndRespond(400, { error: 'Worker ID is required for each rating.' });
      }
      if (!assignedWorkerIds.has(workerId)) {
        return cleanupAndRespond(400, { error: `Worker ID ${workerId} is not officially assigned to complaint ${complaint.complaint_code}.` });
      }
      const dup = await dbGet(
        'SELECT id FROM worker_feedback WHERE complaint_id = ? AND worker_id = ? AND citizen_id = ?',
        [complaint.id, workerId, req.user.id]
      );
      if (dup) {
        return cleanupAndRespond(400, { error: `Feedback has already been submitted for worker #${workerId} on complaint ${complaint.complaint_code}.` });
      }
    }

    const insertedFeedback = [];

    for (const r of reviewsToInsert) {
      const workerId = Number(r.worker_id);
      if (!workerId) {
        return res.status(400).json({ error: 'Worker ID is required for each rating.' });
      }

      if (!assignedWorkerIds.has(workerId)) {
        return res.status(400).json({ error: `Worker ID ${workerId} is not officially assigned to complaint ${complaint.complaint_code}.` });
      }

      const overallRating = Math.max(1, Math.min(5, Math.round(Number(r.overall_rating) || 5)));
      const behaviourRating = Math.max(1, Math.min(5, Math.round(Number(r.behaviour_rating) || overallRating)));
      const responseTimeRating = Math.max(1, Math.min(5, Math.round(Number(r.response_time_rating) || overallRating)));
      const workQualityRating = Math.max(1, Math.min(5, Math.round(Number(r.work_quality_rating) || overallRating)));
      const professionalismRating = Math.max(1, Math.min(5, Math.round(Number(r.professionalism_rating) || overallRating)));
      const resolutionRating = Math.max(1, Math.min(5, Math.round(Number(r.resolution_rating) || overallRating)));

      const comments = (r.comments || r.comment || overallComment || '').trim();

      let sentiment = r.sentiment;
      if (!['Positive', 'Neutral', 'Negative'].includes(sentiment)) {
        sentiment = overallRating >= 4 ? 'Positive' : overallRating === 3 ? 'Neutral' : 'Negative';
      }

      // Check duplicate
      const existing = await dbGet(
        'SELECT id FROM worker_feedback WHERE complaint_id = ? AND worker_id = ? AND citizen_id = ?',
        [complaint.id, workerId, req.user.id]
      );
      if (existing) {
        return res.status(400).json({ error: `Feedback has already been submitted for worker #${workerId} on complaint ${complaint.complaint_code}.` });
      }

      const worker = await dbGet('SELECT * FROM users WHERE id = ?', [workerId]);
      const deptId = (worker && worker.department_id) || complaint.department_id;

      const result = await dbRun(`
        INSERT INTO worker_feedback (
          complaint_id, citizen_id, worker_id, department_id,
          overall_rating, behaviour_rating, response_time_rating,
          work_quality_rating, professionalism_rating, resolution_rating,
          comments, sentiment, photo_url, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `, [
        complaint.id, req.user.id, workerId, deptId,
        overallRating, behaviourRating, responseTimeRating,
        workQualityRating, professionalismRating, resolutionRating,
        comments, sentiment, photoUrl
      ]);

      insertedFeedback.push({
        id: result.lastID,
        worker_id: workerId,
        worker_name: worker ? worker.name : 'Field Technician',
        overall_rating: overallRating
      });

      // Notify the reviewed worker
      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'Citizen Feedback Received', ?, 'SUCCESS', ?)
      `, [
        workerId,
        `Citizen ${req.user.name} submitted a ${overallRating}-star (${sentiment}) review for complaint ${complaint.complaint_code}${comments ? ': "' + comments + '"' : '.'}`,
        complaint.id
      ]);
    }

    const firstReview = reviewsToInsert[0];
    const avgOverall = Math.round(reviewsToInsert.reduce((sum, r) => sum + (Number(r.overall_rating) || 5), 0) / reviewsToInsert.length);
    const combinedComments = reviewsToInsert.map(r => r.comments).filter(Boolean).join(' | ') || overallComment || '';

    // Synchronize legacy citizen_reviews
    await dbRun(`
      INSERT OR REPLACE INTO citizen_reviews (complaint_id, citizen_id, worker_id, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `, [complaint.id, req.user.id, firstReview.worker_id, avgOverall, combinedComments]);

    // Timeline entry
    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, 'Resolved', 'CITIZEN_FEEDBACK_SUBMITTED', ?, ?, 'CITIZEN', ?)
    `, [
      complaint.id,
      req.user.id,
      req.user.name,
      `Citizen rated ${reviewsToInsert.length} assigned worker(s) with average ${avgOverall}/5 stars.`
    ]);

    // Notify Super Admin
    const superAdmins = await dbAll("SELECT id FROM users WHERE role = 'SUPER_ADMIN'");
    for (const sa of superAdmins) {
      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'New Citizen Feedback', ?, 'INFO', ?)
      `, [
        sa.id,
        `Citizen ${req.user.name} submitted verified feedback for complaint ${complaint.complaint_code}. Average worker rating: ${avgOverall}/5 stars.`,
        complaint.id
      ]);
    }

    await recordAudit(req, 'CITIZEN_FEEDBACK', `Submitted feedback for complaint ${complaint.complaint_code} covering ${reviewsToInsert.length} worker(s).`);

    res.json({
      success: true,
      message: 'Thank you! Your feedback and ratings for the municipal crew have been recorded.',
      feedback: insertedFeedback
    });
  } catch (err) {
    cleanupUploadedFile(req.file && req.file.path);
    return sendServerError(res, err, 'FEEDBACK');
  }
});

// Citizen: Legacy Single-Review Endpoint (Maintained & Synchronized with worker_feedback)
app.post('/api/citizen/complaints/:id/review', authenticateToken, requireRole('CITIZEN'), async (req, res) => {
  try {
    const ratingNum = Number(req.body.rating);
    const { comment } = req.body;
    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res.status(400).json({ error: 'Valid integer rating between 1 and 5 is required' });
    }
    const rating = ratingNum;

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    if (complaint.citizen_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the reporting citizen can review this resolution.' });
    }

    if (complaint.status !== 'Resolved') {
      return res.status(400).json({ error: 'Reviews can only be submitted after verified resolution.' });
    }

    const existingReview = await dbGet('SELECT id FROM citizen_reviews WHERE complaint_id = ?', [complaint.id]);
    if (existingReview) {
      return res.status(400).json({ error: 'A review has already been submitted for this complaint.' });
    }

    const workerId = complaint.assigned_worker_id;

    await dbRun(`
      INSERT INTO citizen_reviews (complaint_id, citizen_id, worker_id, rating, comment)
      VALUES (?, ?, ?, ?, ?)
    `, [complaint.id, req.user.id, workerId, rating, comment ? comment.trim() : '']);

    if (workerId) {
      const sentiment = rating >= 4 ? 'Positive' : rating === 3 ? 'Neutral' : 'Negative';
      await dbRun(`
        INSERT OR IGNORE INTO worker_feedback (
          complaint_id, citizen_id, worker_id, department_id,
          overall_rating, behaviour_rating, response_time_rating,
          work_quality_rating, professionalism_rating, resolution_rating,
          comments, sentiment, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `, [
        complaint.id, req.user.id, workerId, complaint.department_id,
        rating, rating, rating, rating, rating, rating,
        comment ? comment.trim() : '', sentiment
      ]);

      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'Citizen Feedback Received', ?, 'SUCCESS', ?)
      `, [
        workerId,
        `Citizen ${req.user.name} submitted a ${rating}-star review for complaint ${complaint.complaint_code}.`,
        complaint.id
      ]);
    }

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, 'Resolved', 'CITIZEN_FEEDBACK_SUBMITTED', ?, ?, 'CITIZEN', ?)
    `, [complaint.id, req.user.id, req.user.name, `Citizen rated resolution ${rating}/5 stars.`]);

    res.json({ message: 'Thank you! Your feedback has been recorded.' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Get Detailed Complaint View with Timeline & History (Authenticated)
app.get('/api/complaints/:id', authenticateToken, async (req, res) => {
  try {
    const complaint = await dbGet(`
      SELECT c.*, 
             d.name AS department_name, d.code AS department_code,
             u.name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email,
             w.name AS worker_name, w.phone AS worker_phone,
             v.name AS verifier_name,
             r.rating AS citizen_rating, r.comment AS citizen_comment
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users u ON c.citizen_id = u.id
      LEFT JOIN users w ON c.assigned_worker_id = w.id
      LEFT JOIN users v ON c.verified_by = v.id
      LEFT JOIN citizen_reviews r ON r.complaint_id = c.id
      WHERE c.id = ?
    `, [req.params.id]);

    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    // Role Security Check
    if (req.user.role === 'CITIZEN' && complaint.citizen_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied: You can only view your own complaints.' });
    }
    if (req.user.role === 'WORKER' && complaint.assigned_worker_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied: This job is not assigned to you.' });
    }
    if (req.user.role === 'DEPT_ADMIN' && (!req.user.department_id || Number(complaint.department_id) !== Number(req.user.department_id))) {
      return res.status(403).json({ error: 'Access denied: Out of your departmental jurisdiction.' });
    }

    const timeline = await dbAll(
      'SELECT * FROM complaint_timeline WHERE complaint_id = ? ORDER BY created_at ASC',
      [complaint.id]
    );

    const deadlineHistory = await dbAll(
      'SELECT * FROM deadline_history WHERE complaint_id = ? ORDER BY created_at ASC',
      [complaint.id]
    );

    const workerFeedback = await dbAll(`
      SELECT wf.*, w.name AS worker_name, w.skills AS worker_skills
      FROM worker_feedback wf
      LEFT JOIN users w ON wf.worker_id = w.id
      WHERE wf.complaint_id = ?
      ORDER BY wf.created_at ASC
    `, [complaint.id]);

    const now = new Date();
    const isOverdueNow = complaint.deadline && new Date(complaint.deadline) < now && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(complaint.status);
    let overdueDurationMinutes = 0;
    if (isOverdueNow && complaint.deadline) {
      overdueDurationMinutes = Math.max(0, Math.floor((now - new Date(complaint.deadline)) / 60000));
    }

    const photoUrls = parseComplaintPhotoUrls(complaint);

    res.json({
      ...complaint,
      photo_urls: photoUrls,
      photo_url: photoUrls[0] || complaint.photo_url || null,
      is_overdue: isOverdueNow ? 1 : complaint.is_overdue,
      overdue_minutes: overdueDurationMinutes,
      formatted_submitted: formatToIST(complaint.created_at),
      formatted_deadline: formatToIST(complaint.deadline),
      timeline,
      deadline_history: deadlineHistory,
      worker_feedback: workerFeedback
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// ==========================================
// 4. DEPARTMENT ADMIN WORKFLOW
// ==========================================

// Department Admin Complaints List with Search, Filters, FCFS
app.get('/api/admin/complaints', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { category, status, priority, search, sort, overdue_only } = req.query;

    let query = `
      SELECT c.*, 
             d.name AS department_name, d.code AS department_code,
             u.name AS citizen_name, u.email AS citizen_email, u.phone AS citizen_phone,
             w.name AS worker_name, w.phone AS worker_phone,
             r.rating AS citizen_rating
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users u ON c.citizen_id = u.id
      LEFT JOIN users w ON c.assigned_worker_id = w.id
      LEFT JOIN citizen_reviews r ON r.complaint_id = c.id
      WHERE c.is_deleted_by_citizen = 0
    `;
    const params = [];

    // Filter by department permissions
    if (req.user.role === 'DEPT_ADMIN') {
      if (req.user.department_id) {
        query += ' AND c.department_id = ?';
        params.push(req.user.department_id);
      } else {
        return res.json([]);
      }
    } else if (req.user.role === 'SUPER_ADMIN') {
      const { department_id } = req.query;
      if (department_id && department_id !== 'all') {
        query += ' AND c.department_id = ?';
        params.push(parseInt(department_id, 10));
      }
    }

    if (category && category !== 'All Categories') {
      query += ' AND c.category = ?';
      params.push(category);
    }

    if (status && status !== 'All Statuses') {
      query += ' AND c.status = ?';
      params.push(status);
    }

    if (priority && priority !== 'All Priorities') {
      query += ' AND c.priority = ?';
      params.push(priority);
    }

    if (search && search.trim() !== '') {
      query += ' AND (c.complaint_code LIKE ? OR c.title LIKE ? OR c.location LIKE ? OR u.name LIKE ?)';
      const t = `%${search.trim()}%`;
      params.push(t, t, t, t);
    }

    if (overdue_only === 'true') {
      const nowIso = new Date().toISOString();
      query += " AND c.deadline IS NOT NULL AND c.deadline < ? AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked')";
      params.push(nowIso);
    }

    // FCFS (First-Come, First-Served) Ascending by submission timestamp
    switch (sort) {
      case 'oldest':
      case 'fcfs':
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
      case 'newest':
        query += ' ORDER BY c.created_at DESC, c.id DESC';
        break;
      case 'priority':
        query += ` ORDER BY CASE c.priority 
                    WHEN 'Critical' THEN 1 
                    WHEN 'High' THEN 2 
                    WHEN 'Medium' THEN 3 
                    WHEN 'Low' THEN 4 
                    ELSE 5 END ASC, c.created_at ASC`;
        break;
      case 'deadline':
        query += ' ORDER BY c.deadline ASC NULLS LAST, c.created_at ASC';
        break;
      case 'longest_overdue':
        query += ' ORDER BY c.deadline ASC NULLS LAST';
        break;
      default:
        // Default to FCFS as requested in Part 11
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
    }

    const rows = await dbAll(query, params);

    const now = new Date();
    const enriched = rows.map(r => {
      const isOverdueNow = r.deadline && new Date(r.deadline) < now && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(r.status);
      let overdueMinutes = 0;
      if (isOverdueNow && r.deadline) {
        overdueMinutes = Math.max(0, Math.floor((now - new Date(r.deadline)) / 60000));
      }
      const photoUrls = parseComplaintPhotoUrls(r);
      return {
        ...r,
        photo_urls: photoUrls,
        photo_url: photoUrls[0] || r.photo_url || null,
        is_overdue: isOverdueNow ? 1 : r.is_overdue,
        overdue_minutes: overdueMinutes,
        formatted_submitted: formatToIST(r.created_at),
        formatted_deadline: formatToIST(r.deadline)
      };
    });

    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Department Workers List (With current active workload and availability)
app.get('/api/admin/workers', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    let deptFilter = '';
    const params = [];

    if (req.user.role === 'DEPT_ADMIN') {
      if (!req.user.department_id) {
        return res.status(403).json({ error: 'Access denied: No department assigned to this Department Admin account.' });
      }
      deptFilter = 'AND u.department_id = ?';
      params.push(req.user.department_id);
    } else if (req.user.role === 'SUPER_ADMIN') {
      const { department_id } = req.query;
      if (department_id && department_id !== 'all') {
        deptFilter = 'AND u.department_id = ?';
        params.push(parseInt(department_id, 10));
      }
    }

    const workers = await dbAll(`
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.status, u.department_id,
             d.name AS department_name,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress') THEN 1 END) AS active_jobs,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS completed_jobs,
             ROUND(AVG(r.rating), 1) AS avg_rating
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN complaints c ON c.assigned_worker_id = u.id AND c.is_deleted_by_citizen = 0
      LEFT JOIN citizen_reviews r ON r.worker_id = u.id
      WHERE u.role = 'WORKER' ${deptFilter}
      GROUP BY u.id
      ORDER BY active_jobs ASC, u.name ASC
    `, params);

    res.json(workers);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Department Admin / Super Admin: Provision Worker Account (DEPT_ADMIN strictly scoped to own department)
app.post('/api/admin/workers', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, email, phone, password, department_id, skills, age, duty_status, max_capacity } = req.body;
    let targetDeptId = department_id;

    if (req.user.role === 'DEPT_ADMIN') {
      if (!req.user.department_id) {
        return res.status(403).json({ error: 'Access denied: No department assigned to this Department Admin account.' });
      }
      if (department_id !== undefined && department_id !== null && department_id !== '' && Number(department_id) !== Number(req.user.department_id)) {
        return res.status(403).json({ error: 'Department Admins can only create workers for their own department.' });
      }
      targetDeptId = req.user.department_id;
    }

    const created = await createWorkerAccount({
      name,
      email,
      phone,
      password,
      departmentId: targetDeptId,
      skills,
      age,
      dutyStatus: duty_status,
      maxCapacity: max_capacity
    });

    await recordAudit(req, 'ADD_WORKER_ADMIN', `Created worker ${created.worker_code} (${created.name}) in ${created.department_name}`);

    res.status(201).json({
      message: `Worker ${created.name} registered successfully with ID ${created.worker_code}`,
      id: created.id,
      worker_code: created.worker_code,
      department_id: created.department_id
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return sendServerError(res, err, 'CREATE_DEPT_WORKER');
  }
});

// Admin Review & Validation (Confirm/Correct Category, Department, Priority, Risk)
app.patch('/api/admin/complaints/:id/validate', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { category, department_id, priority, risk_level, notes } = req.body;

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    const jurisdictionErr = assertDeptAdminJurisdiction(req, complaint);
    if (jurisdictionErr) {
      return res.status(403).json({ error: jurisdictionErr });
    }

    let nextDeptId = department_id !== undefined && department_id !== null && department_id !== '' ? Number(department_id) : null;
    if (nextDeptId !== null) {
      if (req.user.role === 'DEPT_ADMIN' && nextDeptId !== Number(complaint.department_id)) {
        return res.status(403).json({ error: 'Department Admins cannot reassign complaints to other departments.' });
      }
      const dept = await dbGet('SELECT id FROM departments WHERE id = ? AND status = ?', [nextDeptId, 'ACTIVE']);
      if (!dept) {
        return res.status(400).json({ error: 'Target active department does not exist' });
      }
    }

    if (priority !== undefined && priority !== null && priority !== '' && !ALLOWED_PRIORITIES.has(String(priority))) {
      return res.status(400).json({ error: 'Invalid priority level. Must be Low, Medium, High, or Critical.' });
    }
    if (risk_level !== undefined && risk_level !== null && risk_level !== '' && !ALLOWED_RISK_LEVELS.has(String(risk_level))) {
      return res.status(400).json({ error: 'Invalid risk_level. Must be Low, Normal, High, or Severe.' });
    }

    await dbRun(`
      UPDATE complaints 
      SET category = COALESCE(?, category),
          department_id = COALESCE(?, department_id),
          priority = COALESCE(?, priority),
          risk_level = COALESCE(?, risk_level),
          status = CASE WHEN status = 'Submitted' THEN 'Under Review' ELSE status END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [category || null, nextDeptId, priority || null, risk_level || null, complaint.id]);

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, 'Under Review', 'COMPLAINT_VALIDATED', ?, ?, ?, ?)
    `, [
      complaint.id,
      req.user.id,
      req.user.name,
      req.user.role,
      notes || `Validated by ${req.user.name}. Priority set to ${priority || complaint.priority}, Risk: ${risk_level || complaint.risk_level}.`
    ]);

    await recordAudit(req, 'VALIDATE_COMPLAINT', `Validated complaint ${complaint.complaint_code}`);

    res.json({ message: 'Complaint parameters validated and updated' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Admin Set or Extend Deadline
app.patch('/api/admin/complaints/:id/deadline', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { deadline, durationMinutes, reason } = req.body;

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    const jurisdictionErr = assertDeptAdminJurisdiction(req, complaint);
    if (jurisdictionErr) {
      return res.status(403).json({ error: jurisdictionErr });
    }

    let finalDeadlineIso;
    if (durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== '') {
      const mins = parsePositiveInt(Number(durationMinutes), 1, 525600);
      if (mins === null) {
        return res.status(400).json({ error: 'durationMinutes must be a positive integer (1 to 525600 minutes)' });
      }
      finalDeadlineIso = new Date(Date.now() + mins * 60000).toISOString();
    } else if (deadline) {
      const parsedDate = new Date(deadline);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid deadline date format' });
      }
      finalDeadlineIso = parsedDate.toISOString();
    } else {
      return res.status(400).json({ error: 'Deadline date or durationMinutes is required' });
    }

    const oldDeadline = complaint.deadline;
    const nowIso = new Date().toISOString();

    await dbRun(`
      UPDATE complaints 
      SET deadline = ?,
          deadline_set_by = ?,
          deadline_set_at = ?,
          is_overdue = 0, -- Reset overdue flag until new deadline passes
          updated_at = ?
      WHERE id = ?
    `, [finalDeadlineIso, req.user.id, nowIso, nowIso, complaint.id]);

    // Record in deadline history for audit accountability
    await dbRun(`
      INSERT INTO deadline_history (complaint_id, old_deadline, new_deadline, changed_by, changer_name, reason)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      complaint.id,
      oldDeadline,
      finalDeadlineIso,
      req.user.id,
      req.user.name,
      reason || 'Official service deadline confirmed'
    ]);

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, ?, 'DEADLINE_CONFIGURED', ?, ?, ?, ?)
    `, [
      complaint.id,
      complaint.status,
      req.user.id,
      req.user.name,
      req.user.role,
      `Resolution deadline set to ${formatToIST(finalDeadlineIso)}. Reason: ${reason || 'Standard SLA allocation'}`
    ]);

    await recordAudit(req, 'SET_DEADLINE', `Set deadline for ${complaint.complaint_code} to ${finalDeadlineIso}`);

    res.json({
      message: 'Resolution deadline confirmed',
      deadline: finalDeadlineIso,
      formatted_deadline: formatToIST(finalDeadlineIso)
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Admin Assign or Reassign Worker
const handleAssignWorker = async (req, res) => {
  try {
    const complaint_id = req.params.id || req.body.complaint_id;
    const { worker_id, instructions } = req.body;
    const deadline_minutes = req.body.deadline_minutes || req.body.durationMinutes;

    if (!complaint_id || !worker_id) {
      return res.status(400).json({ error: 'Complaint ID and Worker ID are required' });
    }

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [complaint_id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    const jurisdictionErr = assertDeptAdminJurisdiction(req, complaint);
    if (jurisdictionErr) {
      return res.status(403).json({ error: jurisdictionErr });
    }

    if (complaint.is_deleted_by_citizen || ['Resolved', 'Rejected', 'Cancelled'].includes(complaint.status)) {
      return res.status(400).json({ error: `Cannot assign worker to a complaint in '${complaint.status}' state.` });
    }

    const worker = await dbGet('SELECT id, name, role, department_id, status FROM users WHERE id = ?', [worker_id]);
    if (!worker || worker.role !== 'WORKER') {
      return res.status(400).json({ error: 'Selected user is not an active field worker' });
    }

    if (worker.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Cannot assign to an inactive worker' });
    }

    if (req.user.role === 'DEPT_ADMIN' && Number(worker.department_id) !== Number(req.user.department_id)) {
      return res.status(403).json({ error: 'Department Admins can only assign workers belonging to their own department.' });
    }

    const nowIso = new Date().toISOString();
    let calculatedDeadline = complaint.deadline;

    if (deadline_minutes !== undefined && deadline_minutes !== null && deadline_minutes !== '') {
      const mins = parsePositiveInt(Number(deadline_minutes), 1, 525600);
      if (mins === null) {
        return res.status(400).json({ error: 'deadline_minutes must be a positive integer (1 to 525600)' });
      }
      calculatedDeadline = new Date(Date.now() + mins * 60000).toISOString();
    } else if (!calculatedDeadline) {
      // Default to 48 hours SLA if none set
      calculatedDeadline = new Date(Date.now() + 48 * 3600000).toISOString();
    }

    const isReassign = complaint.assigned_worker_id && complaint.assigned_worker_id !== worker.id;

    await dbRun(`
      UPDATE complaints 
      SET assigned_worker_id = ?,
          assigned_at = ?,
          status = 'Assigned',
          deadline = ?,
          deadline_set_by = COALESCE(deadline_set_by, ?),
          deadline_set_at = COALESCE(deadline_set_at, ?),
          updated_at = ?
      WHERE id = ?
    `, [worker.id, nowIso, calculatedDeadline, req.user.id, nowIso, nowIso, complaint.id]);

    const timelineAction = isReassign ? 'WORKER_REASSIGNED' : 'WORKER_ASSIGNED';
    const timelineNote = isReassign
      ? `Reassigned from previous crew to ${worker.name}. Instructions: ${instructions || 'Priority dispatch'}`
      : `Assigned to field technician ${worker.name}. Instructions: ${instructions || 'Conduct site inspection and proceed with repair'}`;

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, 'Assigned', ?, ?, ?, ?, ?)
    `, [complaint.id, timelineAction, req.user.id, req.user.name, req.user.role, timelineNote]);

    // Notify assigned worker
    await dbRun(`
      INSERT INTO notifications (user_id, title, message, type, complaint_id)
      VALUES (?, 'New Task Dispatched', ?, 'INFO', ?)
    `, [
      worker.id,
      `Task ${complaint.complaint_code} (${complaint.title}) at ${complaint.location} assigned to your queue. Target: ${formatToIST(calculatedDeadline)}.`,
      complaint.id
    ]);

    // Notify citizen
    await dbRun(`
      INSERT INTO notifications (user_id, title, message, type, complaint_id)
      VALUES (?, 'Crew Dispatched', ?, 'INFO', ?)
    `, [
      complaint.citizen_id,
      `Technician ${worker.name} from municipal crew has been assigned to your issue ${complaint.complaint_code}.`,
      complaint.id
    ]);

    await recordAudit(req, 'ASSIGN_WORKER', `Assigned complaint ${complaint.complaint_code} to worker ${worker.name}`);

    res.json({
      message: isReassign ? 'Worker reassigned successfully' : 'Worker assigned successfully',
      worker_name: worker.name,
      status: 'Assigned',
      deadline: calculatedDeadline
    });
  } catch (err) {
    return sendServerError(res, err);
  }
};

app.post('/api/admin/assign', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), handleAssignWorker);
app.post('/api/admin/complaints/:id/assign', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), handleAssignWorker);
app.patch('/api/admin/complaints/:id/assign', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), handleAssignWorker);

// Admin Verify Completion & Mark Resolved (Or Return for Correction)
app.post('/api/admin/complaints/:id/verify', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { decision, notes } = req.body; // decision: 'APPROVE' or 'RETURN_FOR_WORK'

    if (!['APPROVE', 'RETURN_FOR_WORK'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be either APPROVE or RETURN_FOR_WORK' });
    }

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    const jurisdictionErr = assertDeptAdminJurisdiction(req, complaint);
    if (jurisdictionErr) {
      return res.status(403).json({ error: jurisdictionErr });
    }

    if (complaint.status !== 'Awaiting Verification' && complaint.status !== 'In Progress') {
      return res.status(400).json({
        error: `Complaint must be in 'Awaiting Verification' to verify. Current status: ${complaint.status}`
      });
    }

    const nowIso = new Date().toISOString();

    if (decision === 'APPROVE') {
      // Mark official status to Resolved
      await dbRun(`
        UPDATE complaints 
        SET status = 'Resolved',
            verified_at = ?,
            verified_by = ?,
            verification_notes = ?,
            is_overdue = 0, -- Exclude from active overdue count once verified
            updated_at = ?
        WHERE id = ?
      `, [nowIso, req.user.id, notes || 'Field repair evidence inspected and verified compliant with municipal standards.', nowIso, complaint.id]);

      await dbRun(`
        INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
        VALUES (?, 'Resolved', 'VERIFICATION_APPROVED', ?, ?, ?, ?)
      `, [
        complaint.id,
        req.user.id,
        req.user.name,
        req.user.role,
        notes || 'Verified resolved by Department Administration. Citizen review unlocked.'
      ]);

      // Notify citizen to rate and review
      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'Issue Resolved & Verified', ?, 'SUCCESS', ?)
      `, [
        complaint.citizen_id,
        `Your complaint ${complaint.complaint_code} (${complaint.title}) has been verified as RESOLVED. Please rate our crew's work.`,
        complaint.id
      ]);

      // Notify worker
      if (complaint.assigned_worker_id) {
        await dbRun(`
          INSERT INTO notifications (user_id, title, message, type, complaint_id)
          VALUES (?, 'Work Verified', ?, 'SUCCESS', ?)
        `, [
          complaint.assigned_worker_id,
          `Your completion evidence for ${complaint.complaint_code} was verified and approved by ${req.user.name}.`,
          complaint.id
        ]);
      }

      await recordAudit(req, 'VERIFY_RESOLVED', `Verified resolution for ${complaint.complaint_code}`);

      res.json({ message: 'Complaint verified and officially marked Resolved' });
    } else {
      // Return for rework
      await dbRun(`
        UPDATE complaints 
        SET status = 'In Progress',
            verification_notes = ?,
            updated_at = ?
        WHERE id = ?
      `, [notes || 'Additional remediation required on site.', nowIso, complaint.id]);

      await dbRun(`
        INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
        VALUES (?, 'In Progress', 'REWORK_REQUESTED', ?, ?, ?, ?)
      `, [
        complaint.id,
        req.user.id,
        req.user.name,
        req.user.role,
        `Evidence returned for correction: ${notes || 'Site photo unclear or repair incomplete. Please re-inspect.'}`
      ]);

      if (complaint.assigned_worker_id) {
        await dbRun(`
          INSERT INTO notifications (user_id, title, message, type, complaint_id)
          VALUES (?, 'Rework Required', ?, 'WARNING', ?)
        `, [
          complaint.assigned_worker_id,
          `Task ${complaint.complaint_code} was returned for correction: ${notes || 'Further on-site work required.'}`,
          complaint.id
        ]);
      }

      await recordAudit(req, 'REQUEST_REWORK', `Returned ${complaint.complaint_code} for rework`);

      res.json({ message: 'Complaint returned to field crew for correction' });
    }
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Reject Invalid or Duplicate Complaint
app.post('/api/admin/complaints/:id/reject', authenticateToken, requireRole('DEPT_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { reason } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Rejection reason is required' });
    }

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    const jurisdictionErr = assertDeptAdminJurisdiction(req, complaint);
    if (jurisdictionErr) {
      return res.status(403).json({ error: jurisdictionErr });
    }

    if (complaint.is_deleted_by_citizen || ['Resolved', 'Rejected', 'Cancelled'].includes(complaint.status)) {
      return res.status(400).json({ error: `Cannot reject a complaint that is already '${complaint.status}'.` });
    }

    const nowIso = new Date().toISOString();
    await dbRun(`
      UPDATE complaints 
      SET status = 'Rejected',
          rejection_reason = ?,
          is_overdue = 0,
          updated_at = ?
      WHERE id = ?
    `, [reason.trim(), nowIso, complaint.id]);

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, 'Rejected', 'COMPLAINT_REJECTED', ?, ?, ?, ?)
    `, [complaint.id, req.user.id, req.user.name, req.user.role, `Rejected: ${reason.trim()}`]);

    await dbRun(`
      INSERT INTO notifications (user_id, title, message, type, complaint_id)
      VALUES (?, 'Complaint Not Accepted', ?, 'ALERT', ?)
    `, [
      complaint.citizen_id,
      `Your complaint ${complaint.complaint_code} was reviewed and rejected. Reason: ${reason.trim()}`,
      complaint.id
    ]);

    await recordAudit(req, 'REJECT_COMPLAINT', `Rejected ${complaint.complaint_code}: ${reason.trim()}`);

    res.json({ message: 'Complaint rejected with official recorded reason' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// ==========================================
// 5. WORKER FIELD OPERATIONS WORKFLOW
// ==========================================

// Worker: My Dispatched Tasks Queue
app.get('/api/worker/tasks', authenticateToken, requireRole('WORKER'), async (req, res) => {
  try {
    const { status, sort } = req.query;

    let query = `
      SELECT c.*, 
             d.name AS department_name,
             u.name AS citizen_name, u.phone AS citizen_phone
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users u ON c.citizen_id = u.id
      WHERE c.assigned_worker_id = ? AND c.is_deleted_by_citizen = 0
    `;
    const params = [req.user.id];

    if (status && status !== 'All') {
      query += ' AND c.status = ?';
      params.push(status);
    }

    switch (sort) {
      case 'oldest':
      case 'fcfs':
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
      case 'deadline':
        query += ' ORDER BY c.deadline ASC NULLS LAST, c.created_at ASC';
        break;
      default:
        // Priority first, then nearest deadline
        query += ` ORDER BY CASE c.priority 
                    WHEN 'Critical' THEN 1 
                    WHEN 'High' THEN 2 
                    WHEN 'Medium' THEN 3 
                    WHEN 'Low' THEN 4 
                    ELSE 5 END ASC, c.deadline ASC NULLS LAST`;
        break;
    }

    const tasks = await dbAll(query, params);

    const now = new Date();
    const enriched = tasks.map(t => {
      const isOverdueNow = t.deadline && new Date(t.deadline) < now && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(t.status);
      const photoUrls = parseComplaintPhotoUrls(t);
      return {
        ...t,
        photo_urls: photoUrls,
        photo_url: photoUrls[0] || t.photo_url || null,
        is_overdue: isOverdueNow ? 1 : t.is_overdue,
        formatted_submitted: formatToIST(t.created_at),
        formatted_deadline: formatToIST(t.deadline)
      };
    });

    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Worker: Update Task Progress State (Assigned -> In Progress -> Blocked)
app.patch('/api/worker/tasks/:id/status', authenticateToken, requireRole('WORKER'), upload.single('proof'), validateImageFile, async (req, res) => {
  try {
    const { status, notes, blocked_reason } = req.body;

    const allowedTransitions = ['In Progress', 'Blocked'];
    if (!allowedTransitions.includes(status)) {
      return res.status(400).json({
        error: `Workers cannot set status to '${status}'. Use completion evidence upload to request verification.`
      });
    }

    const task = await dbGet(
      'SELECT * FROM complaints WHERE id = ? AND assigned_worker_id = ?',
      [req.params.id, req.user.id]
    );

    if (!task) return res.status(404).json({ error: 'Assigned task not found for this worker' });

    if (task.is_deleted_by_citizen || ['Awaiting Verification', 'Resolved', 'Rejected', 'Cancelled'].includes(task.status)) {
      return res.status(400).json({ error: `Cannot change task status while ticket is '${task.status}'.` });
    }

    const proofUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const nowIso = new Date().toISOString();
    await dbRun(`
      UPDATE complaints 
      SET status = ?,
          worker_notes = COALESCE(?, worker_notes),
          blocked_reason = CASE WHEN ? = 'Blocked' THEN ? ELSE blocked_reason END,
          proof_url = COALESCE(?, proof_url),
          is_overdue = CASE WHEN ? = 'Blocked' THEN 0 ELSE is_overdue END,
          updated_at = ?
      WHERE id = ?
    `, [status, notes, status, blocked_reason, proofUrl, status, nowIso, task.id]);

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
      VALUES (?, ?, ?, ?, ?, 'WORKER', ?, ?)
    `, [
      task.id,
      status,
      status === 'Blocked' ? 'TASK_BLOCKED' : 'TASK_COMMENCED',
      req.user.id,
      req.user.name,
      status === 'Blocked' ? `Blocked: ${blocked_reason || notes}${proofUrl ? ' (Evidence attached)' : ''}` : `Commenced on-site repair. Notes: ${notes || 'Crew mobilized'}`,
      nowIso
    ]);

    // If blocked, notify department admin and citizen immediately
    if (status === 'Blocked') {
      if (task.department_id) {
        const deptAdmins = await dbAll("SELECT id FROM users WHERE role = 'DEPT_ADMIN' AND department_id = ?", [task.department_id]);
        for (const adm of deptAdmins) {
          await dbRun(`
            INSERT INTO notifications (user_id, title, message, type, complaint_id, created_at)
            VALUES (?, 'Crew Blocked on Site', ?, 'ALERT', ?, ?)
          `, [
            adm.id,
            `Worker ${req.user.name} reported job ${task.complaint_code} BLOCKED. Reason: ${blocked_reason || notes}`,
            task.id,
            nowIso
          ]);
        }
      }
      if (task.citizen_id) {
        await dbRun(`
          INSERT INTO notifications (user_id, title, message, type, complaint_id, created_at)
          VALUES (?, 'Work Blocked / On Hold', ?, 'ALERT', ?, ?)
        `, [
          task.citizen_id,
          `Work on complaint ${task.complaint_code} has been reported blocked by technician: ${blocked_reason || notes}`,
          task.id,
          nowIso
        ]);
      }
    }

    await recordAudit(req, 'WORKER_UPDATE_STATUS', `Worker updated ${task.complaint_code} to ${status}`);

    res.json({ message: `Task status updated to ${status}` });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Worker: Upload Completion Evidence & Submit for Verification
app.post('/api/worker/tasks/:id/submit-evidence', authenticateToken, requireRole('WORKER'), upload.single('proof'), validateImageFile, async (req, res) => {
  try {
    const { notes } = req.body;

    const task = await dbGet(
      'SELECT * FROM complaints WHERE id = ? AND assigned_worker_id = ?',
      [req.params.id, req.user.id]
    );

    if (!task) {
      cleanupUploadedFile(req.file && req.file.path);
      return res.status(404).json({ error: 'Assigned task not found for this worker' });
    }

    if (task.is_deleted_by_citizen || ['Resolved', 'Rejected', 'Cancelled'].includes(task.status)) {
      cleanupUploadedFile(req.file && req.file.path);
      return res.status(400).json({ error: `Cannot submit completion evidence for a '${task.status}' complaint.` });
    }

    if (!req.file && !task.proof_url) {
      return res.status(400).json({ error: 'Proof photo is mandatory to submit for verification' });
    }

    const proofUrl = req.file ? `/uploads/${req.file.filename}` : task.proof_url;
    const nowIso = new Date().toISOString();

    // Set status to 'Awaiting Verification' (Workers cannot mark Resolved directly)
    await dbRun(`
      UPDATE complaints 
      SET status = 'Awaiting Verification',
          proof_url = ?,
          proof_notes = ?,
          completion_submitted_at = ?,
          updated_at = ?
      WHERE id = ?
    `, [proofUrl, notes ? notes.trim() : 'Work completed as per specifications', nowIso, nowIso, task.id]);

    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes)
      VALUES (?, 'Awaiting Verification', 'EVIDENCE_SUBMITTED', ?, ?, 'WORKER', ?)
    `, [
      task.id,
      req.user.id,
      req.user.name,
      `Work completion proof uploaded. Notes: ${notes || 'Repair completed. Awaiting admin inspection signoff.'}`
    ]);

    // Notify Department Admins to inspect and verify
    const deptAdmins = await dbAll(
      "SELECT id FROM users WHERE role = 'DEPT_ADMIN' AND department_id = ?",
      [task.department_id]
    );
    for (const adm of deptAdmins) {
      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'Evidence Awaiting Signoff', ?, 'INFO', ?)
      `, [
        adm.id,
        `Worker ${req.user.name} submitted resolution evidence for ${task.complaint_code}. Inspection required.`,
        task.id
      ]);
    }

    await recordAudit(req, 'SUBMIT_EVIDENCE', `Worker submitted completion proof for ${task.complaint_code}`);

    res.json({
      message: 'Evidence submitted successfully. Ticket is now Awaiting Verification by Department Admin.',
      proof_url: proofUrl,
      status: 'Awaiting Verification'
    });
  } catch (err) {
    cleanupUploadedFile(req.file && req.file.path);
    return sendServerError(res, err, 'SUBMIT_EVIDENCE');
  }
});

// Worker: My Performance & Individual Rating Records (Strictly Authenticated Worker)
app.get('/api/worker/my-performance', authenticateToken, requireRole('WORKER'), async (req, res) => {
  try {
    const workerId = req.user.id;

    // Worker profile
    const worker = await dbGet(`
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.department_id, d.name AS department_name
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.id = ?
    `, [workerId]);

    // Overall aggregate stats
    const stats = await dbGet(`
      SELECT 
        COUNT(*) AS total_reviews,
        ROUND(AVG(overall_rating), 1) AS average_rating,
        ROUND(AVG(behaviour_rating), 1) AS avg_behaviour,
        ROUND(AVG(response_time_rating), 1) AS avg_response_time,
        ROUND(AVG(work_quality_rating), 1) AS avg_work_quality,
        ROUND(AVG(professionalism_rating), 1) AS avg_professionalism,
        ROUND(AVG(resolution_rating), 1) AS avg_resolution,
        COUNT(CASE WHEN overall_rating >= 4 THEN 1 END) AS positive_reviews,
        COUNT(CASE WHEN overall_rating = 3 THEN 1 END) AS neutral_reviews,
        COUNT(CASE WHEN overall_rating <= 2 THEN 1 END) AS negative_reviews
      FROM worker_feedback
      WHERE worker_id = ?
    `, [workerId]);

    // Star rating distribution (1 to 5)
    const distRows = await dbAll(`
      SELECT overall_rating, COUNT(*) AS count
      FROM worker_feedback
      WHERE worker_id = ?
      GROUP BY overall_rating
    `, [workerId]);

    const ratingDistribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    distRows.forEach(r => {
      ratingDistribution[r.overall_rating] = r.count;
    });

    // Monthly trends
    const monthlyTrends = await dbAll(`
      SELECT strftime('%Y-%m', created_at) AS month,
             COUNT(*) AS count,
             ROUND(AVG(overall_rating), 1) AS average_rating
      FROM worker_feedback
      WHERE worker_id = ?
      GROUP BY strftime('%Y-%m', created_at)
      ORDER BY month ASC
    `, [workerId]);

    // Individual review records
    const reviews = await dbAll(`
      SELECT wf.*, 
             c.complaint_code, c.title AS complaint_title, c.location AS complaint_location,
             c.verified_at AS resolution_date,
             u.name AS citizen_name
      FROM worker_feedback wf
      LEFT JOIN complaints c ON wf.complaint_id = c.id
      LEFT JOIN users u ON wf.citizen_id = u.id
      WHERE wf.worker_id = ?
      ORDER BY wf.created_at DESC
    `, [workerId]);

    const totalReviews = stats.total_reviews || 0;
    const satisfactionRate = totalReviews > 0
      ? Math.round((stats.positive_reviews / totalReviews) * 100)
      : 100;

    res.json({
      worker,
      overview: {
        total_reviews: totalReviews,
        average_rating: stats.average_rating !== null ? Number(stats.average_rating) : 0,
        positive_reviews: stats.positive_reviews || 0,
        neutral_reviews: stats.neutral_reviews || 0,
        negative_reviews: stats.negative_reviews || 0,
        satisfaction_rate: satisfactionRate
      },
      categories: {
        behaviour: stats.avg_behaviour !== null ? Number(stats.avg_behaviour) : 0,
        response_time: stats.avg_response_time !== null ? Number(stats.avg_response_time) : 0,
        work_quality: stats.avg_work_quality !== null ? Number(stats.avg_work_quality) : 0,
        professionalism: stats.avg_professionalism !== null ? Number(stats.avg_professionalism) : 0,
        resolution: stats.avg_resolution !== null ? Number(stats.avg_resolution) : 0
      },
      rating_distribution: ratingDistribution,
      monthly_trends: monthlyTrends,
      reviews: reviews.map(r => ({
        ...r,
        formatted_date: formatToIST(r.created_at),
        formatted_resolution_date: r.resolution_date ? formatToIST(r.resolution_date) : 'N/A'
      }))
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// ==========================================
// 6. UNIFIED ADMIN CROSS-DEPARTMENT OPERATIONS
// ==========================================

// Unified Admin Overview: Real cross-department complaint counts & worker availability
app.get('/api/unified-admin/overview', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const nowIso = new Date().toISOString();

    const totalComplaints = await dbGet('SELECT COUNT(*) AS count FROM complaints WHERE is_deleted_by_citizen = 0');
    const newUnassigned = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE assigned_worker_id IS NULL AND status IN ('Submitted', 'Under Review') AND is_deleted_by_citizen = 0");
    const assigned = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Assigned' AND is_deleted_by_citizen = 0");
    const inProgress = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'In Progress' AND is_deleted_by_citizen = 0");
    const awaitingVerification = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Awaiting Verification' AND is_deleted_by_citizen = 0");
    const resolved = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Resolved' AND is_deleted_by_citizen = 0");
    const overdueResult = await dbGet(`
      SELECT COUNT(*) AS count 
      FROM complaints 
      WHERE deadline IS NOT NULL 
        AND deadline < ? 
        AND status NOT IN ('Resolved', 'Rejected', 'Cancelled')
        AND is_deleted_by_citizen = 0
    `, [nowIso]);

    // Workforce Availability metrics across all 50 workers
    const workers = await dbAll(`
      SELECT u.id, u.status AS account_status, u.duty_status, u.max_capacity,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress') THEN 1 END) AS active_tasks
      FROM users u
      LEFT JOIN complaints c ON c.assigned_worker_id = u.id AND c.is_deleted_by_citizen = 0
      WHERE u.role = 'WORKER'
      GROUP BY u.id
    `);

    let availableCount = 0;
    let busyCount = 0;
    let offDutyCount = 0;
    let unavailableCount = 0;
    let atCapacityCount = 0;

    for (const w of workers) {
      const maxCap = w.max_capacity || 3;
      if (w.active_tasks >= maxCap) atCapacityCount++;

      // Precedence:
      if (w.account_status !== 'ACTIVE' || w.duty_status === 'UNAVAILABLE') {
        unavailableCount++;
      } else if (w.duty_status === 'OFF_DUTY') {
        offDutyCount++;
      } else if (w.active_tasks > 0) {
        busyCount++;
      } else {
        availableCount++;
      }
    }

    // Department Overview (all 10 departments)
    const deptRows = await dbAll(`
      SELECT d.id, d.name, d.code, d.head_name, d.description,
             COUNT(c.id) AS total_complaints,
             COUNT(CASE WHEN c.status = 'Submitted' THEN 1 END) AS new_complaints,
             COUNT(CASE WHEN c.assigned_worker_id IS NULL AND c.status IN ('Submitted', 'Under Review') THEN 1 END) AS unassigned_complaints,
             COUNT(CASE WHEN c.status = 'In Progress' THEN 1 END) AS in_progress_complaints,
             COUNT(CASE WHEN c.status = 'Awaiting Verification' THEN 1 END) AS awaiting_verification_complaints,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS resolved_complaints,
             COUNT(CASE WHEN c.deadline IS NOT NULL AND c.deadline < ? AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled') THEN 1 END) AS overdue_complaints
      FROM departments d
      LEFT JOIN complaints c ON c.department_id = d.id AND c.is_deleted_by_citizen = 0
      WHERE d.status = 'ACTIVE'
      GROUP BY d.id
      ORDER BY d.id ASC
    `, [nowIso]);

    // Attach worker availability per department
    const deptWorkerStats = await dbAll(`
      SELECT u.department_id, u.status AS account_status, u.duty_status, u.max_capacity,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress') THEN 1 END) AS active_tasks
      FROM users u
      LEFT JOIN complaints c ON c.assigned_worker_id = u.id AND c.is_deleted_by_citizen = 0
      WHERE u.role = 'WORKER'
      GROUP BY u.id
    `);

    const deptMap = {};
    for (const d of deptRows) {
      deptMap[d.id] = {
        ...d,
        total_workers: 0,
        available_workers: 0,
        busy_workers: 0,
        off_duty_workers: 0,
        unavailable_workers: 0,
        at_capacity_workers: 0
      };
    }

    for (const w of deptWorkerStats) {
      if (deptMap[w.department_id]) {
        deptMap[w.department_id].total_workers++;
        const maxCap = w.max_capacity || 3;
        if (w.active_tasks >= maxCap) deptMap[w.department_id].at_capacity_workers++;

        if (w.account_status !== 'ACTIVE' || w.duty_status === 'UNAVAILABLE') {
          deptMap[w.department_id].unavailable_workers++;
        } else if (w.duty_status === 'OFF_DUTY') {
          deptMap[w.department_id].off_duty_workers++;
        } else if (w.active_tasks > 0) {
          deptMap[w.department_id].busy_workers++;
        } else {
          deptMap[w.department_id].available_workers++;
        }
      }
    }

    // Today logged & week resolved
    const todayResult = await dbGet(`
      SELECT COUNT(*) AS count 
      FROM complaints 
      WHERE is_deleted_by_citizen = 0
        AND (date(created_at) = date('now') OR created_at >= datetime('now', '-24 hours'))
    `);
    const weekResolvedResult = await dbGet(`
      SELECT COUNT(*) AS count 
      FROM complaints 
      WHERE status = 'Resolved' 
        AND is_deleted_by_citizen = 0
        AND (date(updated_at) >= date('now', '-7 days') OR updated_at >= datetime('now', '-7 days'))
    `);

    const departmentList = Object.values(deptMap).map(d => {
      const pending = Math.max(0, d.total_complaints - d.in_progress_complaints - d.resolved_complaints);
      const slaRate = d.total_complaints > 0
        ? Math.max(0, Math.min(100, Math.round(((d.total_complaints - d.overdue_complaints) / d.total_complaints) * 100)))
        : 100;

      return {
        ...d,
        registered_workers: d.total_workers,
        unassigned: d.unassigned_complaints,
        overdue: d.overdue_complaints,
        in_progress: d.in_progress_complaints,
        awaiting_verification: d.awaiting_verification_complaints,
        resolved: d.resolved_complaints,
        pending: pending,
        pending_complaints: pending,
        workers: d.total_workers,
        sla_rate: slaRate,
        workload_alert: (d.unassigned_complaints > d.available_workers) || (d.overdue_complaints > 0)
      };
    });

    const metricsSummary = {
      total_complaints: totalComplaints.count,
      unassigned: newUnassigned.count,
      assigned: assigned.count,
      in_progress: inProgress.count,
      awaiting_verification: awaitingVerification.count,
      resolved: resolved.count,
      overdue: overdueResult.count,
      today_logged: todayResult ? todayResult.count : 0,
      week_resolved: weekResolvedResult ? weekResolvedResult.count : 0,
      total_workers: workers.length,
      available_workers: availableCount,
      busy_workers: busyCount,
      off_duty_workers: offDutyCount,
      unavailable_workers: unavailableCount,
      at_capacity_workers: atCapacityCount
    };

    res.json({
      metrics: metricsSummary,
      summary: metricsSummary,
      departments: departmentList
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Reports Summary Endpoint
app.get('/api/unified-admin/reports/summary', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const totalComplaints = await dbGet('SELECT COUNT(*) AS count FROM complaints WHERE is_deleted_by_citizen = 0');
    const statusCounts = await dbAll(`
      SELECT status, COUNT(*) AS count 
      FROM complaints 
      WHERE is_deleted_by_citizen = 0 
      GROUP BY status
    `);
    const priorityCounts = await dbAll(`
      SELECT priority, COUNT(*) AS count 
      FROM complaints 
      WHERE is_deleted_by_citizen = 0 
      GROUP BY priority
    `);
    const deptStats = await dbAll(`
      SELECT d.id, d.name, d.code,
             COUNT(c.id) AS total,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS resolved,
             COUNT(CASE WHEN c.status IN ('Submitted', 'Under Review') THEN 1 END) AS pending,
             COUNT(CASE WHEN c.status = 'In Progress' THEN 1 END) AS in_progress,
             COUNT(CASE WHEN c.deadline IS NOT NULL AND c.deadline < datetime('now') AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled') THEN 1 END) AS overdue
      FROM departments d
      LEFT JOIN complaints c ON c.department_id = d.id AND c.is_deleted_by_citizen = 0
      WHERE d.status = 'ACTIVE'
      GROUP BY d.id
      ORDER BY d.id ASC
    `);

    const departmentBreakdown = deptStats.map(d => ({
      ...d,
      sla_rate: d.total > 0 ? Math.max(0, Math.min(100, Math.round(((d.total - d.overdue) / d.total) * 100))) : 100
    }));

    res.json({
      total_complaints: totalComplaints.count,
      by_status: statusCounts,
      by_priority: priorityCounts,
      by_department: departmentBreakdown,
      generated_at: new Date().toISOString()
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Reports CSV Export
app.get('/api/unified-admin/reports/csv', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const rows = await dbAll(`
      SELECT c.complaint_code, c.title, d.name AS department_name, c.category, c.priority,
             c.status, c.location, u_cit.name AS citizen_name, u_wkr.name AS assigned_worker_name,
             c.deadline, c.created_at,
             CASE 
               WHEN c.deadline IS NOT NULL AND c.deadline < datetime('now') AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled') THEN 'OVERDUE'
               ELSE 'ON_SCHEDULE'
             END AS sla_status
      FROM complaints c
      LEFT JOIN departments d ON d.id = c.department_id
      LEFT JOIN users u_cit ON u_cit.id = c.citizen_id
      LEFT JOIN users u_wkr ON u_wkr.id = c.assigned_worker_id
      WHERE c.is_deleted_by_citizen = 0
      ORDER BY c.id DESC
    `);

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      let raw = String(val);
      if (/^[\s]*[=+\-@\t\r]/.test(raw) || /^[=+\-@\t\r]/.test(raw)) {
        raw = `'${raw}`;
      }
      const str = raw.replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = ['Complaint ID', 'Title', 'Department', 'Category', 'Priority', 'Status', 'Location', 'Citizen', 'Assigned Worker', 'Deadline', 'SLA Status', 'Created At'];
    const csvLines = [headers.join(',')];

    for (const r of rows) {
      csvLines.push([
        escapeCsv(r.complaint_code),
        escapeCsv(r.title),
        escapeCsv(r.department_name),
        escapeCsv(r.category),
        escapeCsv(r.priority),
        escapeCsv(r.status),
        escapeCsv(r.location),
        escapeCsv(r.citizen_name),
        escapeCsv(r.assigned_worker_name || 'Unassigned'),
        escapeCsv(r.deadline || 'None'),
        escapeCsv(r.sla_status),
        escapeCsv(r.created_at)
      ].join(','));
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="civicfix_municipal_complaints_report.csv"');
    res.status(200).send(csvLines.join('\r\n'));
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Unified Admin Complaints Directory (Full Multi-Department Search, Filter, Sort)
app.get('/api/unified-admin/complaints', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { department_id, category, status, priority, worker_id, overdue_status, sort, search } = req.query;

    let query = `
      SELECT c.*, 
             d.name AS department_name, d.code AS department_code,
             u.name AS citizen_name, u.email AS citizen_email, u.phone AS citizen_phone,
             w.name AS worker_name, w.worker_code, w.phone AS worker_phone,
             r.rating AS citizen_rating
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users u ON c.citizen_id = u.id
      LEFT JOIN users w ON c.assigned_worker_id = w.id
      LEFT JOIN citizen_reviews r ON r.complaint_id = c.id
      WHERE c.is_deleted_by_citizen = 0
    `;
    const params = [];

    if (department_id && department_id !== 'All' && department_id !== 'all') {
      query += ' AND c.department_id = ?';
      params.push(department_id);
    }

    if (category && category !== 'All Categories' && category !== 'All') {
      query += ' AND c.category = ?';
      params.push(category);
    }

    if (status && status !== 'All Statuses' && status !== 'All') {
      query += ' AND c.status = ?';
      params.push(status);
    }

    if (priority && priority !== 'All Priorities' && priority !== 'All') {
      query += ' AND c.priority = ?';
      params.push(priority);
    }

    if (worker_id && worker_id !== 'All') {
      if (worker_id === 'unassigned') {
        query += ' AND c.assigned_worker_id IS NULL';
      } else {
        query += ' AND c.assigned_worker_id = ?';
        params.push(worker_id);
      }
    }

    if (search && search.trim() !== '') {
      query += ' AND (c.complaint_code LIKE ? OR c.title LIKE ? OR c.location LIKE ? OR u.name LIKE ? OR d.name LIKE ? OR w.name LIKE ?)';
      const t = `%${search.trim()}%`;
      params.push(t, t, t, t, t, t);
    }

    const nowIso = new Date().toISOString();
    if (overdue_status === 'overdue') {
      query += " AND c.deadline IS NOT NULL AND c.deadline < ? AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled')";
      params.push(nowIso);
    } else if (overdue_status === 'on_schedule') {
      query += " AND (c.deadline IS NULL OR c.deadline >= ? OR c.status IN ('Resolved', 'Rejected', 'Cancelled'))";
      params.push(nowIso);
    }

    switch (sort) {
      case 'oldest':
      case 'fcfs':
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
      case 'newest':
        query += ' ORDER BY c.created_at DESC, c.id DESC';
        break;
      case 'priority':
        query += ` ORDER BY CASE c.priority 
                    WHEN 'Critical' THEN 1 
                    WHEN 'High' THEN 2 
                    WHEN 'Medium' THEN 3 
                    WHEN 'Low' THEN 4 
                    ELSE 5 END ASC, c.created_at ASC`;
        break;
      case 'deadline':
        query += ' ORDER BY c.deadline ASC NULLS LAST, c.created_at ASC';
        break;
      case 'longest_overdue':
        query += ' ORDER BY c.deadline ASC NULLS LAST';
        break;
      default:
        query += ' ORDER BY c.created_at DESC, c.id DESC';
        break;
    }

    const rows = await dbAll(query, params);

    const now = new Date();
    const enriched = rows.map(r => {
      const isOverdueNow = r.deadline && new Date(r.deadline) < now && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(r.status);
      let overdueMinutes = 0;
      if (isOverdueNow && r.deadline) {
        overdueMinutes = Math.max(0, Math.floor((now - new Date(r.deadline)) / 60000));
      }
      const photoUrls = parseComplaintPhotoUrls(r);
      return {
        ...r,
        photo_urls: photoUrls,
        photo_url: photoUrls[0] || r.photo_url || null,
        is_overdue: isOverdueNow ? 1 : r.is_overdue,
        overdue_minutes: overdueMinutes,
        formatted_submitted: formatToIST(r.created_at),
        formatted_deadline: formatToIST(r.deadline),
        formatted_updated: formatToIST(r.updated_at)
      };
    });

    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Unified Admin: Workers Directory Across All 10 Departments
app.get('/api/unified-admin/workers', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { department_id, availability, search, sort } = req.query;
    let query = `
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.status, u.duty_status,
             u.worker_code, u.age, u.max_capacity, u.is_initial_setup, u.department_id,
             d.name AS department_name, d.code AS department_code,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress') THEN 1 END) AS active_tasks,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS completed_tasks,
             COUNT(CASE WHEN c.status = 'Awaiting Verification' THEN 1 END) AS pending_verification,
             COUNT(CASE WHEN c.deadline < CURRENT_TIMESTAMP AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled') THEN 1 END) AS overdue_tasks,
             ROUND(AVG(r.rating), 1) AS avg_rating,
             COUNT(r.id) AS review_count
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN complaints c ON c.assigned_worker_id = u.id AND c.is_deleted_by_citizen = 0
      LEFT JOIN citizen_reviews r ON r.worker_id = u.id
      WHERE u.role = 'WORKER'
    `;
    const params = [];

    if (department_id && department_id !== 'All') {
      query += ' AND u.department_id = ?';
      params.push(department_id);
    }

    if (search && search.trim() !== '') {
      query += ' AND (u.name LIKE ? OR u.worker_code LIKE ? OR u.skills LIKE ? OR u.email LIKE ?)';
      const t = `%${search.trim()}%`;
      params.push(t, t, t, t);
    }

    query += ' GROUP BY u.id';

    const rows = await dbAll(query, params);

    // Calculate real availability with precedence
    const enriched = rows.map(w => {
      let calcStatus = 'Available';
      if (w.status !== 'ACTIVE' || w.duty_status === 'UNAVAILABLE') {
        calcStatus = 'Unavailable';
      } else if (w.duty_status === 'OFF_DUTY') {
        calcStatus = 'Off Duty';
      } else if (w.active_tasks >= (w.max_capacity || 3)) {
        calcStatus = 'Busy';
      } else if (w.active_tasks > 0) {
        calcStatus = 'Busy';
      } else {
        calcStatus = 'Available';
      }

      return {
        ...w,
        calculated_availability: calcStatus,
        is_at_limit: w.active_tasks >= (w.max_capacity || 3),
        rating_display: w.avg_rating ? `★ ${w.avg_rating} (${w.review_count})` : 'No ratings yet'
      };
    });

    let filtered = enriched;
    if (availability && availability !== 'All') {
      filtered = filtered.filter(w => w.calculated_availability.toLowerCase() === availability.toLowerCase());
    }

    if (sort === 'active_tasks') {
      filtered.sort((a, b) => b.active_tasks - a.active_tasks);
    } else if (sort === 'rating') {
      filtered.sort((a, b) => (b.avg_rating || 0) - (a.avg_rating || 0));
    } else if (sort === 'completed') {
      filtered.sort((a, b) => b.completed_tasks - a.completed_tasks);
    } else if (sort === 'age') {
      filtered.sort((a, b) => (b.age || 0) - (a.age || 0));
    } else {
      filtered.sort((a, b) => (a.worker_code || '').localeCompare(b.worker_code || ''));
    }

    res.json(filtered);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Unified Admin: Single Worker Detailed Profile & Assignment History
app.get('/api/unified-admin/workers/:id', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const worker = await dbGet(`
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.status, u.duty_status,
             u.worker_code, u.age, u.max_capacity, u.is_initial_setup, u.department_id,
             d.name AS department_name, d.code AS department_code,
             ROUND(AVG(r.rating), 1) AS avg_rating,
             COUNT(r.id) AS review_count
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN citizen_reviews r ON r.worker_id = u.id
      WHERE u.id = ? AND u.role = 'WORKER'
      GROUP BY u.id
    `, [req.params.id]);

    if (!worker) return res.status(404).json({ error: 'Worker profile not found' });

    // Active complaints
    const activeComplaints = await dbAll(`
      SELECT c.id, c.complaint_code, c.title, c.category, c.priority, c.status, c.location,
             c.assigned_at, c.deadline, c.is_overdue
      FROM complaints c
      WHERE c.assigned_worker_id = ? AND c.status IN ('Assigned', 'In Progress') AND c.is_deleted_by_citizen = 0
      ORDER BY c.deadline ASC
    `, [worker.id]);

    // Completed complaints
    const completedComplaints = await dbAll(`
      SELECT c.id, c.complaint_code, c.title, c.category, c.priority, c.status, c.location,
             c.assigned_at, c.deadline, c.completion_submitted_at, c.verified_at
      FROM complaints c
      WHERE c.assigned_worker_id = ? AND c.status = 'Resolved' AND c.is_deleted_by_citizen = 0
      ORDER BY c.verified_at DESC
    `, [worker.id]);

    // Performance & On-time rate
    let onTimeCount = 0;
    let completedWithDeadline = 0;
    for (const c of completedComplaints) {
      if (c.deadline) {
        completedWithDeadline++;
        const finishDate = new Date(c.completion_submitted_at || c.verified_at || Date.now());
        const targetDate = new Date(c.deadline);
        if (finishDate <= targetDate) onTimeCount++;
      }
    }
    const onTimeRate = completedWithDeadline > 0 ? Math.round((onTimeCount / completedWithDeadline) * 100) : null;

    // Citizen Reviews
    const reviews = await dbAll(`
      SELECT r.id, r.rating, r.comment, r.created_at, c.complaint_code, u.name AS citizen_name
      FROM citizen_reviews r
      LEFT JOIN complaints c ON r.complaint_id = c.id
      LEFT JOIN users u ON r.citizen_id = u.id
      WHERE r.worker_id = ?
      ORDER BY r.created_at DESC
    `, [worker.id]);

    // Recent Timeline Activities
    const timeline = await dbAll(`
      SELECT ct.*, c.complaint_code
      FROM complaint_timeline ct
      JOIN complaints c ON ct.complaint_id = c.id
      WHERE c.assigned_worker_id = ? OR ct.actor_id = ?
      ORDER BY ct.created_at DESC LIMIT 15
    `, [worker.id, worker.id]);

    let calcStatus = 'Available';
    if (worker.status !== 'ACTIVE' || worker.duty_status === 'UNAVAILABLE') {
      calcStatus = 'Unavailable';
    } else if (worker.duty_status === 'OFF_DUTY') {
      calcStatus = 'Off Duty';
    } else if (activeComplaints.length >= (worker.max_capacity || 3)) {
      calcStatus = 'Busy';
    } else if (activeComplaints.length > 0) {
      calcStatus = 'Busy';
    }

    res.json({
      worker: {
        ...worker,
        calculated_availability: calcStatus,
        active_tasks: activeComplaints.length,
        completed_tasks: completedComplaints.length,
        on_time_rate: onTimeRate !== null ? `${onTimeRate}%` : 'N/A (No deadline data)',
        avg_rating_display: worker.avg_rating ? `★ ${worker.avg_rating} / 5` : 'No ratings yet'
      },
      active_complaints: activeComplaints.map(c => ({
        ...c,
        formatted_deadline: formatToIST(c.deadline)
      })),
      completed_complaints: completedComplaints.map(c => ({
        ...c,
        formatted_verified: formatToIST(c.verified_at)
      })),
      reviews,
      timeline
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Unified Admin: Get Eligible Technicians for a Complaint (with Department & Cross-Department breakdown)
app.get('/api/unified-admin/complaints/:id/eligible-technicians', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN', 'DEPT_ADMIN'), async (req, res) => {
  try {
    const identifier = req.params.id;
    const complaint = await dbGet(`
      SELECT c.*, d.name AS department_name, d.code AS department_code
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      WHERE c.id = ? OR c.complaint_code = ?
    `, [identifier, identifier]);

    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found' });
    }

    const jurisdictionErr = assertDeptAdminJurisdiction(req, complaint);
    if (jurisdictionErr) {
      return res.status(403).json({ error: jurisdictionErr });
    }

    // Real database query for total registered technicians in the responsible department
    const deptCountRow = await dbGet(`
      SELECT COUNT(*) AS count
      FROM users
      WHERE role = 'WORKER' AND department_id = ?
    `, [complaint.department_id || 0]);
    const registeredInDept = deptCountRow ? deptCountRow.count : 0;

    // Dept Admins only see workers belonging to their own department; Unified/Super Admins see all departments
    const workerScopeClause = req.user.role === 'DEPT_ADMIN' ? 'AND u.department_id = ?' : '';
    const workerScopeParams = req.user.role === 'DEPT_ADMIN'
      ? [req.user.department_id, complaint.department_id || 0]
      : [complaint.department_id || 0];

    // Real database query for eligible workers with live workload calculation
    const workers = await dbAll(`
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.status, u.duty_status,
             u.worker_code, u.age, u.max_capacity, u.department_id,
             d.name AS department_name, d.code AS department_code,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress') THEN 1 END) AS active_tasks,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS completed_tasks,
             ROUND(AVG(r.rating), 1) AS avg_rating,
             COUNT(r.id) AS review_count
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN complaints c ON c.assigned_worker_id = u.id AND c.is_deleted_by_citizen = 0
      LEFT JOIN citizen_reviews r ON r.worker_id = u.id
      WHERE u.role = 'WORKER' ${workerScopeClause}
      GROUP BY u.id
      ORDER BY 
        CASE WHEN u.department_id = ? THEN 0 ELSE 1 END,
        u.worker_code ASC,
        u.name ASC
    `, workerScopeParams);

    const enriched = workers.map(w => {
      const isSameDept = Boolean(complaint.department_id && w.department_id === complaint.department_id);
      const maxCap = w.max_capacity || 3;
      const isAtCapacity = w.active_tasks >= maxCap;

      let calcStatus = 'Available';
      let isEligible = true;
      let ineligibilityReason = null;

      if (w.status !== 'ACTIVE') {
        calcStatus = 'Inactive';
        isEligible = false;
        ineligibilityReason = 'Account deactivated';
      } else if (w.duty_status === 'UNAVAILABLE') {
        calcStatus = 'Unavailable';
        isEligible = false;
        ineligibilityReason = 'Unavailable (On leave / medical)';
      } else if (w.duty_status === 'OFF_DUTY') {
        calcStatus = 'Off Duty';
        isEligible = true; // Can be assigned for upcoming schedule
      } else if (isAtCapacity) {
        calcStatus = 'Busy (At Capacity)';
        isEligible = false;
        ineligibilityReason = `At maximum concurrent capacity (${w.active_tasks}/${maxCap} tasks)`;
      } else if (w.active_tasks > 0) {
        calcStatus = 'Busy';
        isEligible = true;
      } else {
        calcStatus = 'Available';
        isEligible = true;
      }

      return {
        ...w,
        is_same_dept: isSameDept,
        is_eligible: isEligible,
        ineligibility_reason: ineligibilityReason,
        calculated_availability: calcStatus,
        workload_display: `${w.active_tasks}/${maxCap} tasks`,
        rating_display: w.avg_rating ? `★ ${w.avg_rating}` : null
      };
    });

    const eligibleInDept = enriched.filter(w => w.is_same_dept && w.is_eligible);
    const eligibleCityWide = enriched.filter(w => w.is_eligible);

    res.json({
      complaint_id: complaint.id,
      complaint_code: complaint.complaint_code,
      department_id: complaint.department_id,
      department_name: complaint.department_name || 'Unassigned Sector',
      department_code: complaint.department_code || 'MUNI',
      registered_in_dept: registeredInDept,
      eligible_in_dept_count: eligibleInDept.length,
      total_citywide_registered: workers.length,
      eligible_citywide_count: eligibleCityWide.length,
      technicians: enriched
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Unified Admin: Smart Complaint Assignment with Transaction & Audit
app.post('/api/unified-admin/assign', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { complaint_id, worker_id, deadline, durationMinutes, instructions, allow_cross_department, cross_department_reason } = req.body;
    if (!complaint_id || !worker_id) {
      return res.status(400).json({ error: 'Complaint ID and Worker ID are required' });
    }

    const complaint = await dbGet(`
      SELECT c.*, d.name AS department_name, d.code AS department_code 
      FROM complaints c 
      LEFT JOIN departments d ON c.department_id = d.id 
      WHERE c.id = ? OR c.complaint_code = ?
    `, [complaint_id, complaint_id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    if (complaint.is_deleted_by_citizen) {
      return res.status(400).json({ error: 'Cannot assign technician: complaint was deleted by citizen.' });
    }

    if (['Resolved', 'Rejected', 'Cancelled'].includes(complaint.status)) {
      return res.status(400).json({ error: `Cannot assign technician: complaint status is currently "${complaint.status}".` });
    }

    const worker = await dbGet(`
      SELECT u.*, d.name AS department_name, d.code AS department_code 
      FROM users u 
      LEFT JOIN departments d ON u.department_id = d.id 
      WHERE u.id = ?
    `, [worker_id]);
    if (!worker || worker.role !== 'WORKER') {
      return res.status(400).json({ error: 'Selected user is not a valid field technician' });
    }

    if (worker.status !== 'ACTIVE') {
      return res.status(400).json({ error: `Cannot assign to inactive technician: ${worker.name} (account deactivated)` });
    }

    if (worker.duty_status === 'UNAVAILABLE') {
      return res.status(400).json({ error: `Cannot assign to technician ${worker.name}: currently unavailable on leave.` });
    }

    // Check capacity
    const activeTasksRow = await dbGet(`
      SELECT COUNT(*) AS count
      FROM complaints
      WHERE assigned_worker_id = ? AND status IN ('Assigned', 'In Progress') AND is_deleted_by_citizen = 0
    `, [worker.id]);
    const activeTasks = activeTasksRow ? activeTasksRow.count : 0;
    const maxCapacity = worker.max_capacity || 3;
    if (activeTasks >= maxCapacity && complaint.assigned_worker_id !== worker.id) {
      return res.status(400).json({
        error: `Technician ${worker.name} is at maximum concurrent task capacity (${activeTasks}/${maxCapacity} tasks). Select another technician or complete pending tasks.`
      });
    }

    // Strict Department Validation & Cross-Department Authorization
    const isCrossDept = Boolean(complaint.department_id && worker.department_id !== complaint.department_id);
    if (isCrossDept && !allow_cross_department) {
      return res.status(400).json({
        error: `Cross-department assignment rejected: Selected technician ${worker.name} belongs to "${worker.department_name || 'Other Sector'}". This complaint belongs to "${complaint.department_name || 'Local Sector'}". You must check "Authorize Cross-Department Assignment" to override.`
      });
    }

    // Calculate deadline safely as ISO string
    let finalDeadline = complaint.deadline;
    if (req.body.deadline_hours !== undefined && req.body.deadline_hours !== null && req.body.deadline_hours !== '') {
      const hrs = parsePositiveInt(Number(req.body.deadline_hours), 1, 8760);
      if (hrs === null) return res.status(400).json({ error: 'deadline_hours must be a positive integer (1 to 8760)' });
      finalDeadline = new Date(Date.now() + hrs * 3600000).toISOString();
    } else if (durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== '') {
      const mins = parsePositiveInt(Number(durationMinutes), 1, 525600);
      if (mins === null) return res.status(400).json({ error: 'durationMinutes must be a positive integer (1 to 525600)' });
      finalDeadline = new Date(Date.now() + mins * 60000).toISOString();
    } else if (deadline) {
      const parsedDeadline = new Date(deadline);
      if (isNaN(parsedDeadline.getTime())) return res.status(400).json({ error: 'Invalid deadline date format' });
      finalDeadline = parsedDeadline.toISOString();
    } else if (!finalDeadline) {
      finalDeadline = new Date(Date.now() + 48 * 3600000).toISOString();
    }

    const nowIso = new Date().toISOString();
    const formattedDeadline = formatToIST(finalDeadline);

    // Build timeline description
    const isReassignment = Boolean(complaint.assigned_worker_id && complaint.assigned_worker_id !== worker.id);
    let timelineNotes = isReassignment
      ? `Reassigned from previous crew to ${worker.name} (${worker.worker_code || 'Staff'}) by ${req.user.name}.`
      : `Assigned to ${worker.name} (${worker.worker_code || 'Staff'}) by ${req.user.name}.`;

    if (isCrossDept) {
      timelineNotes += ` [Cross-Department Override: ${worker.department_name} -> ${complaint.department_name}. Reason: ${cross_department_reason || 'Cross-department coverage authorized'}]`;
    }
    if (instructions && instructions.trim()) {
      timelineNotes += ` Dispatch Instructions: ${instructions.trim()}`;
    }

    // Database Transaction to guarantee consistency
    await runInTransaction(async () => {
      await dbRun(`
        UPDATE complaints 
        SET assigned_worker_id = ?,
            assigned_at = ?,
            status = 'Assigned',
            deadline = ?,
            deadline_set_by = COALESCE(deadline_set_by, ?),
            deadline_set_at = COALESCE(deadline_set_at, ?),
            updated_at = ?
        WHERE id = ?
      `, [worker.id, nowIso, finalDeadline, req.user.id, nowIso, nowIso, complaint.id]);

      await dbRun(`
        INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
        VALUES (?, 'Assigned', ?, ?, ?, ?, ?, ?)
      `, [
        complaint.id,
        isReassignment ? 'WORKER_REASSIGNED' : 'WORKER_ASSIGNED',
        req.user.id,
        req.user.name,
        req.user.role,
        timelineNotes,
        nowIso
      ]);

      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id, created_at)
        VALUES (?, 'Task Dispatched', ?, 'INFO', ?, ?)
      `, [
        worker.id,
        `Task ${complaint.complaint_code} (${complaint.title}) assigned to your queue by Unified Operations. Target deadline: ${formattedDeadline}.`,
        complaint.id,
        nowIso
      ]);
    });

    // Record Audit Logs
    const auditAction = isCrossDept ? 'CROSS_DEPT_ASSIGN_WORKER' : (isReassignment ? 'REASSIGN_WORKER_UNIFIED' : 'ASSIGN_WORKER_UNIFIED');
    const auditDetail = isCrossDept
      ? `Cross-department assignment authorized by ${req.user.name}. Assigned ${worker.name} (${worker.department_name}) to complaint ${complaint.complaint_code} (${complaint.department_name}). Reason: ${cross_department_reason || 'Coverage authorized'}`
      : `Assigned complaint ${complaint.complaint_code} to technician ${worker.name} (${worker.worker_code}).`;
    await recordAudit(req, auditAction, auditDetail);

    res.json({
      success: true,
      message: `Complaint ${complaint.complaint_code} successfully assigned to ${worker.name}`,
      status: 'Assigned',
      worker_id: worker.id,
      worker_name: worker.name,
      worker_code: worker.worker_code,
      department_name: worker.department_name,
      is_cross_dept: isCrossDept,
      deadline: finalDeadline,
      formatted_deadline: formattedDeadline
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Unified Admin: Update Worker Profile or Duty Status
app.patch('/api/unified-admin/workers/:id', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, age, skills, duty_status, max_capacity, status } = req.body;
    const worker = await dbGet('SELECT * FROM users WHERE id = ? AND role = "WORKER"', [req.params.id]);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    let validAge = null;
    if (age !== undefined && age !== null && age !== '') {
      validAge = parsePositiveInt(Number(age), 18, 80);
      if (validAge === null) return res.status(400).json({ error: 'Worker age must be an integer between 18 and 80' });
    }

    let validCapacity = null;
    if (max_capacity !== undefined && max_capacity !== null && max_capacity !== '') {
      validCapacity = parsePositiveInt(Number(max_capacity), 1, 20);
      if (validCapacity === null) return res.status(400).json({ error: 'Max capacity must be an integer between 1 and 20' });
    }

    let validDuty = null;
    if (duty_status !== undefined && duty_status !== null && duty_status !== '') {
      const normalizedDuty = String(duty_status).trim().toUpperCase();
      if (!ALLOWED_DUTY_STATUSES.has(normalizedDuty)) {
        return res.status(400).json({ error: 'Invalid duty_status. Must be AVAILABLE, OFF_DUTY, or UNAVAILABLE' });
      }
      validDuty = normalizedDuty;
    }

    let validStatus = null;
    if (status !== undefined && status !== null && status !== '') {
      const normalizedStatus = String(status).trim().toUpperCase();
      if (!ALLOWED_USER_STATUSES.has(normalizedStatus)) {
        return res.status(400).json({ error: 'Invalid status. Must be ACTIVE or INACTIVE' });
      }
      validStatus = normalizedStatus;
    }

    await dbRun(`
      UPDATE users 
      SET name = COALESCE(?, name),
          age = COALESCE(?, age),
          skills = COALESCE(?, skills),
          duty_status = COALESCE(?, duty_status),
          max_capacity = COALESCE(?, max_capacity),
          status = COALESCE(?, status)
      WHERE id = ?
    `, [
      name ? String(name).trim() : null,
      validAge,
      skills !== undefined && skills !== null ? String(skills).trim() : null,
      validDuty,
      validCapacity,
      validStatus,
      worker.id
    ]);

    await recordAudit(req, 'UPDATE_WORKER_PROFILE', `Updated worker ${worker.worker_code || worker.name} profile.`);

    res.json({ message: 'Worker profile updated successfully' });
  } catch (err) {
    return sendServerError(res, err, 'UPDATE_WORKER');
  }
});

// Unified Admin: Add New Worker to Department
app.post('/api/unified-admin/workers', authenticateToken, requireRole('UNIFIED_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, email, phone, password, department_id, skills, age, duty_status, max_capacity } = req.body;
    const created = await createWorkerAccount({
      name,
      email,
      phone,
      password,
      departmentId: department_id,
      skills,
      age,
      dutyStatus: duty_status,
      maxCapacity: max_capacity
    });

    await recordAudit(req, 'ADD_WORKER_UNIFIED', `Added worker ${created.worker_code} (${created.name}) to ${created.department_name}`);

    res.status(201).json({
      message: `Worker ${created.name} registered successfully with ID ${created.worker_code}`,
      id: created.id,
      worker_code: created.worker_code
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return sendServerError(res, err, 'ADD_WORKER_UNIFIED');
  }
});

// ==========================================
// 7. SUPER ADMIN GOVERNANCE & ANALYTICS
// ==========================================

// Super Admin City Overview Metrics (100% Real DB Queries, 0 Fabricated Numbers)
app.get('/api/superadmin/overview', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const totalComplaints = await dbGet('SELECT COUNT(*) AS count FROM complaints WHERE is_deleted_by_citizen = 0');
    const underReview = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Under Review' AND is_deleted_by_citizen = 0");
    const submitted = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Submitted' AND is_deleted_by_citizen = 0");
    const assigned = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Assigned' AND is_deleted_by_citizen = 0");
    const inProgress = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'In Progress' AND is_deleted_by_citizen = 0");
    const awaitingVerification = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Awaiting Verification' AND is_deleted_by_citizen = 0");
    const resolved = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Resolved' AND is_deleted_by_citizen = 0");
    const blocked = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Blocked' AND is_deleted_by_citizen = 0");
    const cancelled = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE status = 'Cancelled' AND is_deleted_by_citizen = 0");
    const highRisk = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE risk_level IN ('High', 'Severe') AND status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked') AND is_deleted_by_citizen = 0");
    const unassigned = await dbGet("SELECT COUNT(*) AS count FROM complaints WHERE assigned_worker_id IS NULL AND status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked') AND is_deleted_by_citizen = 0");

    // Real Overdue Calculation using server backend time
    const nowIso = new Date().toISOString();
    const overdueResult = await dbGet(`
      SELECT COUNT(*) AS count 
      FROM complaints 
      WHERE deadline IS NOT NULL 
        AND deadline < ? 
        AND status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked')
        AND is_deleted_by_citizen = 0
    `, [nowIso]);

    const activeDepts = await dbGet("SELECT COUNT(*) AS count FROM departments WHERE status = 'ACTIVE'");
    const deptAdmins = await dbGet("SELECT COUNT(*) AS count FROM users WHERE role = 'DEPT_ADMIN' AND status = 'ACTIVE'");
    const totalWorkers = await dbGet("SELECT COUNT(*) AS count FROM users WHERE role = 'WORKER' AND status = 'ACTIVE'");
    const totalCitizens = await dbGet("SELECT COUNT(*) AS count FROM users WHERE role = 'CITIZEN'");
    const totalReviews = await dbGet('SELECT COUNT(*) AS count, ROUND(AVG(rating), 2) AS avg_rating FROM citizen_reviews');

    // Department Distribution with mutually exclusive status groups & SLA breakdown
    const departmentStats = await dbAll(`
      SELECT d.id, d.name, d.code,
             COUNT(c.id) AS total_issues,
             COUNT(CASE WHEN c.status IN ('Submitted', 'Under Review') THEN 1 END) AS pending,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress', 'Awaiting Verification') THEN 1 END) AS active,
             COUNT(CASE WHEN c.status = 'Blocked' THEN 1 END) AS blocked,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS resolved,
             COUNT(CASE WHEN c.deadline IS NOT NULL AND c.deadline < ? AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked') THEN 1 END) AS overdue,
             COUNT(CASE WHEN c.deadline IS NOT NULL AND c.deadline >= ? AND c.deadline <= datetime(?, '+24 hours') AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked') THEN 1 END) AS approaching_sla
      FROM departments d
      LEFT JOIN complaints c ON c.department_id = d.id AND c.is_deleted_by_citizen = 0
      WHERE d.status = 'ACTIVE'
      GROUP BY d.id
      ORDER BY total_issues DESC, d.name ASC
    `, [nowIso, nowIso, nowIso]);

    // Category Distribution
    const categoryStats = await dbAll(`
      SELECT category, COUNT(*) AS count
      FROM complaints
      WHERE is_deleted_by_citizen = 0
      GROUP BY category
      ORDER BY count DESC
    `);

    const pendingTotal = (submitted.count || 0) + (underReview.count || 0);
    const activeTotal = (assigned.count || 0) + (inProgress.count || 0) + (awaitingVerification.count || 0);
    const resolvedTotal = resolved.count || 0;
    const totalCount = totalComplaints.count || 0;
    const resolutionRate = totalCount > 0 ? Math.round((resolvedTotal / totalCount) * 100) : 0;

    res.json({
      metrics: {
        total_complaints: totalCount,
        open_complaints: (totalCount - resolvedTotal - (cancelled.count || 0)),
        pending_complaints: pendingTotal,
        active_complaints: activeTotal,
        solved_complaints: resolvedTotal,
        blocked: blocked.count,
        cancelled: cancelled.count,
        resolution_rate: resolutionRate,
        submitted: submitted.count,
        under_review: underReview.count,
        assigned: assigned.count,
        in_progress: inProgress.count,
        awaiting_verification: awaitingVerification.count,
        resolved: resolvedTotal,
        overdue: overdueResult.count,
        high_risk: highRisk.count,
        unassigned: unassigned.count,
        active_departments: activeDepts.count,
        registered_admins: deptAdmins.count,
        registered_workers: totalWorkers.count,
        registered_citizens: totalCitizens.count,
        citizen_reviews_count: totalReviews.count,
        citizen_avg_rating: totalReviews.avg_rating || 0
      },
      departments: departmentStats,
      categories: categoryStats
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin All Complaints with Full Cross-Department Filters
app.get('/api/superadmin/complaints', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { department_id, category, status, priority, worker_id, overdue_status, sort, search, overdue_only } = req.query;

    let query = `
      SELECT c.*, 
             d.name AS department_name, d.code AS department_code,
             u.name AS citizen_name, u.email AS citizen_email, u.phone AS citizen_phone,
             w.name AS worker_name, w.phone AS worker_phone,
             r.rating AS citizen_rating
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users u ON c.citizen_id = u.id
      LEFT JOIN users w ON c.assigned_worker_id = w.id
      LEFT JOIN citizen_reviews r ON r.complaint_id = c.id
      WHERE c.is_deleted_by_citizen = 0
    `;
    const params = [];

    if (department_id && department_id !== 'All' && department_id !== 'all') {
      query += ' AND c.department_id = ?';
      params.push(department_id);
    }

    if (category && category !== 'All Categories' && category !== 'All') {
      query += ' AND c.category = ?';
      params.push(category);
    }

    if (status && status !== 'All Statuses' && status !== 'All') {
      query += ' AND c.status = ?';
      params.push(status);
    }

    if (priority && priority !== 'All Priorities' && priority !== 'All') {
      query += ' AND c.priority = ?';
      params.push(priority);
    }

    if (worker_id && worker_id !== 'All') {
      if (worker_id === 'unassigned') {
        query += ' AND c.assigned_worker_id IS NULL';
      } else {
        query += ' AND c.assigned_worker_id = ?';
        params.push(worker_id);
      }
    }

    if (search && search.trim() !== '') {
      query += ' AND (c.complaint_code LIKE ? OR c.title LIKE ? OR c.location LIKE ? OR u.name LIKE ? OR d.name LIKE ?)';
      const t = `%${search.trim()}%`;
      params.push(t, t, t, t, t);
    }

    const nowIso = new Date().toISOString();
    if (overdue_only === 'true' || overdue_status === 'overdue') {
      query += " AND c.deadline IS NOT NULL AND c.deadline < ? AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked')";
      params.push(nowIso);
    } else if (overdue_status === 'on_schedule') {
      query += " AND (c.deadline IS NULL OR c.deadline >= ? OR c.status IN ('Resolved', 'Rejected', 'Cancelled', 'Blocked'))";
      params.push(nowIso);
    }

    switch (sort) {
      case 'oldest':
      case 'fcfs':
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
      case 'newest':
        query += ' ORDER BY c.created_at DESC, c.id DESC';
        break;
      case 'priority':
        query += ` ORDER BY CASE c.priority 
                    WHEN 'Critical' THEN 1 
                    WHEN 'High' THEN 2 
                    WHEN 'Medium' THEN 3 
                    WHEN 'Low' THEN 4 
                    ELSE 5 END ASC, c.created_at ASC`;
        break;
      case 'deadline':
        query += ' ORDER BY c.deadline ASC NULLS LAST, c.created_at ASC';
        break;
      case 'longest_overdue':
        query += ' ORDER BY c.deadline ASC NULLS LAST';
        break;
      default:
        query += ' ORDER BY c.created_at ASC, c.id ASC';
        break;
    }

    const rows = await dbAll(query, params);

    const now = new Date();
    const enriched = rows.map(r => {
      const isOverdueNow = r.deadline && new Date(r.deadline) < now && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(r.status);
      let overdueMinutes = 0;
      if (isOverdueNow && r.deadline) {
        overdueMinutes = Math.max(0, Math.floor((now - new Date(r.deadline)) / 60000));
      }
      const photoUrls = parseComplaintPhotoUrls(r);
      return {
        ...r,
        photo_urls: photoUrls,
        photo_url: photoUrls[0] || r.photo_url || null,
        is_overdue: isOverdueNow ? 1 : r.is_overdue,
        overdue_minutes: overdueMinutes,
        formatted_submitted: formatToIST(r.created_at),
        formatted_deadline: formatToIST(r.deadline)
      };
    });

    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Dedicated Overdue Monitoring Screen
app.get('/api/superadmin/overdue-monitoring', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const nowIso = new Date().toISOString();
    const rows = await dbAll(`
      SELECT c.*, 
             d.name AS department_name,
             u.name AS citizen_name, u.phone AS citizen_phone,
             w.name AS worker_name, w.phone AS worker_phone
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN users u ON c.citizen_id = u.id
      LEFT JOIN users w ON c.assigned_worker_id = w.id
      WHERE c.deadline IS NOT NULL 
        AND c.deadline < ? 
        AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled')
        AND c.is_deleted_by_citizen = 0
      ORDER BY c.deadline ASC
    `, [nowIso]);

    const now = new Date();
    const enriched = rows.map(r => {
      const diffMs = now - new Date(r.deadline);
      const minutesOverdue = Math.max(0, Math.floor(diffMs / 60000));
      const hoursOverdue = Math.floor(minutesOverdue / 60);
      const remainingMinutes = minutesOverdue % 60;
      return {
        ...r,
        overdue_minutes: minutesOverdue,
        overdue_display: `${hoursOverdue > 0 ? hoursOverdue + 'h ' : ''}${remainingMinutes}m`,
        formatted_submitted: formatToIST(r.created_at),
        formatted_deadline: formatToIST(r.deadline)
      };
    });

    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Manage Departments (Create & Edit)
app.post('/api/superadmin/departments', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, code, description, categories, head_name } = req.body;
    if (!name || !code) {
      return res.status(400).json({ error: 'Department name and unique code are required' });
    }

    const result = await dbRun(`
      INSERT INTO departments (name, code, description, categories, head_name)
      VALUES (?, ?, ?, ?, ?)
    `, [name.trim(), code.trim().toUpperCase(), description, JSON.stringify(categories || []), head_name]);

    await recordAudit(req, 'CREATE_DEPARTMENT', `Created department ${name} (${code})`);

    res.status(201).json({ message: 'Department created successfully', id: result.lastID });
  } catch (err) {
    return sendServerError(res, err);
  }
});

app.put('/api/superadmin/departments/:id', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, code, description, categories, head_name, status } = req.body;
    let validStatus = null;
    if (status !== undefined && status !== null && status !== '') {
      const normalizedStatus = String(status).trim().toUpperCase();
      if (!ALLOWED_USER_STATUSES.has(normalizedStatus)) {
        return res.status(400).json({ error: 'Invalid department status. Must be ACTIVE or INACTIVE' });
      }
      validStatus = normalizedStatus;
    }
    await dbRun(`
      UPDATE departments 
      SET name = COALESCE(?, name),
          code = COALESCE(?, code),
          description = COALESCE(?, description),
          categories = COALESCE(?, categories),
          head_name = COALESCE(?, head_name),
          status = COALESCE(?, status)
      WHERE id = ?
    `, [name, code, description, categories ? JSON.stringify(categories) : null, head_name, validStatus, req.params.id]);

    await recordAudit(req, 'UPDATE_DEPARTMENT', `Updated department ID ${req.params.id}`);

    res.json({ message: 'Department updated successfully' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Unmapped Complaints Exception Queue
app.get('/api/superadmin/unmapped-complaints', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const unmapped = await dbAll(`
      SELECT c.*, 
             u.name AS citizen_name, u.email AS citizen_email, u.phone AS citizen_phone
      FROM complaints c
      LEFT JOIN users u ON c.citizen_id = u.id
      WHERE c.department_id IS NULL AND c.is_deleted_by_citizen = 0
      ORDER BY c.created_at ASC
    `);
    const enriched = unmapped.map(c => ({
      ...c,
      formatted_submitted: formatToIST(c.created_at)
    }));
    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin / Unified Admin: Route or Re-route Complaint to Department
app.patch('/api/superadmin/complaints/:id/route', authenticateToken, requireRole('SUPER_ADMIN', 'UNIFIED_ADMIN'), async (req, res) => {
  try {
    const { department_id, create_mapping, notes } = req.body;
    if (!department_id) {
      return res.status(400).json({ error: 'Target department ID is required' });
    }

    const complaint = await dbGet('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

    const targetDept = await dbGet('SELECT * FROM departments WHERE id = ? AND status = ?', [department_id, 'ACTIVE']);
    if (!targetDept) return res.status(404).json({ error: 'Target active department does not exist' });

    const nowIso = new Date().toISOString();
    await dbRun(`
      UPDATE complaints 
      SET department_id = ?,
          updated_at = ?
      WHERE id = ?
    `, [targetDept.id, nowIso, complaint.id]);

    // If requested, add/update category mapping in categories table
    if (create_mapping && complaint.category) {
      await dbRun(`
        INSERT INTO categories (name, department_id, priority_default)
        VALUES (?, ?, ?)
        ON CONFLICT(name) DO UPDATE SET department_id = excluded.department_id
      `, [complaint.category, targetDept.id, complaint.priority || 'Medium']);
    }

    // Timeline entry with accurate actor role
    await dbRun(`
      INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
      VALUES (?, ?, 'ROUTED_BY_ADMIN', ?, ?, ?, ?, ?)
    `, [
      complaint.id,
      complaint.status,
      req.user.id,
      req.user.name,
      req.user.role,
      `${req.user.name} (${req.user.role}) routed complaint to ${targetDept.name}. ${notes || ''}`.trim(),
      nowIso
    ]);

    // Notify active Department Admins of newly routed complaint
    const deptAdmins = await dbAll(
      "SELECT id FROM users WHERE role = 'DEPT_ADMIN' AND department_id = ? AND status = 'ACTIVE'",
      [targetDept.id]
    );
    for (const admin of deptAdmins) {
      await dbRun(`
        INSERT INTO notifications (user_id, title, message, type, complaint_id)
        VALUES (?, 'New Issue Assigned to Sector', ?, 'INFO', ?)
      `, [
        admin.id,
        `Complaint ${complaint.complaint_code} (${complaint.category}) was routed to your department queue.`,
        complaint.id
      ]);
    }

    await recordAudit(req, 'ROUTE_COMPLAINT', `${req.user.role} routed complaint ${complaint.complaint_code} to ${targetDept.name}`);

    res.json({ message: `Complaint routed to ${targetDept.name} successfully` });
  } catch (err) {
    return sendServerError(res, err, 'ROUTE_COMPLAINT');
  }
});

// Super Admin: Manage Categories & Category-to-Department Mappings
app.post('/api/superadmin/categories', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, code, department_id, description, priority_default, icon } = req.body;
    if (!name || !department_id) {
      return res.status(400).json({ error: 'Category name and assigned department are required' });
    }

    const result = await dbRun(`
      INSERT INTO categories (name, code, department_id, description, priority_default, icon)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      name.trim(),
      code ? code.trim().toUpperCase() : null,
      department_id,
      description || null,
      priority_default || 'Medium',
      icon || 'AlertCircle'
    ]);

    await recordAudit(req, 'CREATE_CATEGORY', `Created category mapping: ${name} -> Department ${department_id}`);

    res.status(201).json({ message: 'Category mapping created successfully', id: result.lastID });
  } catch (err) {
    return sendServerError(res, err);
  }
});

app.put('/api/superadmin/categories/:id', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, code, department_id, description, priority_default, icon } = req.body;
    await dbRun(`
      UPDATE categories
      SET name = COALESCE(?, name),
          code = COALESCE(?, code),
          department_id = COALESCE(?, department_id),
          description = COALESCE(?, description),
          priority_default = COALESCE(?, priority_default),
          icon = COALESCE(?, icon)
      WHERE id = ?
    `, [name, code, department_id, description, priority_default, icon, req.params.id]);

    await recordAudit(req, 'UPDATE_CATEGORY', `Updated category ID ${req.params.id}`);

    res.json({ message: 'Category mapping updated successfully' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

app.delete('/api/superadmin/categories/:id', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    await dbRun('DELETE FROM categories WHERE id = ?', [req.params.id]);
    await recordAudit(req, 'DELETE_CATEGORY', `Deleted category ID ${req.params.id}`);
    res.json({ message: 'Category mapping removed successfully' });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Manage Workers Across All Departments
app.get('/api/superadmin/workers', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const workers = await dbAll(`
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.status, u.department_id,
             u.worker_code, u.duty_status, u.max_capacity,
             d.name AS department_name,
             COUNT(CASE WHEN c.status IN ('Assigned', 'In Progress') THEN 1 END) AS active_jobs,
             COUNT(CASE WHEN c.status = 'Resolved' THEN 1 END) AS completed_jobs,
             COUNT(CASE WHEN c.deadline < CURRENT_TIMESTAMP AND c.status NOT IN ('Resolved', 'Rejected', 'Cancelled') THEN 1 END) AS overdue_jobs,
             ROUND(AVG(r.rating), 1) AS avg_rating,
             COUNT(r.id) AS review_count
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN complaints c ON c.assigned_worker_id = u.id AND c.is_deleted_by_citizen = 0
      LEFT JOIN citizen_reviews r ON r.worker_id = u.id
      WHERE u.role = 'WORKER'
      GROUP BY u.id
      ORDER BY u.name ASC
    `);
    res.json(workers);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Directory of All Municipal Staff (Dept Admins, Workers, Unified Admins)
app.get('/api/superadmin/staff', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const staff = await dbAll(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.skills, u.status,
             u.worker_code, u.duty_status, u.created_at,
             d.name AS department_name, d.code AS department_code
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.role IN ('DEPT_ADMIN', 'WORKER', 'UNIFIED_ADMIN')
      ORDER BY
        CASE u.role
          WHEN 'UNIFIED_ADMIN' THEN 1
          WHEN 'DEPT_ADMIN' THEN 2
          ELSE 3
        END ASC,
        u.name ASC
    `);
    res.json(staff);
  } catch (err) {
    return sendServerError(res, err, 'SUPERADMIN_STAFF');
  }
});

// Super Admin: Activate / Deactivate Staff Account Status
app.patch('/api/superadmin/users/:id/status', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { status } = req.body;
    const normalized = typeof status === 'string' ? status.trim().toUpperCase() : '';
    if (!ALLOWED_USER_STATUSES.has(normalized)) {
      return res.status(400).json({ error: 'Invalid status. Must be ACTIVE or INACTIVE' });
    }

    const target = await dbGet('SELECT id, name, email, role, status FROM users WHERE id = ?', [req.params.id]);
    if (!target) {
      return res.status(404).json({ error: 'User account not found' });
    }
    if (Number(target.id) === Number(req.user.id) || target.role === 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Cannot alter activation state of a Super Admin account.' });
    }
    if (target.role === 'CITIZEN') {
      return res.status(400).json({ error: 'Use municipal staff endpoints only for municipal staff accounts.' });
    }

    await dbRun('UPDATE users SET status = ? WHERE id = ?', [normalized, target.id]);
    await recordAudit(req, 'UPDATE_STAFF_STATUS', `Set ${target.role} ${target.name} (${target.email}) status to ${normalized}`);

    res.json({
      message: `${target.name} account status updated to ${normalized}`,
      id: target.id,
      status: normalized
    });
  } catch (err) {
    return sendServerError(res, err, 'UPDATE_USER_STATUS');
  }
});

// Super Admin: Create New Worker or Dept Admin Account
app.post('/api/superadmin/users', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { name, email, phone, password, role, department_id, skills, age, duty_status, max_capacity } = req.body;
    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'Name, email, password, and role are required' });
    }

    if (!['DEPT_ADMIN', 'WORKER'].includes(role)) {
      return res.status(400).json({ error: 'Role must be DEPT_ADMIN or WORKER' });
    }

    if (!department_id) {
      return res.status(400).json({ error: 'Department assignment is required for staff accounts' });
    }

    if (role === 'WORKER') {
      const created = await createWorkerAccount({
        name,
        email,
        phone,
        password,
        departmentId: department_id,
        skills,
        age,
        dutyStatus: duty_status,
        maxCapacity: max_capacity
      });
      await recordAudit(req, 'CREATE_STAFF_USER', `Created WORKER account ${created.worker_code} for ${created.name} (${created.email})`);
      return res.status(201).json({
        message: `WORKER account created successfully (${created.worker_code})`,
        id: created.id,
        worker_code: created.worker_code
      });
    }

    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    if (!cleanName || !EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Valid name and email address are required' });
    }

    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      return res.status(400).json({ error: pwCheck.error });
    }

    const dept = await dbGet('SELECT * FROM departments WHERE id = ? AND status = ?', [department_id, 'ACTIVE']);
    if (!dept) {
      return res.status(400).json({ error: 'Target active department does not exist' });
    }

    const existing = await dbGet('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(400).json({ error: 'Account with this email already exists' });
    }

    const hashed = bcrypt.hashSync(password, 10);
    const result = await dbRun(`
      INSERT INTO users (name, email, phone, password, role, department_id, skills, status, is_initial_setup)
      VALUES (?, ?, ?, ?, 'DEPT_ADMIN', ?, ?, 'ACTIVE', 0)
    `, [cleanName, cleanEmail, phone ? String(phone).trim() : null, hashed, dept.id, skills ? String(skills).trim() : null]);

    await recordAudit(req, 'CREATE_STAFF_USER', `Created DEPT_ADMIN account for ${cleanName} (${cleanEmail}) in ${dept.name}`);

    res.status(201).json({ message: 'DEPT_ADMIN account created successfully', id: result.lastID });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return sendServerError(res, err, 'CREATE_STAFF_USER');
  }
});

// Super Admin: Audit Logs List
app.get('/api/superadmin/audit-logs', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const logs = await dbAll(
      'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100'
    );
    res.json(logs);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Citizen Feedback Overview KPIs
app.get('/api/superadmin/feedback/overview', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const stats = await dbGet(`
      SELECT 
        COUNT(DISTINCT complaint_id) AS total_feedback,
        COUNT(*) AS total_reviews,
        ROUND(AVG(overall_rating), 1) AS average_overall_rating,
        COUNT(CASE WHEN overall_rating >= 4 THEN 1 END) AS positive_reviews,
        COUNT(CASE WHEN overall_rating = 3 THEN 1 END) AS neutral_reviews,
        COUNT(CASE WHEN overall_rating <= 2 THEN 1 END) AS negative_reviews,
        COUNT(DISTINCT worker_id) AS workers_reviewed,
        ROUND(AVG(behaviour_rating), 1) AS avg_behaviour,
        ROUND(AVG(response_time_rating), 1) AS avg_response_time,
        ROUND(AVG(work_quality_rating), 1) AS avg_work_quality,
        ROUND(AVG(professionalism_rating), 1) AS avg_professionalism,
        ROUND(AVG(resolution_rating), 1) AS avg_resolution
      FROM worker_feedback
    `);

    const totalReviews = (stats && stats.total_reviews) || 0;
    const satisfactionRate = totalReviews > 0
      ? Math.round(((stats.positive_reviews || 0) / totalReviews) * 100)
      : 100;

    res.json({
      total_feedback: (stats && stats.total_feedback) || 0,
      total_reviews: totalReviews,
      average_overall_rating: stats && stats.average_overall_rating !== null ? Number(stats.average_overall_rating) : 0,
      positive_reviews: (stats && stats.positive_reviews) || 0,
      neutral_reviews: (stats && stats.neutral_reviews) || 0,
      negative_reviews: (stats && stats.negative_reviews) || 0,
      workers_reviewed: (stats && stats.workers_reviewed) || 0,
      satisfaction_rate: satisfactionRate,
      category_averages: {
        behaviour: stats && stats.avg_behaviour !== null ? Number(stats.avg_behaviour) : 0,
        response_time: stats && stats.avg_response_time !== null ? Number(stats.avg_response_time) : 0,
        work_quality: stats && stats.avg_work_quality !== null ? Number(stats.avg_work_quality) : 0,
        professionalism: stats && stats.avg_professionalism !== null ? Number(stats.avg_professionalism) : 0,
        resolution: stats && stats.avg_resolution !== null ? Number(stats.avg_resolution) : 0
      }
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Detailed Feedback Records Table with Search & Filters
app.get('/api/superadmin/feedback', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const { 
      search, 
      department_id, 
      worker_id, 
      rating, 
      sentiment, 
      complaint_code,
      start_date, 
      end_date 
    } = req.query;

    let query = `
      SELECT wf.*,
             c.complaint_code, c.title AS complaint_title, c.category, c.verified_at AS complaint_resolution_date,
             u_cit.id AS citizen_id, u_cit.name AS citizen_name, u_cit.phone AS citizen_phone, u_cit.email AS citizen_email,
             u_wkr.id AS worker_id, u_wkr.name AS worker_name, u_wkr.skills AS worker_skills,
             d.id AS department_id, d.name AS department_name, d.code AS department_code
      FROM worker_feedback wf
      LEFT JOIN complaints c ON wf.complaint_id = c.id
      LEFT JOIN users u_cit ON wf.citizen_id = u_cit.id
      LEFT JOIN users u_wkr ON wf.worker_id = u_wkr.id
      LEFT JOIN departments d ON wf.department_id = d.id
      WHERE 1=1
    `;
    const params = [];

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      query += ` AND (u_cit.name LIKE ? OR u_wkr.name LIKE ? OR CAST(u_wkr.id AS TEXT) LIKE ? OR c.complaint_code LIKE ? OR c.title LIKE ?)`;
      params.push(term, term, term, term, term);
    }

    if (department_id && department_id !== 'All') {
      query += ` AND wf.department_id = ?`;
      params.push(department_id);
    }

    if (worker_id) {
      query += ` AND wf.worker_id = ?`;
      params.push(worker_id);
    }

    if (rating && rating !== 'All') {
      query += ` AND wf.overall_rating = ?`;
      params.push(Number(rating));
    }

    if (sentiment && sentiment !== 'All') {
      query += ` AND wf.sentiment = ?`;
      params.push(sentiment);
    }

    if (complaint_code && complaint_code.trim()) {
      query += ` AND c.complaint_code LIKE ?`;
      params.push(`%${complaint_code.trim()}%`);
    }

    if (start_date) {
      query += ` AND DATE(wf.created_at) >= DATE(?)`;
      params.push(start_date);
    }

    if (end_date) {
      query += ` AND DATE(wf.created_at) <= DATE(?)`;
      params.push(end_date);
    }

    query += ` ORDER BY wf.created_at DESC`;

    const records = await dbAll(query, params);

    const formatted = records.map(r => ({
      ...r,
      formatted_submission_date: formatToIST(r.created_at),
      formatted_resolution_date: r.complaint_resolution_date ? formatToIST(r.complaint_resolution_date) : 'N/A'
    }));

    res.json(formatted);
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Individual Worker Performance Report & History
app.get('/api/superadmin/feedback/worker/:workerId', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const workerId = req.params.workerId;
    const worker = await dbGet(`
      SELECT u.id, u.name, u.email, u.phone, u.skills, u.status,
             d.id AS department_id, d.name AS department_name
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.id = ? AND u.role = 'WORKER'
    `, [workerId]);

    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    // Complaints handled count
    const complaintsHandled = await dbGet(`
      SELECT COUNT(*) AS count
      FROM complaints
      WHERE assigned_worker_id = ? AND status = 'Resolved' AND is_deleted_by_citizen = 0
    `, [workerId]);

    // Aggregate rating statistics
    const stats = await dbGet(`
      SELECT 
        COUNT(*) AS total_reviews,
        ROUND(AVG(overall_rating), 1) AS average_star_rating,
        ROUND(AVG(behaviour_rating), 1) AS avg_behaviour,
        ROUND(AVG(response_time_rating), 1) AS avg_response_time,
        ROUND(AVG(work_quality_rating), 1) AS avg_work_quality,
        ROUND(AVG(professionalism_rating), 1) AS avg_professionalism,
        ROUND(AVG(resolution_rating), 1) AS avg_resolution,
        COUNT(CASE WHEN overall_rating >= 4 THEN 1 END) AS positive_count,
        COUNT(CASE WHEN overall_rating = 3 THEN 1 END) AS neutral_count,
        COUNT(CASE WHEN overall_rating <= 2 THEN 1 END) AS negative_count
      FROM worker_feedback
      WHERE worker_id = ?
    `, [workerId]);

    // Complete review history
    const history = await dbAll(`
      SELECT wf.*,
             c.complaint_code, c.title AS complaint_title, c.verified_at AS resolution_date,
             u.name AS citizen_name, u.phone AS citizen_phone
      FROM worker_feedback wf
      LEFT JOIN complaints c ON wf.complaint_id = c.id
      LEFT JOIN users u ON wf.citizen_id = u.id
      WHERE wf.worker_id = ?
      ORDER BY wf.created_at DESC
    `, [workerId]);

    res.json({
      worker,
      total_complaints_handled: complaintsHandled.count || 0,
      total_citizen_reviews: (stats && stats.total_reviews) || 0,
      average_star_rating: stats && stats.average_star_rating !== null ? Number(stats.average_star_rating) : 0,
      category_ratings: {
        behaviour: stats && stats.avg_behaviour !== null ? Number(stats.avg_behaviour) : 0,
        response_time: stats && stats.avg_response_time !== null ? Number(stats.avg_response_time) : 0,
        work_quality: stats && stats.avg_work_quality !== null ? Number(stats.avg_work_quality) : 0,
        professionalism: stats && stats.avg_professionalism !== null ? Number(stats.avg_professionalism) : 0,
        resolution: stats && stats.avg_resolution !== null ? Number(stats.avg_resolution) : 0
      },
      positive_feedback_count: (stats && stats.positive_count) || 0,
      neutral_feedback_count: (stats && stats.neutral_count) || 0,
      negative_feedback_count: (stats && stats.negative_count) || 0,
      review_history: history.map(h => ({
        ...h,
        formatted_submission_date: formatToIST(h.created_at),
        formatted_resolution_date: h.resolution_date ? formatToIST(h.resolution_date) : 'N/A'
      }))
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Super Admin: Performance Analytics and Reports
app.get('/api/superadmin/feedback/analytics', authenticateToken, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    // 1. Department-wise average ratings & counts
    const departmentRatings = await dbAll(`
      SELECT d.id AS department_id, d.name AS department_name, d.code AS department_code,
             COUNT(wf.id) AS total_reviews,
             ROUND(AVG(wf.overall_rating), 1) AS average_rating,
             COUNT(CASE WHEN wf.overall_rating >= 4 THEN 1 END) AS positive_reviews,
             COUNT(CASE WHEN wf.overall_rating <= 2 THEN 1 END) AS negative_reviews
      FROM departments d
      LEFT JOIN worker_feedback wf ON wf.department_id = d.id
      GROUP BY d.id
      ORDER BY average_rating DESC NULLS LAST, total_reviews DESC
    `);

    // 2. Worker performance rankings (leaderboard)
    const workerRankings = await dbAll(`
      SELECT u.id AS worker_id, u.name AS worker_name, u.skills,
             d.name AS department_name,
             COUNT(wf.id) AS total_reviews,
             ROUND(AVG(wf.overall_rating), 1) AS average_rating,
             COUNT(CASE WHEN wf.overall_rating >= 4 THEN 1 END) AS positive_reviews,
             COUNT(CASE WHEN wf.overall_rating <= 2 THEN 1 END) AS negative_reviews
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      INNER JOIN worker_feedback wf ON wf.worker_id = u.id
      WHERE u.role = 'WORKER'
      GROUP BY u.id
      ORDER BY average_rating DESC, total_reviews DESC
    `);

    // 3. Monthly feedback trends
    const monthlyStats = await dbAll(`
      SELECT strftime('%Y-%m', created_at) AS month,
             COUNT(*) AS total_reviews,
             ROUND(AVG(overall_rating), 1) AS average_rating,
             COUNT(CASE WHEN overall_rating >= 4 THEN 1 END) AS positive_reviews,
             COUNT(CASE WHEN overall_rating <= 2 THEN 1 END) AS negative_reviews
      FROM worker_feedback
      GROUP BY strftime('%Y-%m', created_at)
      ORDER BY month ASC
    `);

    // 4. Overall satisfaction metrics
    const overallStats = await dbGet(`
      SELECT 
        COUNT(*) AS total_reviews,
        ROUND(AVG(overall_rating), 1) AS average_rating,
        COUNT(CASE WHEN overall_rating >= 4 THEN 1 END) AS positive_reviews,
        COUNT(CASE WHEN overall_rating = 3 THEN 1 END) AS neutral_reviews,
        COUNT(CASE WHEN overall_rating <= 2 THEN 1 END) AS negative_reviews
      FROM worker_feedback
    `);

    const total = (overallStats && overallStats.total_reviews) || 0;
    const satisfactionRate = total > 0 ? Math.round(((overallStats.positive_reviews || 0) / total) * 100) : 100;

    res.json({
      department_ratings: departmentRatings.map(d => ({
        ...d,
        average_rating: d.average_rating !== null ? Number(d.average_rating) : 0
      })),
      worker_rankings: workerRankings.map(w => ({
        ...w,
        average_rating: w.average_rating !== null ? Number(w.average_rating) : 0
      })),
      monthly_stats: monthlyStats.map(m => ({
        ...m,
        average_rating: m.average_rating !== null ? Number(m.average_rating) : 0
      })),
      satisfaction: {
        total_reviews: total,
        average_rating: overallStats && overallStats.average_rating !== null ? Number(overallStats.average_rating) : 0,
        positive_reviews: (overallStats && overallStats.positive_reviews) || 0,
        neutral_reviews: (overallStats && overallStats.neutral_reviews) || 0,
        negative_reviews: (overallStats && overallStats.negative_reviews) || 0,
        satisfaction_rate: satisfactionRate
      }
    });
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Department Admin: Worker Feedback within own department
app.get('/api/dept-admin/worker-feedback', authenticateToken, requireRole('DEPT_ADMIN'), async (req, res) => {
  try {
    const deptId = req.user.department_id;
    if (!deptId) return res.status(400).json({ error: 'No department assigned to this admin.' });

    const reviews = await dbAll(`
      SELECT wf.*,
             c.complaint_code, c.title AS complaint_title, c.verified_at AS resolution_date,
             u_cit.name AS citizen_name,
             u_wkr.name AS worker_name, u_wkr.skills AS worker_skills
      FROM worker_feedback wf
      LEFT JOIN complaints c ON wf.complaint_id = c.id
      LEFT JOIN users u_cit ON wf.citizen_id = u_cit.id
      LEFT JOIN users u_wkr ON wf.worker_id = u_wkr.id
      WHERE wf.department_id = ?
      ORDER BY wf.created_at DESC
    `, [deptId]);

    res.json(reviews.map(r => ({
      ...r,
      formatted_date: formatToIST(r.created_at),
      formatted_resolution_date: r.resolution_date ? formatToIST(r.resolution_date) : 'N/A'
    })));
  } catch (err) {
    return sendServerError(res, err);
  }
});

// Server status endpoint (verifies live SQLite foreign_keys status on application connection)
app.get('/api/health', async (req, res) => {
  try {
    const fkRow = await dbGet('PRAGMA foreign_keys');
    res.json({
      status: 'online',
      timestamp: new Date().toISOString(),
      server_time_ist: formatToIST(new Date().toISOString()),
      version: '2.0.0',
      storage_mode: useLibsql ? 'turso_libsql' : (isVercelRuntime ? 'vercel_ephemeral_tmp' : 'local_sqlite'),
      foreign_keys_enabled: Boolean(fkRow && fkRow.foreign_keys === 1)
    });
  } catch (err) {
    return sendServerError(res, err, 'HEALTH');
  }
});

// Unknown API route JSON 404 fallback
app.use('/api', (req, res) => {
  return res.status(404).json({ error: 'API endpoint not found' });
});

// Centralized Express error handling middleware (prevents stack/SQL/path leaks, preserves upload/validation codes)
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Uploaded file exceeds the maximum allowed size limit (10MB).' });
    }
    return res.status(400).json({ error: 'Invalid file upload request.' });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request payload.' });
  }

  if (err && err.statusCode === 403) {
    return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
  }

  if (err && err.statusCode === 400) {
    return res.status(400).json({ error: err.message || 'Invalid request.' });
  }

  logServerError(req, err, 'UNHANDLED');
  return res.status(500).json({ error: 'An internal server error occurred. Please try again later.' });
});

if (!isVercelRuntime && require.main === module) {
  ensureDbInitialized()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`CivicFix Enterprise Backend running on http://localhost:${PORT}`);
        console.log(`Server Time (IST): ${formatToIST(new Date().toISOString())}`);
      });
    })
    .catch((err) => {
      console.error('[FATAL] Failed to initialize CivicFix database:', err.message || err);
      process.exit(1);
    });
} else {
  // Trigger initialization on cold start when loaded as a Vercel/Express module
  ensureDbInitialized().catch((err) => {
    console.error('[FATAL] Failed to initialize CivicFix database:', err.message || err);
  });
}

module.exports = app;