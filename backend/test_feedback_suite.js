const http = require('http');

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

async function runTestSuite() {
  console.log('====================================================');
  console.log('🧪 RUNNING CITIZEN FEEDBACK & WORKER RATING TEST SUITE');
  console.log('====================================================\n');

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

  try {
    // 1. Authenticate All Roles
    console.log('--- Step 1: Authentication ---');
    const citizenLogin = await request('POST', '/auth/login', { email: 'citizen@civicfix.com', password: 'password123' });
    assert(citizenLogin.status === 200 && citizenLogin.data.token, 'Citizen logged in successfully');
    const citizenToken = citizenLogin.data.token;
    const citizenUser = citizenLogin.data.user;

    const workerLogin = await request('POST', '/auth/login', { email: 'worker@civicfix.com', password: 'password123' });
    assert(workerLogin.status === 200 && workerLogin.data.token, 'Worker logged in successfully');
    const workerToken = workerLogin.data.token;
    const workerUser = workerLogin.data.user;

    const superAdminLogin = await request('POST', '/auth/login', { email: 'superadmin@civicfix.com', password: 'password123' });
    assert(superAdminLogin.status === 200 && superAdminLogin.data.token, 'Super Admin logged in successfully');
    const adminToken = superAdminLogin.data.token;

    // 2. Submit a real test complaint
    console.log('\n--- Step 2: Complaint Submission & Early Review Prevention ---');
    const createRes = await request('POST', '/citizen/complaints', {
      title: 'Automated Test: Pothole Rating Verification',
      description: 'Testing worker rating and citizen feedback system end-to-end.',
      category: 'Pothole & Road Damage',
      location: 'MG Road Junction Test Area'
    }, citizenToken);
    assert(createRes.status === 201 && createRes.data.complaint, 'Test complaint created');
    const complaint = createRes.data.complaint;

    // 3. Attempt review before resolution -> Must be blocked (HTTP 400)
    const earlyReview = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, {
      worker_id: workerUser.id,
      overall_rating: 5,
      comments: 'Premature review'
    }, citizenToken);
    assert(earlyReview.status === 400, 'Blocked feedback submission on un-resolved complaint (HTTP 400)');

    // 4. Check eligibility before resolution -> eligible should be false
    const eligibilityPre = await request('GET', `/citizen/complaints/${complaint.id}/feedback-eligibility`, null, citizenToken);
    assert(eligibilityPre.status === 200 && eligibilityPre.data.eligible === false, 'Eligibility correctly returns false before resolution');

    // 5. Assign Worker
    console.log('\n--- Step 3: Worker Assignment & Resolution Workflow ---');
    const assignRes = await request('POST', `/admin/complaints/${complaint.id}/assign`, {
      worker_id: workerUser.id,
      deadline_hours: 4,
      instructions: 'Conduct immediate repair'
    }, adminToken);
    assert(assignRes.status === 200, 'Assigned worker to complaint');

    // 6. Worker starts and completes work
    const startRes = await request('PATCH', `/worker/tasks/${complaint.id}/status`, {
      status: 'In Progress',
      notes: 'Crew dispatched on site.'
    }, workerToken);
    assert(startRes.status === 200, 'Worker updated task to In Progress');

    // 7. Verify resolution via Super Admin
    const verifyRes = await request('POST', `/admin/complaints/${complaint.id}/verify`, {
      decision: 'APPROVE',
      notes: 'Road repair verified compliant with municipal standards.'
    }, adminToken);
    assert(verifyRes.status === 200, 'Complaint officially verified and marked Resolved');

    // 8. Check eligibility after resolution -> eligible should be true
    console.log('\n--- Step 4: Eligibility Check & Security Validation ---');
    const eligibilityPost = await request('GET', `/citizen/complaints/${complaint.id}/feedback-eligibility`, null, citizenToken);
    assert(eligibilityPost.status === 200 && eligibilityPost.data.eligible === true, 'Feedback eligibility unlocked after resolution');
    assert(eligibilityPost.data.assigned_workers.length > 0, 'Assigned worker listed in eligibility response');
    assert(eligibilityPost.data.assigned_workers[0].id === workerUser.id, 'Assigned worker ID matches assigned technician');

    // 9. Unauthorized citizen attempt (e.g. Worker trying to submit citizen feedback)
    const unauthorizedAttempt = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, {
      worker_id: workerUser.id,
      overall_rating: 5
    }, workerToken);
    assert(unauthorizedAttempt.status === 403, 'Unauthorized reviewer blocked with HTTP 403');

    // 10. Attempt to rate worker NOT assigned to this complaint
    const invalidWorkerAttempt = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, {
      worker_id: 9999,
      overall_rating: 5
    }, citizenToken);
    assert(invalidWorkerAttempt.status === 400, 'Unassigned worker rating rejected with HTTP 400');

    // 11. Citizen submits complete individual worker feedback
    console.log('\n--- Step 5: Submitting Multi-Category Individual Worker Rating ---');
    const feedbackPayload = {
      worker_ratings: [
        {
          worker_id: workerUser.id,
          overall_rating: 5,
          behaviour_rating: 5,
          response_time_rating: 4,
          work_quality_rating: 5,
          professionalism_rating: 5,
          resolution_rating: 5,
          comments: 'Arun Kumar did an outstanding job repairing the pothole cleanly and safely!',
          sentiment: 'Positive'
        }
      ],
      overall_comment: 'Very pleased with the quick municipal turnaround.'
    };

    const submitFeedbackRes = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, feedbackPayload, citizenToken);
    assert(submitFeedbackRes.status === 200 && submitFeedbackRes.data.feedback, 'Citizen feedback submitted successfully');

    // 12. Prevent duplicate review
    const duplicateRes = await request('POST', `/citizen/complaints/${complaint.id}/feedback`, feedbackPayload, citizenToken);
    assert(duplicateRes.status === 400, 'Duplicate feedback blocked with HTTP 400');

    // 13. Verify Worker Dashboard performance endpoint
    console.log('\n--- Step 6: Worker Performance Endpoint (Role-Protected) ---');
    const workerPerfRes = await request('GET', '/worker/my-performance', null, workerToken);
    assert(workerPerfRes.status === 200, 'Worker retrieved their own performance');
    assert(workerPerfRes.data.overview.total_reviews >= 1, `Worker total reviews >= 1 (got ${workerPerfRes.data.overview.total_reviews})`);
    assert(workerPerfRes.data.overview.average_rating >= 4.0, `Worker average rating calculated correctly (${workerPerfRes.data.overview.average_rating})`);
    assert(workerPerfRes.data.categories.work_quality >= 4.0, `Category rating for work_quality verified (${workerPerfRes.data.categories.work_quality})`);
    assert(workerPerfRes.data.reviews.length >= 1, 'Worker reviews list includes the submitted review');

    // Citizen attempting to access worker performance -> HTTP 403
    const citizenWorkerPerf = await request('GET', '/worker/my-performance', null, citizenToken);
    assert(citizenWorkerPerf.status === 403, 'Citizen blocked from worker performance endpoint (HTTP 403)');

    // 14. Super Admin Feedback Overview
    console.log('\n--- Step 7: Super Admin Dashboard Endpoints ---');
    const overviewRes = await request('GET', '/superadmin/feedback/overview', null, adminToken);
    assert(overviewRes.status === 200, 'Super Admin retrieved feedback overview');
    assert(overviewRes.data.total_reviews >= 1, `Overview total reviews >= 1 (got ${overviewRes.data.total_reviews})`);
    assert(overviewRes.data.workers_reviewed >= 1, `Overview workers reviewed >= 1 (got ${overviewRes.data.workers_reviewed})`);
    assert(overviewRes.data.positive_reviews >= 1, 'Overview positive reviews count >= 1');

    // 15. Super Admin Feedback Records Table
    const tableRes = await request('GET', '/superadmin/feedback', null, adminToken);
    assert(tableRes.status === 200 && Array.isArray(tableRes.data), 'Super Admin retrieved feedback records table');
    const foundRecord = tableRes.data.find(r => r.complaint_id === complaint.id);
    assert(foundRecord !== undefined, 'Found newly submitted feedback record in table');
    if (foundRecord) {
      assert(foundRecord.worker_name === workerUser.name, `Record worker name matches (${foundRecord.worker_name})`);
      assert(foundRecord.citizen_name === citizenUser.name, `Record citizen name matches (${foundRecord.citizen_name})`);
      assert(foundRecord.overall_rating === 5, 'Record rating matches 5 stars');
      assert(foundRecord.sentiment === 'Positive', 'Record sentiment is Positive');
    }

    // 16. Super Admin Filters
    const filterRatingRes = await request('GET', '/superadmin/feedback?rating=5', null, adminToken);
    assert(filterRatingRes.status === 200 && filterRatingRes.data.some(r => r.complaint_id === complaint.id), 'Filter by rating=5 works');

    const filterSearchRes = await request('GET', `/superadmin/feedback?search=${encodeURIComponent(workerUser.name)}`, null, adminToken);
    assert(filterSearchRes.status === 200 && filterSearchRes.data.some(r => r.complaint_id === complaint.id), 'Search by worker name works');

    // 17. Super Admin Individual Worker Drilldown
    const workerDrilldown = await request('GET', `/superadmin/feedback/worker/${workerUser.id}`, null, adminToken);
    assert(workerDrilldown.status === 200, 'Super Admin retrieved individual worker drilldown');
    assert(workerDrilldown.data.worker.name === workerUser.name, 'Worker name matches drilldown record');
    assert(workerDrilldown.data.average_star_rating >= 4.0, 'Average star rating matches in drilldown');
    assert(workerDrilldown.data.review_history.length >= 1, 'Review history present in worker drilldown');

    // 18. Super Admin Feedback Analytics
    const analyticsRes = await request('GET', '/superadmin/feedback/analytics', null, adminToken);
    assert(analyticsRes.status === 200, 'Super Admin retrieved feedback analytics');
    assert(analyticsRes.data.department_ratings.length > 0, 'Department ratings present in analytics');
    assert(analyticsRes.data.worker_rankings.length > 0, 'Worker rankings present in analytics');
    assert(analyticsRes.data.satisfaction.satisfaction_rate >= 0, `Satisfaction rate calculated (${analyticsRes.data.satisfaction.satisfaction_rate}%)`);

    // 19. Verify Notifications
    console.log('\n--- Step 8: Notifications Verification ---');
    const workerNotifs = await request('GET', '/notifications', null, workerToken);
    assert(workerNotifs.status === 200, 'Worker retrieved notifications');
    const workerHasFeedbackNotif = workerNotifs.data.some(n => n.title.includes('Feedback Received') || n.message.includes(complaint.complaint_code));
    assert(workerHasFeedbackNotif, 'Reviewed worker received immediate notification of citizen rating');

    const adminNotifs = await request('GET', '/notifications', null, adminToken);
    assert(adminNotifs.status === 200, 'Super Admin retrieved notifications');
    const adminHasFeedbackNotif = adminNotifs.data.some(n => n.title.includes('Citizen Feedback') || n.message.includes(complaint.complaint_code));
    assert(adminHasFeedbackNotif, 'Super Admin received notification of submitted citizen feedback');

    // 20. Clean up test data
    console.log('\n--- Step 9: Cleanup Test Data ---');
    const sqlite3 = require('sqlite3').verbose();
    const path = require('path');
    const testDb = new sqlite3.Database(path.join(__dirname, 'civicfix.db'));
    await new Promise((res) => {
      testDb.serialize(() => {
        testDb.run('DELETE FROM worker_feedback WHERE complaint_id = ?', [complaint.id]);
        testDb.run('DELETE FROM citizen_reviews WHERE complaint_id = ?', [complaint.id]);
        testDb.run('DELETE FROM complaint_timeline WHERE complaint_id = ?', [complaint.id]);
        testDb.run('DELETE FROM notifications WHERE complaint_id = ?', [complaint.id]);
        testDb.run('DELETE FROM complaints WHERE id = ?', [complaint.id]);
        testDb.close(res);
      });
    });
    console.log('  🧹 Cleaned up test complaint and test feedback records from database.');

    console.log('\n====================================================');
    console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('====================================================\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test suite runtime error:', err);
    process.exit(1);
  }
}

runTestSuite();
