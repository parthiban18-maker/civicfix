// test_superadmin_unified.js
// Automated verification for CivicFix Unified Super Admin Complaint Dashboard

const BASE_URL = 'http://localhost:5000/api';

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log('================================================================');
  console.log('CIVICFIX UNIFIED SUPER ADMIN & MULTI-DEPARTMENT TEST SUITE');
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

  // 1. Authenticate Demonstration Accounts
  console.log('--- Step 1: Authentication ---');
  const superAdminLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'superadmin@civicfix.com', password: 'password123' })
  });
  assert(superAdminLogin.ok && superAdminLogin.data.token, 'Super Admin authenticated successfully');
  const superToken = superAdminLogin.data.token;

  const waterAdminLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin.water@civicfix.com', password: 'password123', expectedRole: 'DEPT_ADMIN' })
  });
  assert(waterAdminLogin.ok && waterAdminLogin.data.user.department_id === 2, 'Water Dept Admin authenticated (Dept ID 2)');
  const waterToken = waterAdminLogin.data.token;

  const roadsAdminLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@civicfix.com', password: 'password123', expectedRole: 'DEPT_ADMIN' })
  });
  assert(roadsAdminLogin.ok && roadsAdminLogin.data.user.department_id === 1, 'Roads Dept Admin authenticated (Dept ID 1)');
  const roadsToken = roadsAdminLogin.data.token;

  const citizenLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'citizen@civicfix.com', password: 'password123' })
  });
  assert(citizenLogin.ok && citizenLogin.data.token, 'Citizen authenticated (citizen@civicfix.com)');
  const citizenToken = citizenLogin.data.token;

  const workerRoadsLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'worker@civicfix.com', password: 'password123' })
  });
  assert(workerRoadsLogin.ok && workerRoadsLogin.data.user.role === 'WORKER', 'Worker Arun Kumar authenticated');
  const workerToken = workerRoadsLogin.data.token;
  const workerId = workerRoadsLogin.data.user.id;

  // 2. CF-1001 Regression Verification
  console.log('\n--- Step 2: CF-1001 Regression Verification ---');
  // Check in Super Admin all complaints
  const superComplaints = await request('/superadmin/complaints', {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(superComplaints.ok, 'Super Admin fetched all complaints');
  const cf1001Super = superComplaints.data.find(c => c.complaint_code === 'CF-1001');
  assert(cf1001Super && cf1001Super.category === 'Water Leakage' && cf1001Super.department_id === 2, 
    'CF-1001 exists in Super Admin unified complaints with category Water Leakage and dept_id 2');

  // Check in Water Dept Admin queue
  const waterComplaints = await request('/admin/complaints', {
    headers: { Authorization: `Bearer ${waterToken}` }
  });
  assert(waterComplaints.ok, 'Water Dept Admin fetched department complaints');
  const cf1001Water = waterComplaints.data.find(c => c.complaint_code === 'CF-1001');
  assert(cf1001Water !== undefined, 'CF-1001 is visible in Water Dept Admin inbox');

  // Check in Roads Dept Admin queue (Isolation check)
  const roadsComplaints = await request('/admin/complaints', {
    headers: { Authorization: `Bearer ${roadsToken}` }
  });
  assert(roadsComplaints.ok, 'Roads Dept Admin fetched department complaints');
  const cf1001InRoads = roadsComplaints.data.find(c => c.complaint_code === 'CF-1001');
  assert(cf1001InRoads === undefined, 'CF-1001 is NOT visible in Roads Dept Admin inbox (Strict Department Isolation)');

  // 3. Department Admin Security Isolation
  console.log('\n--- Step 3: Department Admin Permission & Tampering Isolation ---');
  // Attempt to pass ?department_id=1 as Water Admin
  const tamperedWaterReq = await request('/admin/complaints?department_id=1', {
    headers: { Authorization: `Bearer ${waterToken}` }
  });
  const containsRoadsComplaint = tamperedWaterReq.data.some(c => c.department_id === 1);
  assert(!containsRoadsComplaint, 'Backend ignores query param manipulation; Water Admin CANNOT access Roads complaints');

  // 4. Automatic Complaint Routing for Multiple Departments
  console.log('\n--- Step 4: Citizen Submissions & Automatic Multi-Department Routing ---');
  
  // Submit Electrical complaint (Department 4: Street Lighting & Electrical Infrastructure)
  const submitElec = await request('/citizen/complaints', {
    method: 'POST',
    headers: { Authorization: `Bearer ${citizenToken}` },
    body: JSON.stringify({
      title: 'Faulty Streetlight on Main Boulevard',
      description: 'Streetlight pole #42 is flickering and wire is exposed',
      category: 'Street Lighting',
      priority: 'High',
      location: 'Main Boulevard, Ward 4',
      latitude: 12.9716,
      longitude: 77.5946
    })
  });
  assert(submitElec.ok && submitElec.data.complaint, 'Citizen submitted Street Lighting complaint');
  const elecComplaint = submitElec.data.complaint;
  assert(elecComplaint.department_id === 4, 'Street Lighting auto-routed to Department 4 (Electrical & Lighting)');

  // Submit Solid Waste complaint (Department 3: Waste Management & Sanitation)
  const submitWaste = await request('/citizen/complaints', {
    method: 'POST',
    headers: { Authorization: `Bearer ${citizenToken}` },
    body: JSON.stringify({
      title: 'Garbage Dump Overflow at Market',
      description: 'Public waste bin overflowing, creating sanitation issue',
      category: 'Garbage and Sanitation',
      priority: 'Medium',
      location: 'Central Market Square',
      latitude: 12.9720,
      longitude: 77.5950
    })
  });
  assert(submitWaste.ok && submitWaste.data.complaint, 'Citizen submitted Garbage and Sanitation complaint');
  const wasteComplaint = submitWaste.data.complaint;
  assert(wasteComplaint.department_id === 3, 'Garbage and Sanitation auto-routed to Department 3 (Sanitation)');

  // 5. Super Admin Unified Dashboard & Filtering
  console.log('\n--- Step 5: Super Admin Unified Dashboard & Filter Controls ---');
  // All departments filter
  const allFiltered = await request('/superadmin/complaints?department_id=All', {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(allFiltered.ok, 'Super Admin fetched all departments complaint register');
  const hasElec = allFiltered.data.some(c => c.id === elecComplaint.id);
  const hasWaste = allFiltered.data.some(c => c.id === wasteComplaint.id);
  const hasCF1001 = allFiltered.data.some(c => c.complaint_code === 'CF-1001');
  assert(hasElec && hasWaste && hasCF1001, 'Unified dashboard contains complaints from Water, Electrical, and Waste');

  // Filter by department_id=4 (Electrical)
  const elecFiltered = await request('/superadmin/complaints?department_id=4', {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(elecFiltered.ok && elecFiltered.data.every(c => c.department_id === 4), 
    'Super Admin filtered by Department 4: ONLY Electrical complaints returned');

  // Filter by worker_id=unassigned
  const unassignedFiltered = await request('/superadmin/complaints?worker_id=unassigned', {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(unassignedFiltered.ok && unassignedFiltered.data.every(c => !c.assigned_worker_id),
    'Super Admin filtered by Unassigned: all returned records have no worker assigned');

  // Filter by category
  const catFiltered = await request('/superadmin/complaints?category=Street Lighting', {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(catFiltered.ok && catFiltered.data.every(c => c.category === 'Street Lighting'),
    'Super Admin filtered by Category: only Street Lighting complaints returned');

  // 6. Super Admin Overview Counts Consistency
  console.log('\n--- Step 6: Super Admin Overview Metrics Consistency ---');
  const overviewRes = await request('/superadmin/overview', {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(overviewRes.ok, 'Super Admin fetched overview metrics');
  const metrics = overviewRes.data.metrics;
  console.log('Database Overview Metrics:', metrics);
  assert(metrics.total_complaints >= 3, `Total complaints count (${metrics.total_complaints}) matches or exceeds test set`);
  assert(metrics.unassigned >= 2, `Unassigned complaints count (${metrics.unassigned}) matches unassigned items`);

  // 7. Worker Isolation & Assignment Flow
  console.log('\n--- Step 7: Worker Isolation & Assignment Workflow ---');
  // Worker Arun Kumar checks tasks
  const initialWorkerTasks = await request('/worker/tasks', {
    headers: { Authorization: `Bearer ${workerToken}` }
  });
  assert(initialWorkerTasks.ok, 'Worker fetched task list');

  // Submit a temporary test complaint for Roads
  const tempRoadRes = await request('/citizen/complaints', {
    method: 'POST',
    headers: { Authorization: `Bearer ${citizenToken}` },
    body: JSON.stringify({
      title: 'Worker Assignment Test Road Damage',
      description: 'Testing worker assignment and queue visibility',
      category: 'Potholes and Road Damage',
      priority: 'High',
      location: 'Test Road Sector 7'
    })
  });
  assert(tempRoadRes.ok && tempRoadRes.data.complaint, 'Created temporary Roads complaint for worker assignment');
  const tempRoad = tempRoadRes.data.complaint;

  // Roads Admin assigns tempRoad to Arun Kumar
  const assignRes = await request(`/admin/complaints/${tempRoad.id}/assign`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${roadsToken}` },
    body: JSON.stringify({
      worker_id: workerId,
      instructions: 'Conduct immediate site inspection'
    })
  });
  assert(assignRes.ok, `Roads Admin assigned ${tempRoad.complaint_code} to worker Arun Kumar`);

  // Check worker's tasks now
  const updatedWorkerTasks = await request('/worker/tasks', {
    headers: { Authorization: `Bearer ${workerToken}` }
  });
  const foundAssigned = updatedWorkerTasks.data.some(t => t.id === tempRoad.id);
  assert(foundAssigned, `Assigned task ${tempRoad.complaint_code} is now visible in worker Arun Kumar's queue`);

  // Worker can NOT see Electrical complaint
  const seesElec = updatedWorkerTasks.data.some(t => t.id === elecComplaint.id);
  assert(!seesElec, 'Worker CANNOT see complaints not assigned to them (Strict Worker Isolation)');

  // 8. Super Admin Re-route Capability
  console.log('\n--- Step 8: Super Admin Sector Re-route Capability ---');
  const rerouteRes = await request(`/superadmin/complaints/${wasteComplaint.id}/route`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({ department_id: 1, create_category_rule: false })
  });
  assert(rerouteRes.ok, `Super Admin re-routed complaint ${wasteComplaint.complaint_code} to Dept 1 (Roads)`);

  const verifyReroute = await request(`/complaints/${wasteComplaint.id}`, {
    headers: { Authorization: `Bearer ${superToken}` }
  });
  assert(verifyReroute.ok && verifyReroute.data.department_id === 1, 
    'Complaint department_id updated to 1 in database and complaint details');

  // 9. Clean up test records (only test complaints created in this test run)
  console.log('\n--- Step 9: Cleanup of Test Run Records ---');
  // Citizen deletes the newly created test complaints
  const del1 = await request(`/citizen/complaints/${elecComplaint.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${citizenToken}` }
  });
  assert(del1.ok, `Deleted test complaint ${elecComplaint.complaint_code}`);

  const del2 = await request(`/citizen/complaints/${wasteComplaint.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${citizenToken}` }
  });
  assert(del2.ok, `Deleted test complaint ${wasteComplaint.complaint_code}`);

  const del3 = await request(`/citizen/complaints/${tempRoad.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${citizenToken}` }
  });
  assert(del3.ok, `Deleted test complaint ${tempRoad.complaint_code}`);

  // Re-verify CF-1001 is untouched
  const finalWater = await request('/admin/complaints', {
    headers: { Authorization: `Bearer ${waterToken}` }
  });
  const cf1001Preserved = finalWater.data.some(c => c.complaint_code === 'CF-1001');
  assert(cf1001Preserved, 'CF-1001 is permanently preserved in Water Department queue!');

  console.log('\n================================================================');
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
