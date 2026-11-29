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

async function verifyAllRoles() {
  console.log('================================================================');
  console.log(' CIVICFIX ALL-ROLES CLEAN STATE & EMPTY RESULT VERIFICATION');
  console.log('================================================================\n');

  // 1. Citizen Login
  console.log('--- 1. CITIZEN ROLE TEST ---');
  const citizenLogin = await request('POST', '/api/auth/login', {
    email: 'citizen@civicfix.com',
    password: 'password123'
  });
  assert.strictEqual(citizenLogin.status, 200);
  const citizenToken = citizenLogin.body.token;

  const citizenComplaints = await request('GET', '/api/citizen/my-complaints', null, citizenToken);
  assert.strictEqual(citizenComplaints.status, 200);
  assert.strictEqual(citizenComplaints.body.length, 0, 'Citizen complaints array must be strictly empty (0 records)');
  console.log('[PASS] Citizen has 0 complaints. Ready to display clean empty state with "+ Report New Issue"');

  // 2. Department Admin Login (Water Supply)
  console.log('\n--- 2. DEPARTMENT ADMIN ROLE TEST (Water Supply) ---');
  const deptLogin = await request('POST', '/api/auth/login', {
    email: 'admin.water@civicfix.com',
    password: 'password123'
  });
  assert.strictEqual(deptLogin.status, 200);
  const deptToken = deptLogin.body.token;

  const deptComplaints = await request('GET', '/api/admin/complaints', null, deptToken);
  assert.strictEqual(deptComplaints.status, 200);
  assert.strictEqual(deptComplaints.body.length, 0, 'Dept Admin complaints array must be strictly empty (0 records)');
  console.log('[PASS] Dept Admin has 0 complaints. Ready to display clean empty state message');

  // 3. Worker Login (Water Supply Field Technician)
  console.log('\n--- 3. FIELD WORKER ROLE TEST ---');
  const workerLogin = await request('POST', '/api/auth/login', {
    email: 'worker.water@civicfix.com',
    password: 'password123'
  });
  assert.strictEqual(workerLogin.status, 200);
  const workerToken = workerLogin.body.token;

  const workerTasks = await request('GET', '/api/worker/tasks', null, workerToken);
  assert.strictEqual(workerTasks.status, 200);
  assert.strictEqual(workerTasks.body.length, 0, 'Worker tasks array must be strictly empty (0 records)');
  console.log('[PASS] Worker has 0 dispatched work orders. Ready to display clean empty state message');

  // 4. Unified Operations Admin
  console.log('\n--- 4. UNIFIED OPERATIONS ADMIN ROLE TEST ---');
  const unifiedLogin = await request('POST', '/api/auth/login', {
    email: 'unifiedadmin@civicfix.com',
    password: 'password123'
  });
  assert.strictEqual(unifiedLogin.status, 200);
  const unifiedToken = unifiedLogin.body.token;

  const overview = await request('GET', '/api/unified-admin/overview', null, unifiedToken);
  assert.strictEqual(overview.status, 200);
  const m = overview.body.metrics;
  console.log('Live Unified Admin Metrics from Database:', m);
  assert.strictEqual(m.total_complaints, 0, 'total_complaints must be 0');
  assert.strictEqual(m.unassigned, 0, 'unassigned must be 0');
  assert.strictEqual(m.assigned, 0, 'assigned must be 0');
  assert.strictEqual(m.in_progress, 0, 'in_progress must be 0');
  assert.strictEqual(m.awaiting_verification, 0, 'awaiting_verification must be 0');
  assert.strictEqual(m.resolved, 0, 'resolved must be 0');
  assert.strictEqual(m.overdue, 0, 'overdue must be 0');
  assert.strictEqual(m.busy_workers, 0, 'busy_workers must be 0');
  assert.strictEqual(m.total_workers, 50, 'total_workers must be genuine 50');
  assert.strictEqual(overview.body.departments.length, 10, '10 municipal departments must be returned');

  const unifiedComplaints = await request('GET', '/api/unified-admin/complaints', null, unifiedToken);
  assert.strictEqual(unifiedComplaints.status, 200);
  assert.strictEqual(unifiedComplaints.body.length, 0, 'Unified complaints list must be strictly empty (0 records)');
  console.log('[PASS] Unified Admin metrics correctly show 0 complaints and genuine workforce availability (50 total, 0 busy)');

  // 5. Super Admin Overview
  console.log('\n--- 5. SUPER ADMIN ROLE TEST ---');
  const superLogin = await request('POST', '/api/auth/login', {
    email: 'superadmin@civicfix.com',
    password: 'password123'
  });
  assert.strictEqual(superLogin.status, 200);
  const superToken = superLogin.body.token;

  const superOverview = await request('GET', '/api/superadmin/overview', null, superToken);
  assert.strictEqual(superOverview.status, 200);
  assert.strictEqual(superOverview.body.metrics.total_complaints, 0, 'Super admin total_complaints must be 0');
  console.log('[PASS] Super Admin correctly reflects 0 complaints across municipal system');

  console.log('\n================================================================');
  console.log(' ALL 5 ROLES TESTED & VERIFIED: 100% CLEAN PERSISTENT STATE');
  console.log('================================================================\n');
}

verifyAllRoles().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
