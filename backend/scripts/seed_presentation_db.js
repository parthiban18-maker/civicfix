const sqlite3 = require('sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const assert = require('assert');

const PRESENTATION_DB_PATH = path.join(__dirname, '..', 'civicfix_presentation.db');
const ORIGINAL_DB_PATH = path.join(__dirname, '..', 'civicfix.db');
const EXPECTED_ORIGINAL_HASH = '88720C48B36AA1973818A508670B8E10647AA8F8CE2DEA4643662345F3FA19BF';

const sha256 = (p) => {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(p));
  return h.digest('hex').toUpperCase();
};

const openDb = (file) => new Promise((resolve, reject) => {
  const conn = new sqlite3.Database(file, (err) => {
    if (err) return reject(err);
    conn.run('PRAGMA foreign_keys = ON;', (e) => e ? reject(e) : resolve(conn));
  });
});
const run = (conn, sql, params = []) => new Promise((res, rej) => {
  conn.run(sql, params, function (err) { err ? rej(err) : res(this); });
});
const get = (conn, sql, params = []) => new Promise((res, rej) => {
  conn.get(sql, params, (err, row) => err ? rej(err) : res(row));
});
const close = (conn) => new Promise((res) => (!conn ? res() : conn.close(() => res())));

(async () => {
  assert.strictEqual(sha256(ORIGINAL_DB_PATH), EXPECTED_ORIGINAL_HASH, 'Original DB changed!');

  const db = await openDb(PRESENTATION_DB_PATH);
  console.log('Opened presentation DB:', PRESENTATION_DB_PATH);

  // 1. Remove CF-1001 (id 3), CF-1002 (id 4), CF-1003 (id 13) and associated records
  await run(db, 'DELETE FROM notifications WHERE complaint_id IN (3, 4, 13)');
  await run(db, 'DELETE FROM complaint_timeline WHERE complaint_id IN (3, 4, 13)');
  await run(db, 'DELETE FROM complaints WHERE id IN (3, 4, 13)');
  console.log('Removed complaints CF-1001, CF-1002, CF-1003 from presentation DB.');

  // 2. Insert CF-2001 (Resolved & Verified)
  const r1 = await run(
    db,
    `INSERT INTO complaints (
      complaint_code, citizen_id, department_id, assigned_worker_id, title, description, category,
      location, latitude, longitude, priority, risk_level, status, photo_url, proof_url, proof_notes,
      deadline, deadline_set_by, deadline_set_at, completion_submitted_at, verified_at, verified_by,
      verification_notes, created_at, updated_at
    ) VALUES (
      'CF-2001', 64, 1, 3, 'Severe Road Sinkhole on Main Street',
      'Deep asphalt crater blocking inner bus transit corridor outside metro pillar 42.',
      'Potholes and Road Damage', 'Main Boulevard, Pillar 42, Ward 14', 12.9716, 77.5946,
      'High', 'High', 'Resolved', '/uploads/1793125057348-cat_pothole.jpg', '/uploads/1793330770527-water_proofing_8.jpeg',
      'Excavated, reinforced with gravel base and hot-mix asphalt resurfacing completed.',
      datetime('now', '-24 hours'), 2, datetime('now', '-36 hours'), datetime('now', '-6 hours'),
      datetime('now', '-2 hours'), 2, 'Verified on site. Asphalt compacted and line markings restored.',
      datetime('now', '-48 hours'), datetime('now', '-2 hours')
    )`
  );
  const c1Id = r1.lastID;

  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Submitted', 'COMPLAINT_REGISTERED', 64, 'parth', 'CITIZEN', 'Incident reported with location and initial photo.', datetime('now', '-48 hours'))`, [c1Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Under Review', 'COMPLAINT_VALIDATED', 2, 'Rajesh Varma (Roads Dept Admin)', 'DEPT_ADMIN', 'Parameters validated; 24h SLA response target attached.', datetime('now', '-36 hours'))`, [c1Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Assigned', 'WORKER_ASSIGNED', 2, 'Rajesh Varma (Roads Dept Admin)', 'DEPT_ADMIN', 'Dispatched to Senior Field Technician Arun Kumar (RDS-W01).', datetime('now', '-36 hours'))`, [c1Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'In Progress', 'TASK_COMMENCED', 3, 'Arun Kumar (Senior Field Technician)', 'WORKER', 'Heavy roller and asphalt crew mobilized on site.', datetime('now', '-18 hours'))`, [c1Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Awaiting Verification', 'EVIDENCE_SUBMITTED', 3, 'Arun Kumar (Senior Field Technician)', 'WORKER', 'Repairs complete. Post-repair photo uploaded.', datetime('now', '-6 hours'))`, [c1Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Resolved', 'VERIFY_RESOLVED', 2, 'Rajesh Varma (Roads Dept Admin)', 'DEPT_ADMIN', 'Quality audit passed. Marked Resolved.', datetime('now', '-2 hours'))`, [c1Id]);

  await run(db, `INSERT INTO citizen_reviews (complaint_id, citizen_id, worker_id, rating, comment, created_at)
    VALUES (?, 64, 3, 5, 'Quick turnaround! Bus lane reopened before morning rush hour.', datetime('now', '-1 hour'))`, [c1Id]);

  // 3. Insert CF-2002 (In Progress, Street Lighting)
  const r2 = await run(
    db,
    `INSERT INTO complaints (
      complaint_code, citizen_id, department_id, assigned_worker_id, title, description, category,
      location, priority, risk_level, status, photo_url, deadline, deadline_set_by, deadline_set_at,
      created_at, updated_at
    ) VALUES (
      'CF-2002', 1, 4, 5, 'Street Light Pole Short-Circuit and Cable Sparking',
      'Exposed junction box at foot of street light pole causing visible sparking in light rain.',
      'Street Lighting', 'Cross Roads Market, Pole EL-88', 'Critical', 'Severe', 'In Progress',
      '/uploads/1793330355744-images.jpg', datetime('now', '+16 hours'), 10, datetime('now', '-4 hours'),
      datetime('now', '-8 hours'), datetime('now', '-2 hours')
    )`
  );
  const c2Id = r2.lastID;

  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Submitted', 'COMPLAINT_REGISTERED', 1, 'Priya Sharma (Citizen)', 'CITIZEN', 'Incident reported.', datetime('now', '-8 hours'))`, [c2Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Assigned', 'WORKER_ASSIGNED', 10, 'Manoj Das (Electrical & Lighting Admin)', 'DEPT_ADMIN', 'Dispatched to Suresh Raina (ELE-W01). Priority: Critical.', datetime('now', '-4 hours'))`, [c2Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'In Progress', 'TASK_COMMENCED', 5, 'Suresh Raina (Electrical Crew)', 'WORKER', 'Power isolated; crew re-wiring junction enclosure.', datetime('now', '-2 hours'))`, [c2Id]);

  // 4. Insert CF-2003 (Awaiting Verification, Water Supply)
  const r3 = await run(
    db,
    `INSERT INTO complaints (
      complaint_code, citizen_id, department_id, assigned_worker_id, title, description, category,
      location, priority, status, photo_url, proof_url, proof_notes, deadline, completion_submitted_at,
      created_at, updated_at
    ) VALUES (
      'CF-2003', 64, 2, 17, 'Water Main Valve Leakage and Low Pressure',
      'Main distribution line valve gasket leaking clean treated municipal water into storm gutter.',
      'Water Leakage', 'Sector 9 Water Works Enclosure', 'Medium', 'Awaiting Verification',
      '/uploads/1793331806809-images.jpg', '/uploads/1793339265171-images.jpg',
      'Replaced 150mm flange gasket, tightened mounting bolts, pressure restored to 3.2 bar.',
      datetime('now', '+20 hours'), datetime('now', '-40 minutes'),
      datetime('now', '-14 hours'), datetime('now', '-40 minutes')
    )`
  );
  const c3Id = r3.lastID;

  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Submitted', 'COMPLAINT_REGISTERED', 64, 'parth', 'CITIZEN', 'Incident reported.', datetime('now', '-14 hours'))`, [c3Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Assigned', 'WORKER_ASSIGNED', 8, 'Sunita Rao (Water Supply Admin)', 'DEPT_ADMIN', 'Assigned to Gopal Krishna (WAT-W01).', datetime('now', '-10 hours'))`, [c3Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'In Progress', 'TASK_COMMENCED', 17, 'Gopal Krishna (Water Supply Technician)', 'WORKER', 'Gasket replacement underway.', datetime('now', '-4 hours'))`, [c3Id]);
  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Awaiting Verification', 'EVIDENCE_SUBMITTED', 17, 'Gopal Krishna (Water Supply Technician)', 'WORKER', 'Flange repair completed. Awaiting admin inspection.', datetime('now', '-40 minutes'))`, [c3Id]);

  // 5. Insert CF-2004 (Submitted / Fresh, Sanitation)
  const r4 = await run(
    db,
    `INSERT INTO complaints (
      complaint_code, citizen_id, department_id, assigned_worker_id, title, description, category,
      location, priority, status, photo_url, created_at, updated_at
    ) VALUES (
      'CF-2004', 1, 3, null, 'Uncollected Commercial Waste Accumulation Near School Gate',
      'Overflowing commercial garbage bins blocking public footpath and school access gate.',
      'Garbage and Sanitation', 'Community School Gate 1, Ward 8', 'High', 'Submitted',
      '/uploads/1793330355744-images.jpg', datetime('now', '-30 minutes'), datetime('now', '-30 minutes')
    )`
  );
  const c4Id = r4.lastID;

  await run(db, `INSERT INTO complaint_timeline (complaint_id, status, action, actor_id, actor_name, actor_role, notes, created_at)
    VALUES (?, 'Submitted', 'COMPLAINT_REGISTERED', 1, 'Priya Sharma (Citizen)', 'CITIZEN', 'Complaint registered and routed to Waste Management & Sanitation.', datetime('now', '-30 minutes'))`, [c4Id]);

  // Notifications
  await run(db, `INSERT INTO notifications (user_id, title, message, type, complaint_id, is_read, created_at)
    VALUES (64, 'Issue Resolved & Verified', 'CF-2001 (Severe Road Sinkhole on Main Street) has been repaired and verified. Rate your experience.', 'SUCCESS', ?, 0, datetime('now', '-2 hours'))`, [c1Id]);
  await run(db, `INSERT INTO notifications (user_id, title, message, type, complaint_id, is_read, created_at)
    VALUES (8, 'Evidence Awaiting Signoff', 'Technician Gopal Krishna has completed work on CF-2003 (Water Main Valve Leakage). Inspect proof.', 'ALERT', ?, 0, datetime('now', '-40 minutes'))`, [c3Id]);
  await run(db, `INSERT INTO notifications (user_id, title, message, type, complaint_id, is_read, created_at)
    VALUES (9, 'New Issue Submitted', 'New complaint CF-2004 (Uncollected Commercial Waste) submitted for Waste Management & Sanitation.', 'ALERT', ?, 0, datetime('now', '-30 minutes'))`, [c4Id]);
  await run(db, `INSERT INTO notifications (user_id, title, message, type, complaint_id, is_read, created_at)
    VALUES (5, 'Task Dispatched', 'You have been dispatched to CF-2002 (Street Light Pole Short-Circuit). Priority: Critical.', 'ALERT', ?, 0, datetime('now', '-4 hours'))`, [c2Id]);

  const integ = await get(db, 'PRAGMA integrity_check');
  assert.strictEqual(integ.integrity_check, 'ok');

  const countRow = await get(db, 'SELECT COUNT(*) as c FROM complaints');
  assert.strictEqual(countRow.c, 4);

  const usersCount = await get(db, 'SELECT COUNT(*) as u FROM users');
  assert.strictEqual(usersCount.u, 64);

  await close(db);
  console.log('PRESENTATION_DB_PREPARED_SUCCESSFULLY. TOTAL_COMPLAINTS=4, TOTAL_USERS=64');
})().catch((err) => {
  console.error('[SEED_ERROR]', err);
  process.exit(1);
});
