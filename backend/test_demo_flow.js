// Automated test script for Faculty Demonstration (Part 10)
const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:5000';

function request(method, pathUrl, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathUrl, BASE_URL);
    const headers = {};
    let postData = null;

    if (data) {
      postData = JSON.stringify(data);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(postData);
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(url, {
      method,
      headers
    }, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

function uploadMultipart(method, pathUrl, fields = {}, fileField = null, filePath = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathUrl, BASE_URL);
    const boundary = '----CivicFixFormBoundary' + Date.now();
    const headers = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const chunks = [];

    // Add string fields
    for (const [key, value] of Object.entries(fields)) {
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
    }

    // Add file if present
    if (fileField && filePath && fs.existsSync(filePath)) {
      const filename = path.basename(filePath);
      const fileBuffer = fs.readFileSync(filePath);
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${filename}"\r\nContent-Type: image/jpeg\r\n\r\n`));
      chunks.push(fileBuffer);
      chunks.push(Buffer.from('\r\n'));
    }

    chunks.push(Buffer.from(`--${boundary}--\r\n`));
    const fullBody = Buffer.concat(chunks);
    headers['Content-Length'] = fullBody.length;

    const req = http.request(url, { method, headers }, (res) => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    req.write(fullBody);
    req.end();
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runDemoTest() {
  console.log('====================================================');
  console.log('CIVICFIX FACULTY DEMONSTRATION WORKFLOW TEST (PART 10)');
  console.log('====================================================\n');

  // STEP 1: Citizen Demo Login
  console.log('1. Authenticating as Citizen (Priya Sharma)...');
  const citLogin = await request('POST', '/api/auth/demo-login/citizen');
  if (citLogin.status !== 200) throw new Error('Citizen login failed: ' + JSON.stringify(citLogin.data));
  const citizenToken = citLogin.data.token;
  console.log('   ✓ Citizen Authenticated! User:', citLogin.data.user.name);

  // STEP 2: Citizen Submits Complaint
  console.log('\n2. Citizen Submitting New Complaint for Pothole on MG Road...');
  const newComplaintPayload = {
    title: 'Hazardous deep pothole on MG Road junction',
    description: 'Crater approx 2ft wide and 7 inches deep near metro pillar 142. Causing extreme risk for two-wheelers.',
    category: 'Potholes and Road Damage',
    location: 'MG Road Junction near Metro Pillar 142, Indiranagar',
    latitude: 12.9716,
    longitude: 77.5946
  };
  const submitRes = await request('POST', '/api/citizen/complaints', newComplaintPayload, citizenToken);
  if (submitRes.status !== 201) throw new Error('Complaint submission failed: ' + JSON.stringify(submitRes.data));
  const complaint = submitRes.data.complaint || submitRes.data;
  const complaintId = complaint.id;
  const complaintCode = complaint.complaint_code;
  console.log(`   ✓ Complaint Submitted Successfully!`);
  console.log(`     Database ID: ${complaintId} | Code: ${complaintCode} | Status: ${complaint.status}`);

  // STEP 3: Verify in Citizen My Complaints
  console.log('\n3. Verifying in Citizen My Complaints queue (FCFS)...');
  const myComplaints = await request('GET', '/api/citizen/my-complaints', null, citizenToken);
  const myRecord = myComplaints.data.find(c => c.id === complaintId);
  if (!myRecord) throw new Error('Complaint not found in citizen list!');
  console.log(`   ✓ Verified in Citizen Dashboard! Status: ${myRecord.status}, Submitted At (IST): ${myRecord.formatted_created}`);

  // STEP 4: Dept Admin Demo Login
  console.log('\n4. Authenticating as Roads Dept Admin (Rajesh Varma)...');
  const adminLogin = await request('POST', '/api/auth/demo-login/department-admin');
  if (adminLogin.status !== 200) throw new Error('Dept Admin login failed: ' + JSON.stringify(adminLogin.data));
  const adminToken = adminLogin.data.token;
  console.log('   ✓ Dept Admin Authenticated! User:', adminLogin.data.user.name);

  // STEP 5: Dept Admin Validates Complaint
  console.log('\n5. Dept Admin Validating Complaint Priority & Risk...');
  const validateRes = await request('PATCH', `/api/admin/complaints/${complaintId}/validate`, {
    priority: 'Critical',
    risk_level: 'Severe',
    department_id: 1,
    notes: 'Confirmed severe traffic hazard on primary arterial road.'
  }, adminToken);
  if (validateRes.status !== 200) throw new Error('Validation failed: ' + JSON.stringify(validateRes.data));
  console.log('   ✓ Validated! Priority: Critical | Risk: Severe');

  // STEP 6: Dept Admin Sets 5-second Test Deadline
  console.log('\n6. Dept Admin Setting 5-Second Demonstration Deadline...');
  const deadlineRes = await request('PATCH', `/api/admin/complaints/${complaintId}/deadline`, {
    durationMinutes: 0.0833, // 5 seconds
    reason: 'Faculty Live Demonstration of Overdue SLA Detection Engine'
  }, adminToken);
  if (deadlineRes.status !== 200) throw new Error('Setting deadline failed: ' + JSON.stringify(deadlineRes.data));
  console.log(`   ✓ Test Deadline Set: ${deadlineRes.data.deadline} (IST: ${deadlineRes.data.formatted_deadline})`);

  // STEP 7: Dept Admin Dispatches Worker (Arun Kumar)
  console.log('\n7. Dept Admin Dispatching Worker (Arun Kumar - Senior Field Tech)...');
  const assignRes = await request('POST', '/api/admin/assign', {
    complaint_id: complaintId,
    worker_id: 3, // Arun Kumar
    priority: 'Critical',
    instructions: 'Deploy cold-mix asphalt patch immediately with mobile compactor.'
  }, adminToken);
  if (assignRes.status !== 200) throw new Error('Worker assignment failed: ' + JSON.stringify(assignRes.data));
  console.log('   ✓ Worker Assigned! Complaint status transitioned to: Assigned');

  // STEP 8: Wait for SLA Deadline to elapse
  console.log('\n8. Waiting 6 seconds for resolution deadline to elapse...');
  for (let i = 6; i > 0; i--) {
    process.stdout.write(`   T-${i}s... `);
    await sleep(1000);
  }
  console.log('\n   Time elapsed! Deadline has passed.');

  // STEP 9: Super Admin Overdue Monitoring
  console.log('\n9. Authenticating as Super Admin (Dr. Ramesh Sundaram) to check Overdue Engine...');
  const superLogin = await request('POST', '/api/auth/demo-login/super-admin');
  if (superLogin.status !== 200) throw new Error('Super Admin login failed: ' + JSON.stringify(superLogin.data));
  const superToken = superLogin.data.token;
  console.log('   ✓ Super Admin Authenticated!');

  const overdueList = await request('GET', '/api/superadmin/overdue-monitoring', null, superToken);
  const overdueComplaint = overdueList.data.find(c => c.id === complaintId);
  if (!overdueComplaint) {
    throw new Error('Complaint was expected in Overdue Monitor list, but was not found!');
  }
  console.log(`   ✓ LIVE OVERDUE DETECTED by Backend Engine!`);
  console.log(`     Complaint: ${overdueComplaint.complaint_code} | Worker: ${overdueComplaint.worker_name}`);
  console.log(`     Deadline (IST): ${overdueComplaint.formatted_deadline}`);
  console.log(`     Overdue Duration: ${overdueComplaint.overdue_display}`);

  // STEP 10: Worker Demo Login
  console.log('\n10. Authenticating as Worker (Arun Kumar)...');
  const workerLogin = await request('POST', '/api/auth/demo-login/worker');
  if (workerLogin.status !== 200) throw new Error('Worker login failed: ' + JSON.stringify(workerLogin.data));
  const workerToken = workerLogin.data.token;
  console.log('   ✓ Worker Authenticated! Tasks query...');

  const workerTasks = await request('GET', '/api/worker/tasks', null, workerToken);
  const task = workerTasks.data.find(t => t.id === complaintId);
  if (!task) throw new Error('Task not found in worker assignment queue!');
  console.log(`   ✓ Task found in worker queue: ${task.complaint_code} | Status: ${task.status}`);

  // STEP 11: Worker updates status to In Progress
  console.log('\n11. Worker updates status to "In Progress"...');
  const inProgressRes = await request('PATCH', `/api/worker/tasks/${complaintId}/status`, {
    status: 'In Progress',
    notes: 'Arrived at site with asphalt compactor crew, cordoning off lane.'
  }, workerToken);
  if (inProgressRes.status !== 200) throw new Error('Worker status update failed: ' + JSON.stringify(inProgressRes.data));
  console.log('   ✓ Status updated to: In Progress');

  // STEP 12: Worker Submits Completion Evidence Photo
  console.log('\n12. Worker Submits Completion Proof Photo & Technical Notes...');
  const testProofPath = path.join(__dirname, '..', 'frontend', 'public', 'cat_pothole.jpg');
  const proofRes = await uploadMultipart(
    'POST',
    `/api/worker/tasks/${complaintId}/submit-evidence`,
    { notes: 'Pothole excavated to solid base, filled with dense asphalt mixture, compacted to road grade with vibratory roller. Curing complete and lane reopened.' },
    'proof',
    testProofPath,
    workerToken
  );
  if (proofRes.status !== 200) throw new Error('Submitting proof failed: ' + JSON.stringify(proofRes.data));
  console.log(`   ✓ Proof Submitted! New Status: ${proofRes.data.status} (Awaiting Verification)`);

  // STEP 13: Dept Admin Verifies Completion
  console.log('\n13. Dept Admin Reviews Proof and Verifies Completion...');
  const verifyRes = await request('POST', `/api/admin/complaints/${complaintId}/verify`, {
    decision: 'APPROVE',
    notes: 'Pothole patch inspected against quality specifications. Work approved.'
  }, adminToken);
  if (verifyRes.status !== 200) throw new Error('Verification failed: ' + JSON.stringify(verifyRes.data));
  console.log(`   ✓ Complaint Officially Verified! Message: ${verifyRes.data.message}`);

  // STEP 14: Confirm Complaint Leaves Active Overdue Count
  console.log('\n14. Checking Super Admin Overdue Monitoring Screen again...');
  const updatedOverdues = await request('GET', '/api/superadmin/overdue-monitoring', null, superToken);
  const stillOverdue = updatedOverdues.data.some(c => c.id === complaintId);
  if (stillOverdue) {
    throw new Error('Resolved complaint should NOT appear in active overdue monitoring list!');
  }
  console.log('   ✓ CONFIRMED: Complaint has left the active overdue queue!');

  // STEP 15: Citizen Submits Rating & Review
  console.log('\n15. Citizen Priya Sharma submits 5-star review...');
  const reviewRes = await request('POST', `/api/citizen/complaints/${complaintId}/review`, {
    rating: 5,
    comment: 'Super fast road repair! The crater was completely repaired and smooth. Excellent work by Arun Kumar!'
  }, citizenToken);
  if (reviewRes.status !== 200 && reviewRes.status !== 201) throw new Error('Submitting review failed: ' + JSON.stringify(reviewRes.data));
  console.log('   ✓ Citizen 5-Star Review Recorded!');

  // STEP 16: Super Admin Overview & Feedback
  console.log('\n16. Super Admin Overview & Citizen Feedback Inspection...');
  const feedbackList = await request('GET', '/api/superadmin/feedback', null, superToken);
  const reviewFound = feedbackList.data.find(r => r.complaint_id === complaintId);
  if (!reviewFound) throw new Error('Review not found in Super Admin feedback list!');
  console.log(`   ✓ Citizen Review attributed to Worker ${reviewFound.worker_name}: "${reviewFound.comment}" (${reviewFound.rating} Stars)`);

  const overview = await request('GET', '/api/superadmin/overview', null, superToken);
  const m = overview.data.metrics || {};
  console.log('\n   Super Admin System Overview Metrics:');
  console.log(`   - Total Complaints: ${m.total_complaints}`);
  console.log(`   - Verified Resolved: ${m.resolved}`);
  console.log(`   - Citizen Reviews: ${m.citizen_reviews}`);
  console.log(`   - Active Overdue Count: ${m.overdue}`);

  console.log('\n====================================================');
  console.log('🎉 ALL 16 FACULTY DEMONSTRATION STEPS PASSED 100%!');
  console.log('====================================================');
}

runDemoTest().catch(err => {
  console.error('\n❌ DEMO TEST FAILED:', err);
  process.exit(1);
});
