const http = require('http');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const API_HOST = 'localhost';
const API_PORT = 5000;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const data = body ? JSON.stringify(body) : null;
    if (data) headers['Content-Length'] = Buffer.byteLength(data);

    const req = http.request({
      hostname: API_HOST,
      port: API_PORT,
      path: `/api${path}`,
      method,
      headers
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (e) { json = raw; }
        resolve({ status: res.statusCode, data: json });
      });
    });

    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function runComprehensiveVerification() {
  console.log('================================================================');
  console.log('🌟 COMPREHENSIVE END-TO-END CITIZEN FEEDBACK & WORKER RATING TEST');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  let createdComplaintId = null;

  try {
    // 1. Role Logins
    console.log('--- Step 1: Multi-Role Authentication ---');
    const citizenAuth = await request('POST', '/auth/login', { email: 'citizen@civicfix.com', password: 'password123' });
    assert(citizenAuth.status === 200 && citizenAuth.data.token, 'Citizen logged in');
    const citToken = citizenAuth.data.token;
    const citUser = citizenAuth.data.user;

    const workerAuth = await request('POST', '/auth/login', { email: 'worker@civicfix.com', password: 'password123' });
    assert(workerAuth.status === 200 && workerAuth.data.token, 'Worker logged in');
    const wrkToken = workerAuth.data.token;
    const wrkUser = workerAuth.data.user;

    const deptAdminAuth = await request('POST', '/auth/login', { email: 'admin@civicfix.com', password: 'password123' });
    assert(deptAdminAuth.status === 200 && deptAdminAuth.data.token, 'Department Admin logged in');
    const deptToken = deptAdminAuth.data.token;
    const deptUser = deptAdminAuth.data.user;

    const superAdminAuth = await request('POST', '/auth/login', { email: 'superadmin@civicfix.com', password: 'password123' });
    assert(superAdminAuth.status === 200 && superAdminAuth.data.token, 'Super Admin logged in');
    const superToken = superAdminAuth.data.token;

    // 2. Complaint Submission
    console.log('\n--- Step 2: Complaint Submission & Status Controls ---');
    const compRes = await request('POST', '/citizen/complaints', {
      title: 'Water Pipe Rupture Near Sector 4 Market',
      description: 'Severe water leakage flooding the road, urgent municipal attention requested.',
      category: 'Water Supply & Leakage',
      location: 'Sector 4 Central Market Crossway'
    }, citToken);
    assert(compRes.status === 201 && compRes.data.complaint, 'Complaint created');
    const complaint = compRes.data.complaint;
    createdComplaintId = complaint.id;

    // 3. Early Rating Blocked (Pending)
    const earlyRate = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, {
      worker_ratings: [{ worker_id: wrkUser.id, overall_rating: 5 }]
    }, citToken);
    assert(earlyRate.status === 400, 'Blocked premature rating submission on Submitted complaint');

    // 4. Assign Worker Arun Kumar
    console.log('\n--- Step 3: Assignment & Resolution Lifecycle ---');
    const assignRes = await request('POST', `/admin/complaints/${complaint.id}/assign`, {
      worker_id: wrkUser.id,
      deadline_hours: 3,
      instructions: 'Conduct immediate hydraulic seal repair'
    }, deptToken);
    assert(assignRes.status === 200, 'Assigned worker to complaint');

    // Still cannot rate in Assigned status
    const assignedRate = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, {
      worker_ratings: [{ worker_id: wrkUser.id, overall_rating: 5 }]
    }, citToken);
    assert(assignedRate.status === 400, 'Blocked feedback while complaint status is Assigned');

    // 5. Worker updates to In Progress
    const inProgRes = await request('PATCH', `/worker/tasks/${complaint.id}/status`, {
      status: 'In Progress',
      notes: 'Hydraulic repair vehicle dispatched on location.'
    }, wrkToken);
    assert(inProgRes.status === 200, 'Task moved to In Progress');

    // Still cannot rate in In Progress status
    const inProgRate = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, {
      worker_ratings: [{ worker_id: wrkUser.id, overall_rating: 5 }]
    }, citToken);
    assert(inProgRate.status === 400, 'Blocked feedback while complaint status is In Progress');

    // 6. Verify Resolution by Admin -> marks Resolved
    const verifyRes = await request('POST', `/admin/complaints/${complaint.id}/verify`, {
      decision: 'APPROVE',
      notes: 'Hydraulic joint pressure tested and sealed to municipal standards.'
    }, deptToken);
    assert(verifyRes.status === 200, 'Complaint verified as Resolved');

    // Verify citizen received resolution notification
    const citNotifs = await request('GET', '/notifications', null, citToken);
    const hasResNotif = citNotifs.data.some(n => n.complaint_id === complaint.id && (n.title.includes('Resolved') || n.message.includes('RESOLVED')));
    assert(hasResNotif, 'Citizen received automated resolution notification inviting them to rate the crew');

    // 7. Check Eligibility
    console.log('\n--- Step 4: Feedback Eligibility Check ---');
    const eligRes = await request('GET', `/citizen/complaints/${complaint.id}/feedback-eligibility`, null, citToken);
    assert(eligRes.status === 200 && eligRes.data.eligible === true, 'Feedback eligibility unlocked after resolution');
    assert(eligRes.data.assigned_workers.some(w => w.id === wrkUser.id), 'Assigned worker Arun Kumar listed for rating');
    assert(eligRes.data.already_reviewed === false, 'already_reviewed is false before submission');

    // 8. Submit Feedback with 5 Categories
    console.log('\n--- Step 5: Citizen Submits Comprehensive Worker Feedback ---');
    const feedbackPayload = {
      worker_ratings: [
        {
          worker_id: wrkUser.id,
          overall_rating: 5,
          behaviour_rating: 5,
          response_time_rating: 4,
          work_quality_rating: 5,
          professionalism_rating: 5,
          resolution_rating: 5,
          comments: 'Arun Kumar acted swiftly and fixed the water rupture cleanly!',
          sentiment: 'Positive'
        }
      ],
      overall_comment: 'Outstanding municipal response time.'
    };

    const submitRes = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, feedbackPayload, citToken);
    assert(submitRes.status === 200 && submitRes.data.feedback, 'Feedback submitted and stored in worker_feedback');

    // Check duplicate review blocked
    const dupRes = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, feedbackPayload, citToken);
    assert(dupRes.status === 400, 'Duplicate citizen feedback blocked (HTTP 400)');

    // 9. Worker Dashboard Performance
    console.log('\n--- Step 6: Worker Performance Dashboard View ---');
    const perfRes = await request('GET', '/worker/my-performance', null, wrkToken);
    assert(perfRes.status === 200, 'Worker performance retrieved');
    assert(perfRes.data.overview.total_reviews >= 1, `Worker total reviews >= 1 (${perfRes.data.overview.total_reviews})`);
    assert(perfRes.data.overview.average_rating >= 4.0, `Worker average rating >= 4.0 (${perfRes.data.overview.average_rating})`);
    assert(perfRes.data.categories.work_quality >= 4.0, 'Category work_quality rating matches');
    assert(perfRes.data.reviews.some(r => r.complaint_id === complaint.id), 'Worker review list contains new citizen rating');

    // Worker notification check
    const wrkNotifs = await request('GET', '/notifications', null, wrkToken);
    const wrkHasNotif = wrkNotifs.data.some(n => n.complaint_id === complaint.id && (n.title.includes('Feedback') || n.message.includes('rated')));
    assert(wrkHasNotif, 'Reviewed worker received instant notification of citizen rating');

    // 10. Department Admin View
    console.log('\n--- Step 7: Department Admin Feedback Oversight ---');
    const deptFbRes = await request('GET', '/dept-admin/worker-feedback', null, deptToken);
    assert(deptFbRes.status === 200 && Array.isArray(deptFbRes.data), 'Department admin retrieved department worker feedback');
    const deptFound = deptFbRes.data.some(r => r.complaint_id === complaint.id && r.worker_id === wrkUser.id);
    assert(deptFound, 'Department admin feedback records include the newly submitted review');

    // 11. Super Admin Dashboard Oversight
    console.log('\n--- Step 8: Super Admin Dashboard Oversight ---');
    // Overview KPIs
    const saOverview = await request('GET', '/superadmin/feedback/overview', null, superToken);
    assert(saOverview.status === 200 && saOverview.data.total_reviews >= 1, 'Super Admin overview KPIs calculated');
    assert(saOverview.data.workers_reviewed >= 1, 'Workers reviewed count >= 1');
    assert(saOverview.data.positive_reviews >= 1, 'Positive reviews count >= 1');

    // Records Table with Search & Filters
    const saRecords = await request('GET', '/superadmin/feedback', null, superToken);
    assert(saRecords.status === 200 && Array.isArray(saRecords.data), 'Super Admin feedback table retrieved');
    const saFound = saRecords.data.find(r => r.complaint_id === complaint.id);
    assert(saFound !== undefined, 'New record found in Super Admin table');
    if (saFound) {
      assert(saFound.worker_name === wrkUser.name, 'Worker name matches');
      assert(saFound.citizen_name === citUser.name, 'Citizen name matches');
      assert(saFound.overall_rating === 5, 'Star rating is 5');
      assert(saFound.behaviour_rating === 5, 'Behaviour category rating is 5');
    }

    // Filter by rating 5
    const filterRes = await request('GET', '/superadmin/feedback?rating=5', null, superToken);
    assert(filterRes.status === 200 && filterRes.data.some(r => r.complaint_id === complaint.id), 'Filter rating=5 correctly returned record');

    // Individual Worker Drilldown
    const drilldown = await request('GET', `/superadmin/feedback/worker/${wrkUser.id}`, null, superToken);
    assert(drilldown.status === 200, 'Super Admin retrieved individual worker drilldown');
    assert(drilldown.data.worker.name === wrkUser.name, 'Drilldown worker name matches');
    assert(drilldown.data.category_ratings.work_quality >= 4.0, 'Category ratings present in worker drilldown');
    assert(drilldown.data.review_history.length >= 1, 'Review history present in worker drilldown');

    // Analytics Leaderboard & Department Rankings
    const analytics = await request('GET', '/superadmin/feedback/analytics', null, superToken);
    assert(analytics.status === 200, 'Super Admin retrieved feedback analytics');
    assert(analytics.data.department_ratings.length > 0, 'Department rankings calculated');
    assert(analytics.data.worker_rankings.length > 0, 'Worker performance rankings leaderboard calculated');
    assert(analytics.data.satisfaction.satisfaction_rate >= 0, `City-wide satisfaction rate calculated: ${analytics.data.satisfaction.satisfaction_rate}%`);

    // Super Admin notification check
    const saNotifs = await request('GET', '/notifications', null, superToken);
    const saHasNotif = saNotifs.data.some(n => n.complaint_id === complaint.id);
    assert(saHasNotif, 'Super Admin received notification of submitted feedback');

    // 12. Database Integrity Cleanup
    console.log('\n--- Step 9: Database Cleanup ---');
    const db = new sqlite3.Database(path.join(__dirname, 'civicfix.db'));
    await new Promise((res) => {
      db.serialize(() => {
        db.run('DELETE FROM worker_feedback WHERE complaint_id = ?', [complaint.id]);
        db.run('DELETE FROM citizen_reviews WHERE complaint_id = ?', [complaint.id]);
        db.run('DELETE FROM complaint_timeline WHERE complaint_id = ?', [complaint.id]);
        db.run('DELETE FROM notifications WHERE complaint_id = ?', [complaint.id]);
        db.run('DELETE FROM complaints WHERE id = ?', [complaint.id]);
        db.close(res);
      });
    });
    console.log('  🧹 Test complaint and feedback records cleaned up from database.');

    console.log('\n================================================================');
    console.log(`FINAL RESULT: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Fatal test error:', err);
    if (createdComplaintId) {
      try {
        const db = new sqlite3.Database(path.join(__dirname, 'civicfix.db'));
        db.serialize(() => {
          db.run('DELETE FROM worker_feedback WHERE complaint_id = ?', [createdComplaintId]);
          db.run('DELETE FROM citizen_reviews WHERE complaint_id = ?', [createdComplaintId]);
          db.run('DELETE FROM complaints WHERE id = ?', [createdComplaintId]);
          db.close();
        });
      } catch (e) {}
    }
    process.exit(1);
  }
}

runComprehensiveVerification();
