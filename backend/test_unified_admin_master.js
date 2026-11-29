// CivicFix - End-to-End Master Test for Unified Admin, 10 Departments & Worker Availability
const http = require('http');

function request(options, postData) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, headers: res.headers, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, data: body });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runTests() {
  console.log('================================================================');
  console.log('   CIVICFIX MASTER VALIDATION SUITE: UNIFIED ADMIN & WORKFORCE   ');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // 1. Unified Admin Login
    console.log('--- TEST 1: Unified Admin Authentication ---');
    const loginRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: 'unifiedadmin@civicfix.com', password: 'password123' });

    assert(loginRes.status === 200, 'Unified Admin logs in with HTTP 200');
    assert(loginRes.data.user && loginRes.data.user.role === 'UNIFIED_ADMIN', 'User role is UNIFIED_ADMIN');
    const token = loginRes.data.token;
    assert(!!token, 'Auth JWT token returned for Unified Admin');

    const authHeaders = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };

    // 2. Overview Metrics & 10 Departments Matrix
    console.log('\n--- TEST 2: Unified Admin Overview & 10 Municipal Departments Matrix ---');
    const overviewRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/overview',
      method: 'GET',
      headers: authHeaders
    });

    assert(overviewRes.status === 200, 'GET /api/unified-admin/overview returns HTTP 200');
    const summary = overviewRes.data.metrics || overviewRes.data.summary;
    const departments = overviewRes.data.departments;

    assert(departments && departments.length === 10, `All 10 departments returned (received ${departments?.length})`);
    assert(summary && summary.total_workers === 50, `Total workforce is exactly 50 workers (received ${summary?.total_workers})`);

    // Verify Workforce Availability Reconciliation
    const totalAccounted = summary.available_workers + summary.busy_workers + summary.off_duty_workers + summary.unavailable_workers;
    assert(totalAccounted === summary.total_workers, `Workforce reconciles mutually exclusively: ${summary.available_workers} Available + ${summary.busy_workers} Busy + ${summary.off_duty_workers} Off-Duty + ${summary.unavailable_workers} Unavailable = ${totalAccounted} / ${summary.total_workers}`);

    // Verify all 10 departments have exactly 5 workers
    let allDeptHave5 = true;
    for (const d of departments) {
      const workerCount = d.total_workers || d.registered_workers;
      if (workerCount !== 5) {
        allDeptHave5 = false;
        console.error(`Department ${d.name} has ${workerCount} workers instead of 5`);
      }
    }
    assert(allDeptHave5, 'Every one of the 10 municipal departments has exactly 5 registered workers');

    // Setup ephemeral test complaint in Dept 2
    const sqlite3 = require('sqlite3').verbose();
    const path = require('path');
    const testDb = new sqlite3.Database(path.join(__dirname, 'civicfix.db'));
    await new Promise((res, rej) => testDb.run(`DELETE FROM complaints WHERE id = 1`, () => res()));
    await new Promise((res, rej) => testDb.run(`INSERT INTO complaints (id, complaint_code, citizen_id, title, category, department_id, location, status) VALUES (1, 'CF-1001', 1, 'Water pipeline leakage on 5th Main Road', 'Water Leakage', 2, '5th Main Road, Indiranagar', 'Submitted')`, err => err ? rej(err) : res()));

    // 3. Multi-Department Complaints Directory
    console.log('\n--- TEST 3: All-Department Complaints Directory & Search ---');
    const complaintsRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/complaints',
      method: 'GET',
      headers: authHeaders
    });

    assert(complaintsRes.status === 200, 'GET /api/unified-admin/complaints returns HTTP 200');
    assert(Array.isArray(complaintsRes.data), 'Returns complaints array');
    const cf1001 = complaintsRes.data.find(c => c.complaint_code === 'CF-1001' || c.complaint_id === 'CF-1001');
    assert(!!cf1001, 'Genuine complaint CF-1001 (Water Leakage) is present in Unified Admin queue');

    // Filter by department (Water Department ID = 2)
    const waterComplaintsRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/complaints?department_id=2',
      method: 'GET',
      headers: authHeaders
    });
    const onlyWater = waterComplaintsRes.data.every(c => c.department_id === 2);
    assert(onlyWater && waterComplaintsRes.data.length > 0, 'Filtering complaints by department_id=2 returns strictly Water complaints');

    // 4. Workforce Directory & Availability
    console.log('\n--- TEST 4: Workforce Management (50 Workers Directory) ---');
    const workersRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/workers',
      method: 'GET',
      headers: authHeaders
    });

    assert(workersRes.status === 200, 'GET /api/unified-admin/workers returns HTTP 200');
    assert(workersRes.data.length === 50, `Returns exactly 50 worker profiles (received ${workersRes.data.length})`);

    // Verify worker fields
    const sampleWorker = workersRes.data[0];
    assert(!!sampleWorker.worker_code && !!sampleWorker.age && !!sampleWorker.duty_status && sampleWorker.calculated_availability !== undefined,
      `Worker profile contains required fields: ID=${sampleWorker.worker_code}, Age=${sampleWorker.age}, Duty=${sampleWorker.duty_status}, Availability=${sampleWorker.calculated_availability}`);

    // Filter by Roads department (ID = 1)
    const roadsWorkersRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/workers?department_id=1',
      method: 'GET',
      headers: authHeaders
    });
    assert(roadsWorkersRes.data.length === 5, `Filtering by Roads department returns exactly 5 workers (received ${roadsWorkersRes.data.length})`);

    // 5. Worker Details & Profile Inspection
    console.log('\n--- TEST 5: Worker Detail Profile & Performance Analytics ---');
    const workerProfileRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/unified-admin/workers/${sampleWorker.id}`,
      method: 'GET',
      headers: authHeaders
    });

    assert(workerProfileRes.status === 200, 'GET /api/unified-admin/workers/:id returns HTTP 200');
    assert(workerProfileRes.data.worker && (workerProfileRes.data.metrics !== undefined || workerProfileRes.data.worker.active_tasks !== undefined), 'Returns worker information and calculated performance metrics');

    // 6. Smart Assignment & Cross-Department Safety Guard
    console.log('\n--- TEST 6: Smart Complaint Assignment & Department Alignment Enforcement ---');
    // CF-1001 is a Water Supply complaint (department_id = 2)
    // Find a Roads worker (department_id = 1)
    const roadsWorker = workersRes.data.find(w => w.department_id === 1);
    const waterWorker = workersRes.data.find(w => w.department_id === 2 && w.calculated_availability === 'Available');

    // Try cross-department assignment WITHOUT override (should fail)
    const invalidAssignRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/assign',
      method: 'POST',
      headers: authHeaders
    }, {
      complaint_id: 'CF-1001',
      worker_id: roadsWorker.id,
      deadline_hours: 48,
      notes: 'Cross-dept test without permission',
      allow_cross_department: false
    });

    assert(invalidAssignRes.status === 400, `Cross-department assignment correctly rejected with HTTP 400: "${invalidAssignRes.data.error}"`);

    // Assign to genuine Water worker with deadline
    const validAssignRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/assign',
      method: 'POST',
      headers: authHeaders
    }, {
      complaint_id: 'CF-1001',
      worker_id: waterWorker.id,
      deadline_hours: 24,
      notes: 'Assigned by Unified Operations Admin to resolve water main leak.',
      allow_cross_department: false
    });

    assert(validAssignRes.status === 200, `Assignment to matching departmental worker succeeded with HTTP 200`);

    // Verify worker active tasks updated and status dynamically reflects assignment
    const updatedWorkerRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/unified-admin/workers/${waterWorker.id}`,
      method: 'GET',
      headers: authHeaders
    });
    assert(updatedWorkerRes.data.worker.active_tasks === 1, `Worker active_tasks dynamically updated to 1`);
    assert(updatedWorkerRes.data.worker.calculated_availability === 'Busy', `Worker status dynamically calculated as 'Busy' (was Available)`);

    // 7. Duty Status Control & Availability Toggle
    console.log('\n--- TEST 7: Authorized Duty Status & Workload Control ---');
    const dutyUpdateRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/unified-admin/workers/${sampleWorker.id}`,
      method: 'PATCH',
      headers: authHeaders
    }, {
      duty_status: 'UNAVAILABLE'
    });

    assert(dutyUpdateRes.status === 200, 'PATCH /api/unified-admin/workers/:id updates duty status with HTTP 200');

    // Restore to ON_DUTY
    await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/unified-admin/workers/${sampleWorker.id}`,
      method: 'PATCH',
      headers: authHeaders
    }, {
      duty_status: sampleWorker.duty_status
    });

    // 8. Role-Based Access Control Isolation
    console.log('\n--- TEST 8: Role Isolation (Department Admin Access Restrictions) ---');
    const deptAdminLoginRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: 'admin.water@civicfix.com', password: 'password123' });

    assert(deptAdminLoginRes.status === 200, 'Department Admin logs in');
    const deptAdminHeaders = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${deptAdminLoginRes.data.token}`
    };

    // Department Admin attempting to access Unified Admin all-department overview
    const deptAccessRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/overview',
      method: 'GET',
      headers: deptAdminHeaders
    });

    assert(deptAccessRes.status === 403, `Department Admin blocked from Unified Admin overview with HTTP 403 Forbidden`);

    // 9. Department Isolation for Complaints
    const deptComplaintsRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/admin/complaints',
      method: 'GET',
      headers: deptAdminHeaders
    });
    assert(deptComplaintsRes.status === 200, 'Department Admin can query their own department complaints');
    const waterAdminOnlySeesWater = Array.isArray(deptComplaintsRes.data) && deptComplaintsRes.data.every(c => c.department_id === 2);
    assert(waterAdminOnlySeesWater, 'Department Admin strictly sees complaints only for their authorized department (Water Supply)');

    // Cleanup ephemeral test complaint
    await new Promise((res) => testDb.run(`DELETE FROM citizen_reviews WHERE complaint_id = 1;`, () => res()));
    await new Promise((res) => testDb.run(`DELETE FROM complaint_timeline WHERE complaint_id = 1;`, () => res()));
    await new Promise((res) => testDb.run(`DELETE FROM deadline_history WHERE complaint_id = 1;`, () => res()));
    await new Promise((res) => testDb.run(`DELETE FROM notifications WHERE complaint_id = 1;`, () => res()));
    await new Promise((res) => testDb.run(`DELETE FROM audit_logs WHERE details LIKE '%CF-1001%';`, () => res()));
    await new Promise((res) => testDb.run(`DELETE FROM complaints WHERE id = 1;`, () => res()));
    await new Promise((res) => testDb.run(`DELETE FROM sqlite_sequence WHERE name='complaints';`, () => res()));
    testDb.close();

    console.log('\n================================================================');
    console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

    process.exit(failed === 0 ? 0 : 1);
  } catch (err) {
    console.error('Test execution failed with unhandled error:', err);
    process.exit(1);
  }
}

runTests();
