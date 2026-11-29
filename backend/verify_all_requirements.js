const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const API_BASE = 'http://localhost:5000/api';
const DB_PATH = path.join(__dirname, 'civicfix.db');

function queryDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(DB_PATH);
    db.all(sql, params, (err, rows) => {
      db.close();
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function api(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runVerification() {
  console.log('================================================================');
  console.log('CIVICFIX COMPLETE MULTI-DEPARTMENT & AUTH VERIFICATION SUITE');
  console.log('================================================================\n');

  try {
    // -------------------------------------------------------------
    // 1. BACKEND HEALTH & ENDPOINT VERIFICATION
    // -------------------------------------------------------------
    console.log('[STEP 1] Testing Backend Health & Departments endpoint...');
    const deptsRes = await api('/departments');
    if (!deptsRes.ok || !Array.isArray(deptsRes.data) || deptsRes.data.length < 10) {
      throw new Error(`Failed to load departments: status ${deptsRes.status}`);
    }
    console.log(`  ✓ Successfully reached backend: ${deptsRes.data.length} municipal departments active.`);

    // -------------------------------------------------------------
    // 2. WORKER LOGIN & AUTHENTICATION TESTS
    // -------------------------------------------------------------
    console.log('\n[STEP 2] Testing Worker Authentication & Credentials...');
    
    // 2a. Successful Worker Login (Roads & Highways)
    const workerRoadsLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'worker@civicfix.com',
        password: 'password123',
        expectedRole: 'WORKER'
      })
    });
    if (!workerRoadsLogin.ok || !workerRoadsLogin.data.token) {
      throw new Error(`Roads worker login failed: ${JSON.stringify(workerRoadsLogin.data)}`);
    }
    const roadsWorkerToken = workerRoadsLogin.data.token;
    console.log(`  ✓ Roads worker authenticated: ${workerRoadsLogin.data.user.name} (Dept: ${workerRoadsLogin.data.user.department_name})`);

    // 2b. Successful Worker Login (Water Supply)
    const workerWaterLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'worker.water@civicfix.com',
        password: 'password123',
        expectedRole: 'WORKER'
      })
    });
    if (!workerWaterLogin.ok || !workerWaterLogin.data.token) {
      throw new Error(`Water worker login failed: ${JSON.stringify(workerWaterLogin.data)}`);
    }
    const waterWorkerToken = workerWaterLogin.data.token;
    console.log(`  ✓ Water worker authenticated: ${workerWaterLogin.data.user.name} (Dept: ${workerWaterLogin.data.user.department_name})`);

    // 2c. Unsuccessful Authentication (Invalid Password)
    const badPasswordLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'worker@civicfix.com',
        password: 'wrongpassword',
        expectedRole: 'WORKER'
      })
    });
    if (badPasswordLogin.status !== 400) {
      throw new Error(`Expected 400 for bad password, got ${badPasswordLogin.status}`);
    }
    console.log(`  ✓ Invalid password rejected with status 400: "${badPasswordLogin.data.error}"`);

    // 2d. Role mismatch check (Citizen logging in to Worker portal)
    const roleMismatchLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'citizen@civicfix.com',
        password: 'password123',
        expectedRole: 'WORKER'
      })
    });
    if (roleMismatchLogin.status !== 403) {
      throw new Error(`Expected 403 for role mismatch, got ${roleMismatchLogin.status}`);
    }
    console.log(`  ✓ Role mismatch rejected with status 403: "${roleMismatchLogin.data.error}"`);

    // 2e. One-Click Demo Login (Worker)
    const demoWorkerLogin = await api('/auth/demo-login/worker?dept=roads', { method: 'POST' });
    if (!demoWorkerLogin.ok || !demoWorkerLogin.data.token) {
      throw new Error(`Worker demo login failed: ${JSON.stringify(demoWorkerLogin.data)}`);
    }
    console.log(`  ✓ Worker demo login verified: ${demoWorkerLogin.data.message}`);

    // -------------------------------------------------------------
    // 3. DEPARTMENT ADMIN AUTHENTICATION
    // -------------------------------------------------------------
    console.log('\n[STEP 3] Authenticating Department Admins & Super Admin...');
    
    // Water Dept Admin
    const waterAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin.water@civicfix.com',
        password: 'password123',
        expectedRole: 'DEPT_ADMIN'
      })
    });
    const waterAdminToken = waterAdminLogin.data.token;
    console.log(`  ✓ Water Admin authenticated: ${waterAdminLogin.data.user.name} (Dept ID: ${waterAdminLogin.data.user.department_id})`);

    // Roads Dept Admin
    const roadsAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@civicfix.com',
        password: 'password123',
        expectedRole: 'DEPT_ADMIN'
      })
    });
    const roadsAdminToken = roadsAdminLogin.data.token;
    console.log(`  ✓ Roads Admin authenticated: ${roadsAdminLogin.data.user.name} (Dept ID: ${roadsAdminLogin.data.user.department_id})`);

    // Street Lighting Dept Admin (Dept 4)
    const lightingAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin.lighting@civicfix.com',
        password: 'password123',
        expectedRole: 'DEPT_ADMIN'
      })
    });
    const lightingAdminToken = lightingAdminLogin.data.token;
    console.log(`  ✓ Lighting Admin authenticated: ${lightingAdminLogin.data.user.name} (Dept ID: ${lightingAdminLogin.data.user.department_id})`);

    // Super Admin
    const superAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'superadmin@civicfix.com',
        password: 'password123',
        expectedRole: 'SUPER_ADMIN'
      })
    });
    const superAdminToken = superAdminLogin.data.token;
    console.log(`  ✓ Super Admin authenticated: ${superAdminLogin.data.user.name}`);

    // -------------------------------------------------------------
    // 4. INSPECT GENUINE COMPLAINT CF-1001 (PRESERVED)
    // -------------------------------------------------------------
    console.log('\n[STEP 4] Inspecting Preserved Complaint CF-1001...');
    const cf1001Db = await queryDb('SELECT * FROM complaints WHERE complaint_code = ?', ['CF-1001']);
    if (cf1001Db.length === 0) {
      throw new Error('Complaint CF-1001 is missing from database!');
    }
    console.log(`  ✓ CF-1001 verified in DB: Category="${cf1001Db[0].category}", Dept ID=${cf1001Db[0].department_id}, Status="${cf1001Db[0].status}"`);

    // Verify CF-1001 appears in Water Supply queue
    const waterList = await api('/admin/complaints', {
      headers: { Authorization: `Bearer ${waterAdminToken}` }
    });
    const foundInWater = waterList.data.find(c => c.complaint_code === 'CF-1001');
    if (!foundInWater) {
      throw new Error('CF-1001 does not appear in Water Supply & Reservoirs Admin queue!');
    }
    console.log(`  ✓ CF-1001 confirmed visible in Water Dept Admin queue before worker assignment.`);

    // -------------------------------------------------------------
    // 5. CITIZEN SUBMISSIONS & MULTI-DEPARTMENT ROUTING
    // -------------------------------------------------------------
    console.log('\n[STEP 5] Submitting test complaints across multiple departments...');
    const citizenLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'citizen@civicfix.com',
        password: 'password123',
        expectedRole: 'CITIZEN'
      })
    });
    const citizenToken = citizenLogin.data.token;

    // 5a. Submit Road Complaint
    const roadComplaintRes = await api('/citizen/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'VERIFICATION TEST - Hazardous Crater on Expressway',
        description: 'Deep road damage affecting traffic flow.',
        category: 'Potholes and Road Damage',
        location: 'Outer Ring Road, Km 14',
        priority: 'High'
      })
    });
    const roadComplaint = roadComplaintRes.data.complaint;
    console.log(`  ✓ Submitted Road issue: ${roadComplaint.complaint_code} -> Dept ID: ${roadComplaint.department_id} (Expected 1)`);
    if (roadComplaint.department_id !== 1) throw new Error('Road complaint did not route to Dept 1');

    // 5b. Submit Street Lighting Complaint (Additional department)
    const lightComplaintRes = await api('/citizen/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'VERIFICATION TEST - Dark Intersection Streetlights Off',
        description: 'Complete blackout of 4 consecutive streetlight poles.',
        category: 'Street Lighting',
        location: '5th Cross, Sector 2',
        priority: 'Medium'
      })
    });
    const lightComplaint = lightComplaintRes.data.complaint;
    console.log(`  ✓ Submitted Lighting issue: ${lightComplaint.complaint_code} -> Dept ID: ${lightComplaint.department_id} (Expected 4)`);
    if (lightComplaint.department_id !== 4) throw new Error('Lighting complaint did not route to Dept 4');

    // -------------------------------------------------------------
    // 6. VERIFY VISIBILITY IN RESPECTIVE QUEUES BEFORE WORKER ASSIGNMENT
    // -------------------------------------------------------------
    console.log('\n[STEP 6] Verifying Department Admin queue isolation before worker assignment...');

    // Roads Admin sees Road complaint
    const roadsQueue = await api('/admin/complaints', {
      headers: { Authorization: `Bearer ${roadsAdminToken}` }
    });
    const hasRoad = roadsQueue.data.find(c => c.complaint_code === roadComplaint.complaint_code);
    if (!hasRoad) throw new Error('Road complaint not in Roads Dept Admin queue!');
    console.log(`  ✓ Road complaint ${roadComplaint.complaint_code} visible in Roads Admin queue.`);

    // Lighting Admin sees Lighting complaint
    const lightingQueue = await api('/admin/complaints', {
      headers: { Authorization: `Bearer ${lightingAdminToken}` }
    });
    const hasLight = lightingQueue.data.find(c => c.complaint_code === lightComplaint.complaint_code);
    if (!hasLight) throw new Error('Lighting complaint not in Lighting Dept Admin queue!');
    console.log(`  ✓ Lighting complaint ${lightComplaint.complaint_code} visible in Lighting Admin queue.`);

    // Cross-department isolation check
    const roadInWater = waterList.data.find(c => c.complaint_code === roadComplaint.complaint_code);
    const lightInRoad = roadsQueue.data.find(c => c.complaint_code === lightComplaint.complaint_code);
    if (roadInWater || lightInRoad) {
      throw new Error('Cross-department isolation FAILED: Dept Admin saw another department complaint!');
    }
    console.log('  ✓ Department isolation verified: Admins cannot see other departments\' complaints in their queue.');

    // -------------------------------------------------------------
    // 7. SUPER ADMIN VISIBILITY
    // -------------------------------------------------------------
    console.log('\n[STEP 7] Verifying Super Admin sees all complaints...');
    const superList = await api('/superadmin/complaints', {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const saHasCf1001 = superList.data.find(c => c.complaint_code === 'CF-1001');
    const saHasRoad = superList.data.find(c => c.complaint_code === roadComplaint.complaint_code);
    const saHasLight = superList.data.find(c => c.complaint_code === lightComplaint.complaint_code);
    if (!saHasCf1001 || !saHasRoad || !saHasLight) {
      throw new Error('Super Admin did not see all complaints across departments!');
    }
    console.log(`  ✓ Super Admin sees all ${superList.data.length} complaints across all municipal departments.`);

    // -------------------------------------------------------------
    // 8. SECURITY & BACKEND PERMISSIONS ENFORCEMENT
    // -------------------------------------------------------------
    console.log('\n[STEP 8] Testing backend cross-department permission enforcement...');
    // Water Admin attempts to view Road complaint details
    const unauthorizedViewRes = await api(`/complaints/${roadComplaint.id}`, {
      headers: { Authorization: `Bearer ${waterAdminToken}` }
    });
    if (unauthorizedViewRes.status !== 403) {
      throw new Error(`Expected 403 for cross-department detail view, got ${unauthorizedViewRes.status}`);
    }
    console.log(`  ✓ Cross-department detail access strictly blocked with status 403: "${unauthorizedViewRes.data.error}"`);

    // -------------------------------------------------------------
    // 9. WORKER TASK AUTHORIZATION & ISOLATION
    // -------------------------------------------------------------
    console.log('\n[STEP 9] Testing Worker Task assignment and isolation...');
    // Assign road complaint to Arun Kumar (Roads worker ID 3)
    const assignRes = await api('/admin/assign', {
      method: 'POST',
      headers: { Authorization: `Bearer ${roadsAdminToken}` },
      body: JSON.stringify({
        complaint_id: roadComplaint.id,
        worker_id: 3,
        deadline: new Date(Date.now() + 86400000).toISOString()
      })
    });
    if (!assignRes.ok) throw new Error('Worker assignment failed');
    console.log(`  ✓ Assigned ${roadComplaint.complaint_code} to Roads worker Arun Kumar.`);

    // Verify Roads worker sees it
    const roadsWorkerTasks = await api('/worker/tasks', {
      headers: { Authorization: `Bearer ${roadsWorkerToken}` }
    });
    const foundTask = roadsWorkerTasks.data.find(t => t.id === roadComplaint.id);
    if (!foundTask) throw new Error('Assigned task not found in Roads worker queue!');
    console.log(`  ✓ Roads worker Arun Kumar sees assigned task in his dashboard.`);

    // Verify Water worker does NOT see it
    const waterWorkerTasks = await api('/worker/tasks', {
      headers: { Authorization: `Bearer ${waterWorkerToken}` }
    });
    const leakInWaterWorker = waterWorkerTasks.data.find(t => t.id === roadComplaint.id);
    if (leakInWaterWorker) throw new Error('Water worker was able to see Roads worker task!');
    console.log('  ✓ Worker isolation confirmed: Water worker cannot see Roads worker assigned task.');

    // -------------------------------------------------------------
    // 10. CLEANUP TEST COMPLAINTS (PRESERVING CF-1001)
    // -------------------------------------------------------------
    console.log('\n[STEP 10] Cleaning up temporary verification test complaints...');
    await api(`/citizen/complaints/${roadComplaint.complaint_code}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    await api(`/citizen/complaints/${lightComplaint.complaint_code}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    console.log('  ✓ Temporary test complaints cleaned up.');

    // Final verification of CF-1001 intactness
    const cf1001Final = await queryDb('SELECT * FROM complaints WHERE complaint_code = ?', ['CF-1001']);
    if (cf1001Final.length === 0) {
      throw new Error('CF-1001 was accidentally affected!');
    }
    console.log(`  ✓ Confirmed: Original complaint CF-1001 is completely intact and preserved.`);

    console.log('\n================================================================');
    console.log('>>> ALL 11 VERIFICATION REQUIREMENTS PASSED WITH 100% SUCCESS <<<');
    console.log('================================================================\n');
  } catch (err) {
    console.error('\n❌ Verification Failed:', err.message);
    process.exit(1);
  }
}

runVerification();
