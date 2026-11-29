// test_secure_demo_login_suite.js
// Automated verification suite for CivicFix Secure Demo Login & Presentation Mode

const http = require('http');

function request(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: body });
        }
      });
    });
    req.on('error', reject);
    if (data) {
      req.write(typeof data === 'string' ? data : JSON.stringify(data));
    }
    req.end();
  });
}

async function run() {
  console.log('===============================================================');
  console.log(' CIVICFIX SECURE DEMO LOGIN & PRESENTATION MODE TEST SUITE');
  console.log('===============================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // 1. Check Presentation Mode Status
    console.log('TEST 1: Check Presentation Mode Status');
    const presModeRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/system/presentation-mode',
      method: 'GET'
    });
    assert(presModeRes.status === 200, 'GET /api/system/presentation-mode returns 200');
    assert(typeof presModeRes.body.presentationMode === 'boolean', 'presentationMode is boolean');

    // Ensure it is enabled for test
    if (!presModeRes.body.presentationMode) {
      await request({
        hostname: 'localhost',
        port: 5000,
        path: '/api/system/presentation-mode',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      }, { enabled: true, masterKey: 'civicfix-presentation-mode-secret' });
    }

    // 2. Fetch Demo Accounts List (Ensure NO credentials/passwords exposed)
    console.log('\nTEST 2: Fetch Demo Accounts (Verify Zero Credential Exposure)');
    const demoAccsRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-accounts',
      method: 'GET'
    });
    assert(demoAccsRes.status === 200, 'GET /api/auth/demo-accounts returns 200');
    const accs = demoAccsRes.body;
    
    // Check no passwords or password_hashes in any account
    let credentialsExposed = false;
    const allObjects = [
      ...(accs.citizens || []),
      ...(accs.departmentAdmins || []),
      ...(accs.workers || []),
      ...(accs.unifiedAdmin ? [accs.unifiedAdmin] : []),
      ...(accs.superAdmin ? [accs.superAdmin] : [])
    ];
    for (const obj of allObjects) {
      if (obj.password || obj.password_hash || obj.token) {
        credentialsExposed = true;
      }
    }
    assert(!credentialsExposed, 'Zero passwords or password hashes exposed in API responses');
    assert(accs.unifiedAdmin && accs.unifiedAdmin.name.includes('Vikramaditya Roy'), 'Genuine Unified Admin account returned');
    assert(accs.superAdmin && accs.superAdmin.name.includes('Dr. Ramesh Sundaram'), 'Genuine Super Admin account returned');
    assert(accs.departmentAdmins && accs.departmentAdmins.length === 10, 'All 10 Department Admins returned');
    assert(accs.workers && accs.workers.length === 50, 'All 50 field workers returned');
    assert(accs.citizens && accs.citizens.length > 0, 'Genuine registered citizen accounts returned');

    // 3. Test Unified Admin Demo Login
    console.log('\nTEST 3: Unified Admin Demo Login');
    const uaRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/unified-admin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {});
    assert(uaRes.status === 200, 'Unified Admin demo login returned 200');
    assert(uaRes.body.token && uaRes.body.user.role === 'UNIFIED_ADMIN', 'Valid JWT token with UNIFIED_ADMIN role issued');
    assert(uaRes.body.user.name.includes('Vikramaditya Roy'), 'Authenticated genuine account Vikramaditya Roy');

    // Verify Unified Admin API access with the genuine token
    const uaOverview = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/overview',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${uaRes.body.token}` }
    });
    assert(uaOverview.status === 200, 'Unified Admin overview accessible with demo-issued JWT');
    assert(uaOverview.body.departments && uaOverview.body.departments.length === 10, 'Unified Admin can inspect all 10 departments');

    // 4. Test Department Admin Demo Login (Water Supply - Dept ID 2)
    console.log('\nTEST 4: Department Admin Demo Login (Water Supply & Reservoirs)');
    const daRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/department-admin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { deptId: 2 });
    assert(daRes.status === 200, 'Department Admin demo login returned 200');
    assert(daRes.body.user.role === 'DEPT_ADMIN', 'Valid DEPT_ADMIN role issued');
    assert(daRes.body.user.department_id === 2, 'Department ID is 2 (Water Supply)');
    assert(daRes.body.user.name.includes('Sunita Rao'), 'Authenticated genuine Water Admin Sunita Rao');

    // 5. Test Worker Demo Login
    console.log('\nTEST 5: Worker Demo Login');
    const firstWorker = accs.workers[0];
    const workerRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/worker',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { workerId: firstWorker.id });
    assert(workerRes.status === 200, 'Worker demo login returned 200');
    assert(workerRes.body.user.role === 'WORKER', 'Valid WORKER role issued');
    assert(workerRes.body.user.name === firstWorker.name, `Authenticated genuine worker ${firstWorker.name}`);

    // Verify Worker API access with the genuine token
    const workerTasks = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/worker/tasks',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${workerRes.body.token}` }
    });
    assert(workerTasks.status === 200, 'Worker tasks endpoint accessible with demo-issued JWT');

    // 6. Test Citizen Demo Login
    console.log('\nTEST 6: Citizen Demo Login');
    const firstCitizen = accs.citizens[0];
    const citizenRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/citizen',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { userId: firstCitizen.id });
    assert(citizenRes.status === 200, 'Citizen demo login returned 200');
    assert(citizenRes.body.user.role === 'CITIZEN', 'Valid CITIZEN role issued');
    assert(citizenRes.body.user.name === firstCitizen.name, `Authenticated genuine citizen ${firstCitizen.name}`);

    // 7. Test Super Admin Demo Login
    console.log('\nTEST 7: Super Admin Demo Login');
    const saRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/super-admin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {});
    assert(saRes.status === 200, 'Super Admin demo login returned 200');
    assert(saRes.body.user.role === 'SUPER_ADMIN', 'Valid SUPER_ADMIN role issued');
    assert(saRes.body.user.name.includes('Dr. Ramesh Sundaram'), 'Authenticated Commissioner Dr. Ramesh Sundaram');

    // 8. Test Presentation Mode Toggle & Enforcement
    console.log('\nTEST 8: Presentation Mode Enforcement (Disable & Reject)');
    const disablePres = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/system/presentation-mode',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { enabled: false, masterKey: 'civicfix-presentation-mode-secret' });
    assert(disablePres.status === 200 && disablePres.body.presentationMode === false, 'Successfully disabled presentation mode');

    // Attempt demo login while disabled
    const blockedRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/super-admin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {});
    assert(blockedRes.status === 403, 'Demo login returns 403 Forbidden when presentation mode is disabled');

    // Re-enable presentation mode
    const enablePres = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/system/presentation-mode',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { enabled: true, masterKey: 'civicfix-presentation-mode-secret' });
    assert(enablePres.status === 200 && enablePres.body.presentationMode === true, 'Successfully re-enabled presentation mode');

    // Re-verify demo login works after re-enabling
    const reEnableCheck = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/unified-admin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {});
    assert(reEnableCheck.status === 200, 'Demo login functions immediately after re-enabling presentation mode');

    // 9. Database Cleanliness Check (Verify no fake complaints added during login)
    console.log('\nTEST 9: Database Cleanliness Verification');
    const complaintsCheck = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/unified-admin/overview',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${reEnableCheck.body.token}` }
    });
    // Check totalComplaints count matches clean state (e.g. 1 clean user-created complaint CF-1001)
    const totalComplaints = complaintsCheck.body.metrics?.total_complaints ?? complaintsCheck.body.totalComplaints ?? 0;
    assert(totalComplaints === 2, `Clean complaint state preserved (found ${totalComplaints} genuine user complaints, zero dummy data generated)`);

    console.log('\n===============================================================');
    console.log(` SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log('===============================================================');

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
}

run();
