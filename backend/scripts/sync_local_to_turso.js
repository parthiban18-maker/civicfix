/**
 * One-time, non-destructive, idempotent migration script:
 * Copies local SQLite (backend/civicfix.db) records and backend/uploads/ images
 * into a target Turso / libSQL database without overwriting existing records
 * and without modifying the source civicfix.db file.
 *
 * Usage:
 *   TURSO_DATABASE_URL="libsql://..." TURSO_AUTH_TOKEN="..." node scripts/sync_local_to_turso.js
 */

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { createClient } = require('@libsql/client');

// Load backend/.env only for variables not already set in process.env
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), override: false });

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

const sanitizeArgs = (args = []) => args.map((v) => (v === undefined ? null : v));

async function ensureTargetSchema(target) {
  await target.execute(`CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    description TEXT,
    categories TEXT,
    head_name TEXT,
    status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await target.execute(`CREATE TABLE IF NOT EXISTS users (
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
  await target.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_worker_code ON users(worker_code)');

  await target.execute(`CREATE TABLE IF NOT EXISTS complaints (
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
    deadline DATETIME,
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

  // Ensure any pre-existing target complaints table also has newer columns
  const pragmaRes = await target.execute('PRAGMA table_info(complaints)');
  const existingCols = new Set((pragmaRes.rows || []).map((r) => r.name));
  for (const [colName, colType] of [
    ['cancellation_reason', 'TEXT'],
    ['cancellation_proof_url', 'TEXT'],
    ['photo_urls', 'TEXT'],
    ['state', 'TEXT'],
    ['district', 'TEXT'],
    ['city', 'TEXT'],
    ['street', 'TEXT']
  ]) {
    if (!existingCols.has(colName)) {
      await target.execute(`ALTER TABLE complaints ADD COLUMN ${colName} ${colType}`);
    }
  }

  await target.execute(`CREATE TABLE IF NOT EXISTS complaint_timeline (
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

  await target.execute(`CREATE TABLE IF NOT EXISTS deadline_history (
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

  await target.execute(`CREATE TABLE IF NOT EXISTS citizen_reviews (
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

  await target.execute(`CREATE TABLE IF NOT EXISTS worker_feedback (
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

  await target.execute(`CREATE TABLE IF NOT EXISTS notifications (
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

  await target.execute(`CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    user_name TEXT,
    user_role TEXT,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await target.execute(`CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT UNIQUE NOT NULL,
    expires_at DATETIME NOT NULL,
    used INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);

  await target.execute(`CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    code TEXT UNIQUE,
    department_id INTEGER,
    description TEXT,
    icon TEXT,
    priority_default TEXT DEFAULT 'Medium',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
  )`);

  await target.execute(`CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await target.execute(`CREATE TABLE IF NOT EXISTS uploaded_files (
    filename TEXT PRIMARY KEY,
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
}

function readAllLocal(localDb, sql, params = []) {
  return new Promise((resolve, reject) => {
    localDb.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

async function runMigration() {
  const tursoUrl = (process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || '').trim();
  const tursoToken = (process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || '').trim();

  if (!tursoUrl) {
    console.error('Error: TURSO_DATABASE_URL environment variable is required.');
    console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before running this script.');
    process.exit(1);
  }

  const localDbPath = process.env.LOCAL_DB_FILE
    ? path.resolve(process.env.LOCAL_DB_FILE)
    : path.join(__dirname, '..', 'civicfix.db');
  const localUploadsDir = process.env.LOCAL_UPLOADS_DIR
    ? path.resolve(process.env.LOCAL_UPLOADS_DIR)
    : path.join(__dirname, '..', 'uploads');

  if (!fs.existsSync(localDbPath)) {
    console.error(`Error: Local SQLite database not found at ${localDbPath}`);
    process.exit(1);
  }

  // Open source database strictly READONLY so original civicfix.db is never modified
  const localDb = new sqlite3.Database(localDbPath, sqlite3.OPEN_READONLY);
  const target = createClient({
    url: tursoUrl,
    authToken: tursoToken || undefined
  });

  const stats = {};
  const initStat = (name, sourceCount) => {
    stats[name] = { source: sourceCount, migrated: 0, skipped: 0, failed: 0 };
  };

  try {
    await target.execute('PRAGMA foreign_keys = ON');
    await ensureTargetSchema(target);

    // 1. Departments
    const localDepts = await readAllLocal(localDb, 'SELECT * FROM departments ORDER BY id ASC');
    initStat('departments', localDepts.length);
    const existingDeptsRes = await target.execute('SELECT id, code FROM departments');
    const deptById = new Set(existingDeptsRes.rows.map((r) => Number(r.id)));
    const deptByCode = new Map(existingDeptsRes.rows.map((r) => [String(r.code), Number(r.id)]));
    const deptIdMap = new Map();

    for (const d of localDepts) {
      try {
        if (deptByCode.has(String(d.code))) {
          deptIdMap.set(d.id, deptByCode.get(String(d.code)));
          stats.departments.skipped++;
          continue;
        }
        if (deptById.has(Number(d.id))) {
          const ins = await target.execute({
            sql: 'INSERT INTO departments (name, code, description, categories, head_name, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([d.name, d.code, d.description, d.categories, d.head_name, d.status || 'ACTIVE', d.created_at])
          });
          const newId = Number(ins.lastInsertRowid);
          deptById.add(newId);
          deptByCode.set(String(d.code), newId);
          deptIdMap.set(d.id, newId);
        } else {
          await target.execute({
            sql: 'INSERT INTO departments (id, name, code, description, categories, head_name, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([d.id, d.name, d.code, d.description, d.categories, d.head_name, d.status || 'ACTIVE', d.created_at])
          });
          deptById.add(Number(d.id));
          deptByCode.set(String(d.code), Number(d.id));
          deptIdMap.set(d.id, Number(d.id));
        }
        stats.departments.migrated++;
      } catch (err) {
        stats.departments.failed++;
        console.error(`[departments] Failed ID ${d.id}:`, err.message);
      }
    }

    // 2. Categories
    const localCats = await readAllLocal(localDb, 'SELECT * FROM categories ORDER BY id ASC');
    initStat('categories', localCats.length);
    const existingCatsRes = await target.execute('SELECT id, name, code FROM categories');
    const catById = new Set(existingCatsRes.rows.map((r) => Number(r.id)));
    const catByName = new Set(existingCatsRes.rows.map((r) => String(r.name).toLowerCase()));
    const catByCode = new Set(existingCatsRes.rows.map((r) => r.code ? String(r.code).toLowerCase() : null).filter(Boolean));

    for (const c of localCats) {
      try {
        const nameLower = String(c.name).toLowerCase();
        const codeLower = c.code ? String(c.code).toLowerCase() : null;
        if (catByName.has(nameLower) || (codeLower && catByCode.has(codeLower))) {
          stats.categories.skipped++;
          continue;
        }
        const mappedDeptId = c.department_id ? (deptIdMap.get(c.department_id) ?? c.department_id) : null;
        if (catById.has(Number(c.id))) {
          await target.execute({
            sql: 'INSERT INTO categories (name, code, department_id, description, icon, priority_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([c.name, c.code, mappedDeptId, c.description, c.icon, c.priority_default || 'Medium', c.created_at])
          });
        } else {
          await target.execute({
            sql: 'INSERT INTO categories (id, name, code, department_id, description, icon, priority_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([c.id, c.name, c.code, mappedDeptId, c.description, c.icon, c.priority_default || 'Medium', c.created_at])
          });
          catById.add(Number(c.id));
        }
        catByName.add(nameLower);
        if (codeLower) catByCode.add(codeLower);
        stats.categories.migrated++;
      } catch (err) {
        stats.categories.failed++;
        console.error(`[categories] Failed ID ${c.id}:`, err.message);
      }
    }

    // 3. Users (Preserve exact IDs, roles, bcrypt password hashes, statuses, worker codes)
    const localUsers = await readAllLocal(localDb, 'SELECT * FROM users ORDER BY id ASC');
    initStat('users', localUsers.length);
    const existingUsersRes = await target.execute('SELECT id, email, worker_code FROM users');
    const userById = new Set(existingUsersRes.rows.map((r) => Number(r.id)));
    const userByEmail = new Map(existingUsersRes.rows.map((r) => [String(r.email).toLowerCase(), Number(r.id)]));
    const userByWorkerCode = new Map(
      existingUsersRes.rows.filter((r) => r.worker_code).map((r) => [String(r.worker_code), Number(r.id)])
    );
    const userIdMap = new Map();

    for (const u of localUsers) {
      try {
        const emailLower = String(u.email).toLowerCase();
        if (userByEmail.has(emailLower)) {
          userIdMap.set(u.id, userByEmail.get(emailLower));
          stats.users.skipped++;
          continue;
        }
        if (u.worker_code && userByWorkerCode.has(String(u.worker_code))) {
          userIdMap.set(u.id, userByWorkerCode.get(String(u.worker_code)));
          stats.users.skipped++;
          continue;
        }

        const mappedDeptId = u.department_id ? (deptIdMap.get(u.department_id) ?? u.department_id) : null;
        if (userById.has(Number(u.id))) {
          const ins = await target.execute({
            sql: `INSERT INTO users (
              name, email, phone, password, role, department_id, status, skills,
              worker_code, age, duty_status, max_capacity, is_initial_setup, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: sanitizeArgs([
              u.name, u.email, u.phone, u.password, u.role, mappedDeptId, u.status || 'ACTIVE',
              u.skills, u.worker_code, u.age, u.duty_status || 'AVAILABLE', u.max_capacity ?? 3,
              u.is_initial_setup ?? 0, u.created_at
            ])
          });
          const newId = Number(ins.lastInsertRowid);
          userById.add(newId);
          userByEmail.set(emailLower, newId);
          if (u.worker_code) userByWorkerCode.set(String(u.worker_code), newId);
          userIdMap.set(u.id, newId);
        } else {
          await target.execute({
            sql: `INSERT INTO users (
              id, name, email, phone, password, role, department_id, status, skills,
              worker_code, age, duty_status, max_capacity, is_initial_setup, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: sanitizeArgs([
              u.id, u.name, u.email, u.phone, u.password, u.role, mappedDeptId, u.status || 'ACTIVE',
              u.skills, u.worker_code, u.age, u.duty_status || 'AVAILABLE', u.max_capacity ?? 3,
              u.is_initial_setup ?? 0, u.created_at
            ])
          });
          userById.add(Number(u.id));
          userByEmail.set(emailLower, Number(u.id));
          if (u.worker_code) userByWorkerCode.set(String(u.worker_code), Number(u.id));
          userIdMap.set(u.id, Number(u.id));
        }
        stats.users.migrated++;
      } catch (err) {
        stats.users.failed++;
        console.error(`[users] Failed ID ${u.id} (${u.email}):`, err.message);
      }
    }

    // 4. Complaints
    const localComplaints = await readAllLocal(localDb, 'SELECT * FROM complaints ORDER BY id ASC');
    initStat('complaints', localComplaints.length);
    const existingCompRes = await target.execute('SELECT id, complaint_code FROM complaints');
    const compById = new Set(existingCompRes.rows.map((r) => Number(r.id)));
    const compByCode = new Map(
      existingCompRes.rows.filter((r) => r.complaint_code).map((r) => [String(r.complaint_code), Number(r.id)])
    );
    const complaintIdMap = new Map();

    const mapUser = (uid) => (uid !== null && uid !== undefined ? (userIdMap.get(uid) ?? uid) : null);
    const mapDept = (did) => (did !== null && did !== undefined ? (deptIdMap.get(did) ?? did) : null);

    for (const c of localComplaints) {
      try {
        if (c.complaint_code && compByCode.has(String(c.complaint_code))) {
          complaintIdMap.set(c.id, compByCode.get(String(c.complaint_code)));
          stats.complaints.skipped++;
          continue;
        }
        const values = [
          c.complaint_code, mapUser(c.citizen_id), c.title, c.description, c.category,
          mapDept(c.department_id), c.location, c.state, c.district, c.city, c.street,
          c.latitude, c.longitude, c.location_accuracy, c.location_capture_method || 'MANUAL',
          c.photo_url, c.photo_urls, c.priority || 'Medium', c.risk_level || 'Normal',
          c.status || 'Submitted', mapUser(c.assigned_worker_id), c.assigned_at, c.deadline,
          mapUser(c.deadline_set_by), c.deadline_set_at, c.first_overdue_at, c.is_overdue ?? 0,
          c.worker_notes, c.blocked_reason, c.rejection_reason, c.cancellation_reason,
          c.cancellation_proof_url, c.proof_url, c.proof_notes, c.completion_submitted_at,
          c.verified_at, mapUser(c.verified_by), c.verification_notes,
          c.is_deleted_by_citizen ?? 0, c.deleted_by_citizen_at, c.created_at, c.updated_at
        ];

        if (compById.has(Number(c.id))) {
          const ins = await target.execute({
            sql: `INSERT INTO complaints (
              complaint_code, citizen_id, title, description, category, department_id,
              location, state, district, city, street, latitude, longitude, location_accuracy,
              location_capture_method, photo_url, photo_urls, priority, risk_level, status,
              assigned_worker_id, assigned_at, deadline, deadline_set_by, deadline_set_at,
              first_overdue_at, is_overdue, worker_notes, blocked_reason, rejection_reason,
              cancellation_reason, cancellation_proof_url, proof_url, proof_notes,
              completion_submitted_at, verified_at, verified_by, verification_notes,
              is_deleted_by_citizen, deleted_by_citizen_at, created_at, updated_at
            ) VALUES (${values.map(() => '?').join(', ')})`,
            args: sanitizeArgs(values)
          });
          const newId = Number(ins.lastInsertRowid);
          compById.add(newId);
          if (c.complaint_code) compByCode.set(String(c.complaint_code), newId);
          complaintIdMap.set(c.id, newId);
        } else {
          await target.execute({
            sql: `INSERT INTO complaints (
              id, complaint_code, citizen_id, title, description, category, department_id,
              location, state, district, city, street, latitude, longitude, location_accuracy,
              location_capture_method, photo_url, photo_urls, priority, risk_level, status,
              assigned_worker_id, assigned_at, deadline, deadline_set_by, deadline_set_at,
              first_overdue_at, is_overdue, worker_notes, blocked_reason, rejection_reason,
              cancellation_reason, cancellation_proof_url, proof_url, proof_notes,
              completion_submitted_at, verified_at, verified_by, verification_notes,
              is_deleted_by_citizen, deleted_by_citizen_at, created_at, updated_at
            ) VALUES (?, ${values.map(() => '?').join(', ')})`,
            args: sanitizeArgs([c.id, ...values])
          });
          compById.add(Number(c.id));
          if (c.complaint_code) compByCode.set(String(c.complaint_code), Number(c.id));
          complaintIdMap.set(c.id, Number(c.id));
        }
        stats.complaints.migrated++;
      } catch (err) {
        stats.complaints.failed++;
        console.error(`[complaints] Failed ID ${c.id} (${c.complaint_code}):`, err.message);
      }
    }

    const mapComp = (cid) => (cid !== null && cid !== undefined ? (complaintIdMap.get(cid) ?? cid) : null);

    // 5. Complaint Timeline
    const localTimeline = await readAllLocal(localDb, 'SELECT * FROM complaint_timeline ORDER BY id ASC');
    initStat('complaint_timeline', localTimeline.length);
    const existingTlRes = await target.execute('SELECT id, complaint_id, status, action, created_at FROM complaint_timeline');
    const tlById = new Map(existingTlRes.rows.map((r) => [Number(r.id), `${r.complaint_id}|${r.status}|${r.action}|${r.created_at}`]));
    const tlKeys = new Set(existingTlRes.rows.map((r) => `${r.complaint_id}|${r.status}|${r.action}|${r.created_at}`));

    for (const t of localTimeline) {
      try {
        const mappedCid = mapComp(t.complaint_id);
        const naturalKey = `${mappedCid}|${t.status}|${t.action}|${t.created_at}`;
        if (tlById.get(Number(t.id)) === naturalKey || (tlById.has(Number(t.id)) && tlKeys.has(naturalKey))) {
          stats.complaint_timeline.skipped++;
          continue;
        }
        const mappedActorId = mapUser(t.actor_id);
        if (tlById.has(Number(t.id))) {
          const ins = await target.execute({
            sql: 'INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([mappedCid, t.status, t.action, mappedActorId, t.actor_name, t.actor_role, t.notes, t.created_at])
          });
          tlById.set(Number(ins.lastInsertRowid), naturalKey);
        } else {
          await target.execute({
            sql: 'INSERT INTO complaint_timeline (id, complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([t.id, mappedCid, t.status, t.action, mappedActorId, t.actor_name, t.actor_role, t.notes, t.created_at])
          });
          tlById.set(Number(t.id), naturalKey);
        }
        tlKeys.add(naturalKey);
        stats.complaint_timeline.migrated++;
      } catch (err) {
        stats.complaint_timeline.failed++;
        console.error(`[complaint_timeline] Failed ID ${t.id}:`, err.message);
      }
    }

    // 6. Deadline History
    const localDeadlines = await readAllLocal(localDb, 'SELECT * FROM deadline_history ORDER BY id ASC');
    initStat('deadline_history', localDeadlines.length);
    const existingDlRes = await target.execute('SELECT id, complaint_id, new_deadline, reason, created_at FROM deadline_history');
    const dlById = new Map(existingDlRes.rows.map((r) => [Number(r.id), `${r.complaint_id}|${r.new_deadline}|${r.reason}|${r.created_at}`]));
    const dlKeys = new Set(existingDlRes.rows.map((r) => `${r.complaint_id}|${r.new_deadline}|${r.reason}|${r.created_at}`));

    for (const dh of localDeadlines) {
      try {
        const mappedCid = mapComp(dh.complaint_id);
        const naturalKey = `${mappedCid}|${dh.new_deadline}|${dh.reason}|${dh.created_at}`;
        if (dlById.get(Number(dh.id)) === naturalKey || (dlById.has(Number(dh.id)) && dlKeys.has(naturalKey))) {
          stats.deadline_history.skipped++;
          continue;
        }
        const mappedChanger = mapUser(dh.changed_by);
        if (dlById.has(Number(dh.id))) {
          const ins = await target.execute({
            sql: 'INSERT INTO deadline_history (complaint_id, old_deadline, new_deadline, changed_by, changer_name, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([mappedCid, dh.old_deadline, dh.new_deadline, mappedChanger, dh.changer_name, dh.reason, dh.created_at])
          });
          dlById.set(Number(ins.lastInsertRowid), naturalKey);
        } else {
          await target.execute({
            sql: 'INSERT INTO deadline_history (id, complaint_id, old_deadline, new_deadline, changed_by, changer_name, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([dh.id, mappedCid, dh.old_deadline, dh.new_deadline, mappedChanger, dh.changer_name, dh.reason, dh.created_at])
          });
          dlById.set(Number(dh.id), naturalKey);
        }
        dlKeys.add(naturalKey);
        stats.deadline_history.migrated++;
      } catch (err) {
        stats.deadline_history.failed++;
        console.error(`[deadline_history] Failed ID ${dh.id}:`, err.message);
      }
    }

    // 7. Citizen Reviews
    const localReviews = await readAllLocal(localDb, 'SELECT * FROM citizen_reviews ORDER BY id ASC');
    initStat('citizen_reviews', localReviews.length);
    const existingRevRes = await target.execute('SELECT id, complaint_id FROM citizen_reviews');
    const revIds = new Set(existingRevRes.rows.map((r) => Number(r.id)));
    const revCompIds = new Set(existingRevRes.rows.map((r) => Number(r.complaint_id)));

    for (const r of localReviews) {
      try {
        const mappedCid = mapComp(r.complaint_id);
        if (revCompIds.has(Number(mappedCid))) {
          stats.citizen_reviews.skipped++;
          continue;
        }
        const mappedCit = mapUser(r.citizen_id);
        const mappedWkr = mapUser(r.worker_id);
        if (revIds.has(Number(r.id))) {
          await target.execute({
            sql: 'INSERT INTO citizen_reviews (complaint_id, citizen_id, worker_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([mappedCid, mappedCit, mappedWkr, r.rating, r.comment, r.created_at])
          });
        } else {
          await target.execute({
            sql: 'INSERT INTO citizen_reviews (id, complaint_id, citizen_id, worker_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([r.id, mappedCid, mappedCit, mappedWkr, r.rating, r.comment, r.created_at])
          });
          revIds.add(Number(r.id));
        }
        revCompIds.add(Number(mappedCid));
        stats.citizen_reviews.migrated++;
      } catch (err) {
        stats.citizen_reviews.failed++;
        console.error(`[citizen_reviews] Failed ID ${r.id}:`, err.message);
      }
    }

    // 8. Worker Feedback
    const localWf = await readAllLocal(localDb, 'SELECT * FROM worker_feedback ORDER BY id ASC');
    initStat('worker_feedback', localWf.length);
    const existingWfRes = await target.execute('SELECT id, complaint_id, worker_id, citizen_id FROM worker_feedback');
    const wfIds = new Set(existingWfRes.rows.map((r) => Number(r.id)));
    const wfKeys = new Set(existingWfRes.rows.map((r) => `${r.complaint_id}|${r.worker_id}|${r.citizen_id}`));

    for (const wf of localWf) {
      try {
        const mappedCid = mapComp(wf.complaint_id);
        const mappedWkr = mapUser(wf.worker_id);
        const mappedCit = mapUser(wf.citizen_id);
        const naturalKey = `${mappedCid}|${mappedWkr}|${mappedCit}`;
        if (wfKeys.has(naturalKey)) {
          stats.worker_feedback.skipped++;
          continue;
        }
        const mappedDept = mapDept(wf.department_id);
        if (wfIds.has(Number(wf.id))) {
          await target.execute({
            sql: `INSERT INTO worker_feedback (
              complaint_id, citizen_id, worker_id, department_id, overall_rating,
              behaviour_rating, response_time_rating, work_quality_rating, professionalism_rating,
              resolution_rating, comments, sentiment, photo_url, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: sanitizeArgs([
              mappedCid, mappedCit, mappedWkr, mappedDept, wf.overall_rating,
              wf.behaviour_rating, wf.response_time_rating, wf.work_quality_rating, wf.professionalism_rating,
              wf.resolution_rating, wf.comments, wf.sentiment, wf.photo_url, wf.created_at, wf.updated_at
            ])
          });
        } else {
          await target.execute({
            sql: `INSERT INTO worker_feedback (
              id, complaint_id, citizen_id, worker_id, department_id, overall_rating,
              behaviour_rating, response_time_rating, work_quality_rating, professionalism_rating,
              resolution_rating, comments, sentiment, photo_url, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: sanitizeArgs([
              wf.id, mappedCid, mappedCit, mappedWkr, mappedDept, wf.overall_rating,
              wf.behaviour_rating, wf.response_time_rating, wf.work_quality_rating, wf.professionalism_rating,
              wf.resolution_rating, wf.comments, wf.sentiment, wf.photo_url, wf.created_at, wf.updated_at
            ])
          });
          wfIds.add(Number(wf.id));
        }
        wfKeys.add(naturalKey);
        stats.worker_feedback.migrated++;
      } catch (err) {
        stats.worker_feedback.failed++;
        console.error(`[worker_feedback] Failed ID ${wf.id}:`, err.message);
      }
    }

    // 9. Notifications
    const localNotifs = await readAllLocal(localDb, 'SELECT * FROM notifications ORDER BY id ASC');
    initStat('notifications', localNotifs.length);
    const existingNotifRes = await target.execute('SELECT id, user_id, title, message, created_at FROM notifications');
    const notifById = new Map(existingNotifRes.rows.map((r) => [Number(r.id), `${r.user_id}|${r.title}|${r.message}|${r.created_at}`]));
    const notifKeys = new Set(existingNotifRes.rows.map((r) => `${r.user_id}|${r.title}|${r.message}|${r.created_at}`));

    for (const n of localNotifs) {
      try {
        const mappedUid = mapUser(n.user_id);
        const naturalKey = `${mappedUid}|${n.title}|${n.message}|${n.created_at}`;
        if (notifById.get(Number(n.id)) === naturalKey || (notifById.has(Number(n.id)) && notifKeys.has(naturalKey))) {
          stats.notifications.skipped++;
          continue;
        }
        const mappedCid = mapComp(n.complaint_id);
        if (notifById.has(Number(n.id))) {
          const ins = await target.execute({
            sql: 'INSERT INTO notifications (user_id, title, message, type, complaint_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([mappedUid, n.title, n.message, n.type || 'INFO', mappedCid, n.is_read ?? 0, n.created_at])
          });
          notifById.set(Number(ins.lastInsertRowid), naturalKey);
        } else {
          await target.execute({
            sql: 'INSERT INTO notifications (id, user_id, title, message, type, complaint_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([n.id, mappedUid, n.title, n.message, n.type || 'INFO', mappedCid, n.is_read ?? 0, n.created_at])
          });
          notifById.set(Number(n.id), naturalKey);
        }
        notifKeys.add(naturalKey);
        stats.notifications.migrated++;
      } catch (err) {
        stats.notifications.failed++;
        console.error(`[notifications] Failed ID ${n.id}:`, err.message);
      }
    }

    // 10. Audit Logs
    const localAudits = await readAllLocal(localDb, 'SELECT * FROM audit_logs ORDER BY id ASC');
    initStat('audit_logs', localAudits.length);
    const existingAuditRes = await target.execute('SELECT id, action, details, created_at FROM audit_logs');
    const auditById = new Map(existingAuditRes.rows.map((r) => [Number(r.id), `${r.action}|${r.details}|${r.created_at}`]));
    const auditKeys = new Set(existingAuditRes.rows.map((r) => `${r.action}|${r.details}|${r.created_at}`));

    for (const a of localAudits) {
      try {
        const naturalKey = `${a.action}|${a.details}|${a.created_at}`;
        if (auditById.get(Number(a.id)) === naturalKey || (auditById.has(Number(a.id)) && auditKeys.has(naturalKey))) {
          stats.audit_logs.skipped++;
          continue;
        }
        const mappedUid = mapUser(a.user_id);
        if (auditById.has(Number(a.id))) {
          const ins = await target.execute({
            sql: 'INSERT INTO audit_logs (user_id, user_name, user_role, action, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([mappedUid, a.user_name, a.user_role, a.action, a.details, a.ip_address, a.created_at])
          });
          auditById.set(Number(ins.lastInsertRowid), naturalKey);
        } else {
          await target.execute({
            sql: 'INSERT INTO audit_logs (id, user_id, user_name, user_role, action, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([a.id, mappedUid, a.user_name, a.user_role, a.action, a.details, a.ip_address, a.created_at])
          });
          auditById.set(Number(a.id), naturalKey);
        }
        auditKeys.add(naturalKey);
        stats.audit_logs.migrated++;
      } catch (err) {
        stats.audit_logs.failed++;
        console.error(`[audit_logs] Failed ID ${a.id}:`, err.message);
      }
    }

    // 11. Password Resets
    const localResets = await readAllLocal(localDb, 'SELECT * FROM password_resets ORDER BY id ASC');
    initStat('password_resets', localResets.length);
    const existingResetRes = await target.execute('SELECT id, token FROM password_resets');
    const resetIds = new Set(existingResetRes.rows.map((r) => Number(r.id)));
    const resetTokens = new Set(existingResetRes.rows.map((r) => String(r.token)));

    for (const pr of localResets) {
      try {
        if (resetTokens.has(String(pr.token))) {
          stats.password_resets.skipped++;
          continue;
        }
        const mappedUid = mapUser(pr.user_id);
        if (resetIds.has(Number(pr.id))) {
          await target.execute({
            sql: 'INSERT INTO password_resets (user_id, token, expires_at, used, created_at) VALUES (?, ?, ?, ?, ?)',
            args: sanitizeArgs([mappedUid, pr.token, pr.expires_at, pr.used ?? 0, pr.created_at])
          });
        } else {
          await target.execute({
            sql: 'INSERT INTO password_resets (id, user_id, token, expires_at, used, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            args: sanitizeArgs([pr.id, mappedUid, pr.token, pr.expires_at, pr.used ?? 0, pr.created_at])
          });
          resetIds.add(Number(pr.id));
        }
        resetTokens.add(String(pr.token));
        stats.password_resets.migrated++;
      } catch (err) {
        stats.password_resets.failed++;
        console.error(`[password_resets] Failed ID ${pr.id}:`, err.message);
      }
    }

    // 12. System Settings
    const localSettings = await readAllLocal(localDb, 'SELECT * FROM system_settings');
    initStat('system_settings', localSettings.length);
    const existingSettingsRes = await target.execute('SELECT key FROM system_settings');
    const existingKeys = new Set(existingSettingsRes.rows.map((r) => String(r.key)));

    for (const s of localSettings) {
      try {
        if (existingKeys.has(String(s.key))) {
          stats.system_settings.skipped++;
          continue;
        }
        await target.execute({
          sql: 'INSERT INTO system_settings (key, value, description, updated_at) VALUES (?, ?, ?, ?)',
          args: sanitizeArgs([s.key, s.value, s.description, s.updated_at])
        });
        existingKeys.add(String(s.key));
        stats.system_settings.migrated++;
      } catch (err) {
        stats.system_settings.failed++;
        console.error(`[system_settings] Failed key ${s.key}:`, err.message);
      }
    }

    // Mark bootstrap flag idempotently so Vercel cold starts stay fast without overwriting existing keys
    await target.execute(
      `INSERT OR IGNORE INTO system_settings (key, value, description, updated_at)
       VALUES ('bootstrap_v2_complete', '1', 'Schema and accounts synced from local DB', CURRENT_TIMESTAMP)`
    );

    // 13. Uploaded Images (from backend/uploads/ into uploaded_files BLOB table)
    const uploadFiles = fs.existsSync(localUploadsDir)
      ? fs.readdirSync(localUploadsDir).filter((f) => {
          const ext = path.extname(f).toLowerCase();
          return Object.prototype.hasOwnProperty.call(MIME_BY_EXT, ext) &&
            fs.statSync(path.join(localUploadsDir, f)).isFile();
        })
      : [];
    initStat('uploaded_files', uploadFiles.length);
    const existingUploadsRes = await target.execute('SELECT filename FROM uploaded_files');
    const existingUploadNames = new Set(existingUploadsRes.rows.map((r) => String(r.filename)));

    for (const filename of uploadFiles) {
      try {
        if (existingUploadNames.has(filename)) {
          stats.uploaded_files.skipped++;
          continue;
        }
        const filePath = path.join(localUploadsDir, filename);
        const bytes = fs.readFileSync(filePath);
        const mimeType = MIME_BY_EXT[path.extname(filename).toLowerCase()] || 'application/octet-stream';
        await target.execute({
          sql: 'INSERT OR IGNORE INTO uploaded_files (filename, mime_type, data, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
          args: [filename, mimeType, bytes]
        });
        existingUploadNames.add(filename);
        stats.uploaded_files.migrated++;
      } catch (err) {
        stats.uploaded_files.failed++;
        console.error(`[uploaded_files] Failed ${filename}:`, err.message);
      }
    }

    console.log('\n=== CivicFix Local SQLite -> Turso Migration Report ===');
    console.table(stats);

    const totals = Object.values(stats).reduce(
      (acc, cur) => ({
        source: acc.source + cur.source,
        migrated: acc.migrated + cur.migrated,
        skipped: acc.skipped + cur.skipped,
        failed: acc.failed + cur.failed
      }),
      { source: 0, migrated: 0, skipped: 0, failed: 0 }
    );
    console.log('Totals:', totals);
    if (totals.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    localDb.close();
  }
}

runMigration().catch((err) => {
  console.error('Migration aborted with error:', err.message);
  process.exit(1);
});
