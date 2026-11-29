const http = require('http');
const assert = require('assert');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'civicfix.db');
const db = new sqlite3.Database(dbPath);

const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});
const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
});
const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) { err ? reject(err) : resolve(this); });
});

const request = (method, path, body = null, token = null) => {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: 'localhost',
      port: 5000,
      path,
      method,
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : {} });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
};

async function runTests() {
  console.log('===============================================================');
  console.log(' CIVICFIX TECHNICIAN DROPDOWN & ASSIGNMENT VALIDATION SUITE');
  console.log('===============================================================');

  let passed = 0;
  let failed = 0;

  const test = (desc, fn) => {
    return fn()
      .then(() => {
        console.log(`  [PASS] ${desc}`);
        passed++;
      })
      .catch((err) => {
        console.error(`  [FAIL] ${desc}: ${err.message}`);
        failed++;
      });
  };

  // 1. Authenticate Unified Admin
  const adminRes = await request('POST', '/api/auth/demo-login/unified-admin');
  assert.strictEqual(adminRes.status, 200, 'Unified Admin login should return 200');
  const adminToken = adminRes.body.token;

  // 2. Authenticate Citizen
  const citizenRes = await request('POST', '/api/auth/demo-login/citizen');
  assert.strictEqual(citizenRes.status, 200, 'Citizen login should return 200');
  const citizenToken = citizenRes.body.token;

  // Insert isolated ephemeral test complaint
  await dbRun(`DELETE FROM complaints WHERE id = 1`);
  await dbRun(`INSERT INTO complaints (id, complaint_code, citizen_id, title, category, department_id, location, status)
               VALUES (1, 'CF-1001', 1, 'Water pipeline leakage on 5th Main Road', 'Water Leakage', 2, '5th Main Road, Indiranagar', 'Submitted')`);

  try {

  console.log('\nTEST 1: Eligible Technicians API & Department Roster Query');
  await test('GET /api/unified-admin/complaints/CF-1001/eligible-technicians returns 200 with real DB counts', async () => {
    const res = await request('GET', '/api/unified-admin/complaints/CF-1001/eligible-technicians', null, adminToken);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.complaint_code, 'CF-1001');
    assert.strictEqual(res.body.department_id, 2);
    assert.strictEqual(res.body.department_name, 'Water Supply & Reservoirs');
    assert.strictEqual(res.body.registered_in_dept, 5, 'Must report exactly 5 registered technicians in Dept 2');
    assert.strictEqual(res.body.total_citywide_registered, 50, 'Must report 50 citywide technicians');
    
    const sameDeptTechs = res.body.technicians.filter(t => t.is_same_dept);
    assert.strictEqual(sameDeptTechs.length, 5, 'Exactly 5 technicians flagged as is_same_dept');
    
    // Check meaningful information is attached
    const t0 = sameDeptTechs[0];
    assert.ok(t0.name, 'Technician name present');
    assert.ok(t0.worker_code, 'Worker code present');
    assert.ok(t0.calculated_availability, 'Calculated availability present');
    assert.ok(t0.workload_display, 'Workload display present');
    assert.ok(t0.department_name, 'Department name present');
  });

  console.log('\nTEST 2: Security & Authorization Protection');
  await test('Unauthenticated request to eligible-technicians is rejected with 401', async () => {
    const res = await request('GET', '/api/unified-admin/complaints/CF-1001/eligible-technicians');
    assert.strictEqual(res.status, 401);
  });

  await test('Unauthorized role (Citizen) to eligible-technicians is rejected with 403', async () => {
    const res = await request('GET', '/api/unified-admin/complaints/CF-1001/eligible-technicians', null, citizenToken);
    assert.strictEqual(res.status, 403);
  });

  console.log('\nTEST 3: Cross-Department Assignment Restriction');
  // Technician ID 3 is Arun Kumar (Roads & Highways, Department 1)
  await test('Assigning technician from different department without authorization is rejected with 400', async () => {
    const res = await request('POST', '/api/unified-admin/assign', {
      complaint_id: 1, // CF-1001 (Dept 2)
      worker_id: 3,    // Dept 1
      durationMinutes: 1440,
      instructions: 'Urgent assistance',
      allow_cross_department: false
    }, adminToken);

    assert.strictEqual(res.status, 400);
    assert.ok(res.body.error.includes('Cross-department assignment rejected'));
    assert.ok(res.body.error.includes('Authorize Cross-Department Assignment'));
  });

  console.log('\nTEST 4: Cross-Department Assignment Authorized & Audited');
  await test('Assigning technician from different department with authorization succeeds and records audit', async () => {
    const res = await request('POST', '/api/unified-admin/assign', {
      complaint_id: 1, // CF-1001
      worker_id: 3,    // Arun Kumar (Dept 1)
      durationMinutes: 1440,
      instructions: 'Cross-dept assistance approved by Director',
      allow_cross_department: true,
      cross_department_reason: 'Water sector team on emergency site'
    }, adminToken);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.is_cross_dept, true);

    // Verify DB
    const comp = await dbGet('SELECT * FROM complaints WHERE id = 1');
    assert.strictEqual(comp.assigned_worker_id, 3);
    assert.strictEqual(comp.status, 'Assigned');

    // Verify timeline
    const timeline = await dbAll('SELECT * FROM complaint_timeline WHERE complaint_id = 1 ORDER BY id DESC LIMIT 1');
    assert.ok(timeline[0].notes.includes('Cross-Department Override'));
    assert.ok(timeline[0].notes.includes('Water sector team on emergency site'));

    // Verify audit log
    const audit = await dbAll('SELECT * FROM audit_logs WHERE action = "CROSS_DEPT_ASSIGN_WORKER" ORDER BY id DESC LIMIT 1');
    assert.ok(audit.length > 0, 'Audit record exists');
    assert.ok(audit[0].details.includes('Arun Kumar'));
  });

  console.log('\nTEST 5: Same-Department Assignment & Transaction Integrity');
  // Technician ID 17 is Gopal Krishna (Water Supply & Reservoirs, Dept 2)
  await test('Assigning technician in same department succeeds without cross-dept override', async () => {
    const res = await request('POST', '/api/unified-admin/assign', {
      complaint_id: 1, // CF-1001
      worker_id: 17,   // Gopal Krishna (Dept 2)
      durationMinutes: 2880,
      instructions: 'Repair underground pipe joint at Anna Nagar',
      allow_cross_department: false
    }, adminToken);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.worker_id, 17);
    assert.strictEqual(res.body.is_cross_dept, false);
    assert.ok(res.body.formatted_deadline.includes('IST'), 'Deadline must be formatted with IST');

    // Verify DB persistence
    const comp = await dbGet('SELECT * FROM complaints WHERE id = 1');
    assert.strictEqual(comp.assigned_worker_id, 17);
    assert.strictEqual(comp.status, 'Assigned');
    assert.ok(comp.deadline, 'Deadline timestamp is set');

    // Verify notification sent to worker 17
    const notif = await dbAll('SELECT * FROM notifications WHERE user_id = 17 AND complaint_id = 1 ORDER BY id DESC LIMIT 1');
    assert.strictEqual(notif.length, 1);
    assert.ok(notif[0].message.includes('Task CF-1001'));
  });

  console.log('\nTEST 6: Inactive / Invalid Worker Validation');
  await test('Attempting to assign non-existent worker is rejected with 400', async () => {
    const res = await request('POST', '/api/unified-admin/assign', {
      complaint_id: 1,
      worker_id: 99999,
      durationMinutes: 1440
    }, adminToken);
    assert.strictEqual(res.status, 400);
    assert.ok(res.body.error.includes('not a valid field technician'));
  });

  await test('Attempting to assign non-worker user (e.g. Citizen ID 1) is rejected with 400', async () => {
    const res = await request('POST', '/api/unified-admin/assign', {
      complaint_id: 1,
      worker_id: 1, // Priya Sharma (Citizen)
      durationMinutes: 1440
    }, adminToken);
    assert.strictEqual(res.status, 400);
    assert.ok(res.body.error.includes('not a valid field technician'));
  });

  } finally {
    // Teardown: Remove test complaint & reset sequence
    await dbRun('DELETE FROM citizen_reviews WHERE complaint_id = 1');
    await dbRun('DELETE FROM complaint_timeline WHERE complaint_id = 1');
    await dbRun('DELETE FROM deadline_history WHERE complaint_id = 1');
    await dbRun('DELETE FROM notifications WHERE complaint_id = 1');
    await dbRun("DELETE FROM audit_logs WHERE details LIKE '%CF-1001%'");
    await dbRun('DELETE FROM complaints WHERE id = 1');
    await dbRun("DELETE FROM sqlite_sequence WHERE name='complaints'");
  }

  console.log('\n===============================================================');
  console.log(` SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('===============================================================');

  db.close();
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Test runner error:', err);
  process.exit(1);
});
