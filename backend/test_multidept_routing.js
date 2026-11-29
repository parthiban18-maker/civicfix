const http = require('http');

const API_HOST = 'localhost';
const API_PORT = 5000;

function request(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: API_HOST,
      port: API_PORT,
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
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
  console.log('====================================================');
  console.log('CIVICFIX MULTI-DEPARTMENT COMPLAINT ROUTING & QA SUITE');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, name) {
    if (condition) {
      console.log(`  [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${name}`);
      failed++;
    }
  }

  // TEST 1: Categories and Department Rules API
  console.log('1. Testing Category-to-Department Mappings:');
  const catRes = await request({ path: '/api/categories', method: 'GET' });
  assert(catRes.status === 200, 'GET /api/categories responds with 200');
  assert(Array.isArray(catRes.data) && catRes.data.length >= 38, `Found ${catRes.data?.length} category mappings in SQLite`);
  
  const waterLeakRule = catRes.data.find(c => c.name.toLowerCase() === 'water leakage');
  assert(waterLeakRule && waterLeakRule.department_id === 2, 'Water Leakage maps to Department 2 (Water Supply)');

  const potholeRule = catRes.data.find(c => c.name.toLowerCase() === 'road pothole' || c.name.toLowerCase() === 'potholes and road damage');
  assert(potholeRule && potholeRule.department_id === 1, 'Potholes and Road Damage maps to Department 1 (Roads)');

  const drainageRule = catRes.data.find(c => c.name.toLowerCase() === 'blocked drain');
  assert(drainageRule && drainageRule.department_id === 5, 'Blocked Drain maps to Department 5 (Drainage & Sewerage)');

  // TEST 2: Water Department Admin Login & Queue (THE USER BUG)
  console.log('\n2. Testing Water Department Admin Login & Complaint CF-1001 Queue:');
  const waterLogin = await request({ path: '/api/auth/demo-login/department-admin?dept=water', method: 'POST' });
  assert(waterLogin.status === 200, 'Water Admin demo login successful');
  assert(waterLogin.data.user.department_id === 2, 'Water Admin user has department_id: 2');
  assert(waterLogin.data.user.department_name === 'Water Supply & Reservoirs', 'Water Admin user has department_name set');

  const waterToken = waterLogin.data.token;
  const waterComplaints = await request({
    path: '/api/admin/complaints',
    method: 'GET',
    headers: { Authorization: `Bearer ${waterToken}` }
  });
  assert(waterComplaints.status === 200, 'GET /api/admin/complaints responds with 200 for Water Admin');
  
  const cf1001 = waterComplaints.data.find(c => c.complaint_code === 'CF-1001' || c.category === 'Water Leakage');
  assert(cf1001 !== undefined, 'Complaint CF-1001 (Water Leakage) IS PRESENT in Water Admin queue!');
  if (cf1001) {
    console.log(`     Found: ${cf1001.complaint_code} - "${cf1001.title}" (${cf1001.category}) in ${cf1001.department_name}`);
    assert(cf1001.department_id === 2, 'CF-1001 is correctly associated with department_id: 2');
  }

  // TEST 3: Roads Department Admin Queue Sector Isolation
  console.log('\n3. Testing Roads Department Admin Queue (Sector Isolation):');
  const roadsLogin = await request({ path: '/api/auth/demo-login/department-admin?dept=roads', method: 'POST' });
  assert(roadsLogin.status === 200, 'Roads Admin demo login successful');
  assert(roadsLogin.data.user.department_id === 1, 'Roads Admin user has department_id: 1');

  const roadsComplaints = await request({
    path: '/api/admin/complaints',
    method: 'GET',
    headers: { Authorization: `Bearer ${roadsLogin.data.token}` }
  });
  const cf1001InRoads = roadsComplaints.data.find(c => c.complaint_code === 'CF-1001');
  assert(!cf1001InRoads, 'Complaint CF-1001 does NOT appear in Roads queue (Sector isolation intact)');

  // TEST 4: Citizen Submitting Genuine Complaints Across Departments
  console.log('\n4. Testing Citizen Workflow & Auto-Routing:');
  const citizenLogin = await request({ path: '/api/auth/demo-login/citizen', method: 'POST' });
  assert(citizenLogin.status === 200, 'Citizen demo login successful');
  const citizenToken = citizenLogin.data.token;

  // 4a. Submit Sanitation Complaint
  const sanitationSubmit = await request({
    path: '/api/citizen/complaints',
    method: 'POST',
    headers: { Authorization: `Bearer ${citizenToken}` }
  }, {
    title: 'QA Test Overflowing Garbage Bin',
    description: 'Waste bin overflowing on 4th Main Road',
    category: 'Garbage Accumulation',
    location: '4th Main Road, Ward 12',
    priority: 'High'
  });
  assert(sanitationSubmit.status === 201, 'Citizen submitted Sanitation complaint');
  assert(sanitationSubmit.data.complaint.department_id === 3, 'Auto-routed "Garbage Accumulation" to Department 3 (Sanitation)');
  const testSanitationId = sanitationSubmit.data.complaint.id;

  // 4b. Submit Street Lighting Complaint
  const lightingSubmit = await request({
    path: '/api/citizen/complaints',
    method: 'POST',
    headers: { Authorization: `Bearer ${citizenToken}` }
  }, {
    title: 'QA Test Dark Alley Broken Streetlight',
    description: 'Streetlight #SL-402 not turning on at night',
    category: 'Broken Streetlight',
    location: 'Cross street 7, Sector 4',
    priority: 'Medium'
  });
  assert(lightingSubmit.status === 201, 'Citizen submitted Electrical complaint');
  assert(lightingSubmit.data.complaint.department_id === 4, 'Auto-routed "Broken Streetlight" to Department 4 (Street Lighting)');
  const testLightingId = lightingSubmit.data.complaint.id;

  // 4c. Submit Unmapped Category Complaint (Exception Handling)
  console.log('\n5. Testing Unmapped Category Exception Queue:');
  const unmappedSubmit = await request({
    path: '/api/citizen/complaints',
    method: 'POST',
    headers: { Authorization: `Bearer ${citizenToken}` }
  }, {
    title: 'QA Test Unknown Unmapped Issue',
    description: 'Unusual municipal observation requiring triage',
    category: 'Unclassified Drone Sighting Over Park',
    location: 'City Central Promenade',
    priority: 'Low'
  });
  assert(unmappedSubmit.status === 201, 'Citizen submitted unmapped complaint safely');
  assert(unmappedSubmit.data.complaint.department_id === null, 'Unmapped category NOT arbitrarily defaulted to Roads (department_id is null)');
  const testUnmappedId = unmappedSubmit.data.complaint.id;

  // TEST 5: Super Admin Exception Queue & Routing
  console.log('\n6. Testing Super Admin Exception Queue & Dynamic Routing:');
  const superLogin = await request({ path: '/api/auth/demo-login/super-admin', method: 'POST' });
  assert(superLogin.status === 200, 'Super Admin demo login successful');
  const superToken = superLogin.data.token;

  const unmappedQueue = await request({
    path: '/api/superadmin/unmapped-complaints',
    method: 'GET',
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(unmappedQueue.status === 200, 'GET /api/superadmin/unmapped-complaints responds with 200');
  const foundInExceptionQueue = unmappedQueue.data.find(c => c.id === testUnmappedId);
  assert(foundInExceptionQueue !== undefined, 'Unmapped complaint appears in Super Admin Exception Queue');

  // Route it to Department 10 (Facilities) with create_mapping: true
  const routeRes = await request({
    path: `/api/superadmin/complaints/${testUnmappedId}/route`,
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superToken}` }
  }, {
    department_id: 10,
    create_mapping: true,
    notes: 'Routed to Public Facilities team.'
  });
  assert(routeRes.status === 200, 'Super Admin successfully routed unmapped complaint to Department 10');

  // Verify routing persistence
  const routedCheck = await request({
    path: `/api/complaints/${testUnmappedId}`,
    method: 'GET',
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(routedCheck.data.department_id === 10, 'Complaint persistently updated to department_id: 10');
  assert(routedCheck.data.department_name === 'Public Facilities & Community Infrastructure', 'Department name correctly linked');

  // Verify dynamic category mapping was saved
  const catUpdated = await request({ path: '/api/categories', method: 'GET' });
  const newCat = catUpdated.data.find(c => c.name === 'Unclassified Drone Sighting Over Park');
  assert(newCat && newCat.department_id === 10, 'Dynamic category mapping created in database');

  // TEST 6: Sanitation Admin Worker Assignment
  console.log('\n7. Testing Sanitation Admin Worker Assignment:');
  const sanitationAdminLogin = await request({ path: '/api/auth/demo-login/department-admin?dept=sanitation', method: 'POST' });
  const sanAdminToken = sanitationAdminLogin.data.token;
  
  const sanComplaints = await request({
    path: '/api/admin/complaints',
    method: 'GET',
    headers: { Authorization: `Bearer ${sanAdminToken}` }
  });
  const foundSanComp = sanComplaints.data.find(c => c.id === testSanitationId);
  assert(foundSanComp !== undefined, 'Sanitation Admin sees the newly submitted Garbage complaint');

  const sanWorkers = await request({
    path: '/api/admin/workers',
    method: 'GET',
    headers: { Authorization: `Bearer ${sanAdminToken}` }
  });
  assert(sanWorkers.data.length > 0, `Sanitation Admin retrieved ${sanWorkers.data.length} department workers`);
  const murugan = sanWorkers.data[0];

  // Assign worker
  const assignRes = await request({
    path: `/api/admin/complaints/${testSanitationId}/assign`,
    method: 'POST',
    headers: { Authorization: `Bearer ${sanAdminToken}` }
  }, {
    worker_id: murugan.id,
    instructions: 'Deploy refuse collection vehicle immediately',
    durationMinutes: 1440
  });
  assert(assignRes.status === 200, 'Sanitation Admin assigned job to technician');

  // Clean up the 3 test complaints created in this test run to keep database pristine
  console.log('\n8. Cleaning up test complaints created during test execution...');
  const sqlite3 = require('sqlite3').verbose();
  const db = new sqlite3.Database('./civicfix.db');
  await new Promise((res, rej) => {
    db.run(
      `DELETE FROM complaints WHERE id IN (?, ?, ?)`,
      [testSanitationId, testLightingId, testUnmappedId],
      (err) => err ? rej(err) : res()
    );
  });
  await new Promise((res, rej) => {
    db.run(
      `DELETE FROM categories WHERE name = 'Unclassified Drone Sighting Over Park'`,
      (err) => err ? rej(err) : res()
    );
  });
  db.close();
  console.log('   Temporary test records purged. Original CF-1001 preserved.');

  console.log('\n====================================================');
  console.log(`QA RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test suite error:', err);
  process.exit(1);
});
