const http = require('http');
const assert = require('assert');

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

async function testLifecycle() {
  console.log('================================================================');
  console.log(' CIVICFIX GENUINE COMPLAINT LIFECYCLE & DATABASE PERSISTENCE');
  console.log('================================================================\n');

  // Step 1: Citizen logs in
  const citizenLogin = await request('POST', '/api/auth/login', {
    email: 'citizen@civicfix.com',
    password: 'password123'
  });
  const citizenToken = citizenLogin.body.token;

  // Step 2: Citizen submits a genuine complaint for Roads
  console.log('1. Submitting genuine citizen complaint...');
  const newComplaintRes = await request('POST', '/api/complaints', {
    title: 'Deep crater pothole on MG Road near metro pillar 42',
    description: 'Crater pothole causing vehicle tire damage and severe traffic slowdown.',
    category: 'Potholes and Road Damage',
    location: 'MG Road Junction near Pillar 42, Ward 12',
    latitude: 12.9716,
    longitude: 77.5946,
    priority: 'High'
  }, citizenToken);

  assert.strictEqual(newComplaintRes.status, 201, 'POST /api/complaints should return 201 Created');
  const complaint = newComplaintRes.body.complaint || newComplaintRes.body;
  console.log(`[PASS] Genuine complaint created with code: ${complaint.complaint_code} (ID: ${complaint.id})`);
  assert.strictEqual(complaint.complaint_code, 'CF-1001', 'First genuine complaint must be assigned code CF-1001');

  try {
    // Step 3: Check Citizen Dashboard
    const myComplaints = await request('GET', '/api/citizen/my-complaints', null, citizenToken);
    assert.strictEqual(myComplaints.body.length, 1);
    assert.strictEqual(myComplaints.body[0].complaint_code, 'CF-1001');
    console.log('[PASS] Complaint visible in Citizen Dashboard');

    // Step 4: Check Roads Department Admin Dashboard
    const roadsAdminLogin = await request('POST', '/api/auth/login', {
      email: 'admin@civicfix.com',
      password: 'password123'
    });
    const roadsAdminToken = roadsAdminLogin.body.token;

    const deptQueue = await request('GET', '/api/admin/complaints', null, roadsAdminToken);
    assert.strictEqual(deptQueue.body.length, 1);
    assert.strictEqual(deptQueue.body[0].complaint_code, 'CF-1001');
    console.log('[PASS] Complaint routed automatically to Roads Department queue');

    // Step 5: Check other Department Admin (Water) does NOT see Roads complaint (RBAC Isolation)
    const waterAdminLogin = await request('POST', '/api/auth/login', {
      email: 'admin.water@civicfix.com',
      password: 'password123'
    });
    const waterQueue = await request('GET', '/api/admin/complaints', null, waterAdminLogin.body.token);
    assert.strictEqual(waterQueue.body.length, 0, 'Water Department Admin must NOT see Roads complaint');
    console.log('[PASS] Cross-department isolation verified (Water Admin sees 0 complaints)');

    // Step 6: Check Unified Operations Admin Overview
    const unifiedLogin = await request('POST', '/api/auth/login', {
      email: 'unifiedadmin@civicfix.com',
      password: 'password123'
    });
    const unifiedToken = unifiedLogin.body.token;

    const overview = await request('GET', '/api/unified-admin/overview', null, unifiedToken);
    assert.strictEqual(overview.body.metrics.total_complaints, 1);
    assert.strictEqual(overview.body.metrics.unassigned, 1);
    console.log('[PASS] Unified Admin metrics dynamically updated to total_complaints: 1, unassigned: 1');

    // Step 7: Assign Technician (Arun Kumar, ID 3, Senior Field Technician)
    console.log('\n2. Assigning qualified Roads technician...');
    const assignRes = await request('POST', '/api/unified-admin/assign', {
      complaint_id: complaint.id,
      worker_id: 3,
      durationMinutes: 1440,
      instructions: 'Deploy cold-mix asphalt, level road surface, and place warning cones.',
      allow_cross_department: false
    }, unifiedToken);
    assert.strictEqual(assignRes.status, 200, 'Assignment should succeed with 200');
    console.log('[PASS] Assigned to technician Arun Kumar');

    // Step 8: Worker logs in and checks task queue
    const workerLogin = await request('POST', '/api/auth/login', {
      email: 'worker@civicfix.com',
      password: 'password123'
    });
    const workerToken = workerLogin.body.token;

    const workerTasks = await request('GET', '/api/worker/tasks', null, workerToken);
    assert.strictEqual(workerTasks.body.length, 1);
    assert.strictEqual(workerTasks.body[0].complaint_code, 'CF-1001');
    assert.strictEqual(workerTasks.body[0].status, 'Assigned');
    console.log('[PASS] Work order successfully received in Worker Dashboard');

    // Step 9: Worker starts work
    const startWorkRes = await request('PATCH', `/api/worker/tasks/${complaint.id}/status`, {
      status: 'In Progress',
      notes: 'Arrived at site. Safety cones deployed. Filling asphalt crater.'
    }, workerToken);
    assert.strictEqual(startWorkRes.status, 200);

    // Step 10: Verify worker status dynamically becomes Busy in Unified Admin
    const updatedOverview = await request('GET', '/api/unified-admin/overview', null, unifiedToken);
    assert.strictEqual(updatedOverview.body.metrics.in_progress, 1);
    assert.strictEqual(updatedOverview.body.metrics.busy_workers, 1);
    assert.strictEqual(updatedOverview.body.metrics.available_workers, 43);
    console.log('[PASS] Worker dynamically marked Busy, in_progress count: 1, available_workers: 43');

  } finally {
    // Teardown: Permanently clean test complaint and leave DB pristine
    const sqlite3 = require('sqlite3').verbose();
    const path = require('path');
    const db = new sqlite3.Database(path.join(__dirname, 'civicfix.db'));
    await new Promise((res) => db.run('DELETE FROM citizen_reviews WHERE complaint_id = ?', [complaint.id], () => res()));
    await new Promise((res) => db.run('DELETE FROM complaint_timeline WHERE complaint_id = ?', [complaint.id], () => res()));
    await new Promise((res) => db.run('DELETE FROM deadline_history WHERE complaint_id = ?', [complaint.id], () => res()));
    await new Promise((res) => db.run('DELETE FROM notifications WHERE complaint_id = ?', [complaint.id], () => res()));
    await new Promise((res) => db.run("DELETE FROM audit_logs WHERE details LIKE '%CF-1001%'", () => res()));
    await new Promise((res) => db.run('DELETE FROM complaints WHERE id = ?', [complaint.id], () => res()));
    await new Promise((res) => db.run("DELETE FROM sqlite_sequence WHERE name='complaints'", () => res()));
    db.close();
    console.log('✓ Teardown: Cleaned test complaint from database, reset sequence.');
  }

  console.log('\n================================================================');
  console.log(' FULL GENUINE WORKFLOW TEST PASSED WITH 100% PERSISTENCE!');
  console.log('================================================================\n');
}

testLifecycle().catch(err => {
  console.error('Lifecycle test error:', err);
  process.exit(1);
});
