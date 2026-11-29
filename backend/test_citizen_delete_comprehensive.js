// test_citizen_delete_comprehensive.js
// Verification of all Citizen Complaint Deletion rules and security constraints

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const http = require('http');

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

function runDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(DB_PATH);
    db.run(sql, params, function (err) {
      db.close();
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function request(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, raw: body });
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
  console.log(' CIVICFIX CITIZEN COMPLAINT DELETION VALIDATION SUITE');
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
    // 1. Authenticate Citizen 1 (Priya Sharma) and Citizen 2 (parth)
    console.log('TEST 1: Authenticate Genuine Citizens');
    const cit1Res = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/citizen',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { userId: 1 });
    assert(cit1Res.status === 200, 'Citizen 1 (Priya Sharma) authenticated');
    const token1 = cit1Res.body.token;

    const cit2Res = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/demo-login/citizen',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { userId: 64 });
    assert(cit2Res.status === 200, 'Citizen 2 (parth) authenticated');
    const token2 = cit2Res.body.token;

    // 2. Submit an eligible early status complaint for Citizen 1
    console.log('\nTEST 2: Citizen Creates Temporary Deletable Complaint');
    const createRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/citizen/complaints',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token1}`
      }
    }, {
      title: 'Temporary Pothole Test For Deletion',
      category: 'Potholes and Road Damage',
      description: 'Temporary complaint testing delete permissions.',
      location: '12th Cross, Indiranagar',
      priority: 'Low'
    });
    assert(createRes.status === 201, 'Citizen 1 submitted complaint in early status');
    const complaint = createRes.body.complaint;
    const complaintId = complaint.id;
    const complaintCode = complaint.complaint_code;
    assert(complaint.status === 'Submitted' && !complaint.assigned_worker_id, 'Complaint is in eligible unassigned status');

    // 3. Security: Citizen 2 attempts to delete Citizen 1's complaint (Must Be Rejected with 403 Forbidden)
    console.log('\nTEST 3: Cross-User Ownership Validation (Citizen 2 cannot delete Citizen 1 complaint)');
    const crossDeleteRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/citizen/complaints/${complaintCode}`,
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token2}` }
    });
    assert(crossDeleteRes.status === 403, 'Cross-user deletion rejected with HTTP 403 Forbidden');

    // 4. Security: Anonymous / Unauthorized request rejected with 401/403
    console.log('\nTEST 4: Direct Unauthenticated API Request Rejected');
    const unauthRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/citizen/complaints/${complaintCode}`,
      method: 'DELETE'
    });
    assert(unauthRes.status === 401 || unauthRes.status === 403, 'Unauthenticated deletion request rejected');

    // 5. Status Protection: Cannot delete if Assigned to technician
    console.log('\nTEST 5: Status Protection: Assigned Complaint Cannot Be Deleted');
    await runDb("UPDATE complaints SET status = 'Assigned', assigned_worker_id = 1 WHERE id = ?", [complaintId]);
    const assignedDeleteRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/citizen/complaints/${complaintCode}`,
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    assert(assignedDeleteRes.status === 400, 'Assigned complaint deletion rejected with HTTP 400');
    assert(assignedDeleteRes.body.error && assignedDeleteRes.body.error.includes('technician has already been assigned'), 'Helpful explanation provided for assigned status');

    // 6. Status Protection: Cannot delete if In Progress
    console.log('\nTEST 6: Status Protection: In Progress Complaint Cannot Be Deleted');
    await runDb("UPDATE complaints SET status = 'In Progress' WHERE id = ?", [complaintId]);
    const inProgressDeleteRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/citizen/complaints/${complaintCode}`,
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    assert(inProgressDeleteRes.status === 400, 'In Progress complaint deletion rejected with HTTP 400');

    // 7. Reset to Submitted & execute valid deletion by owner
    console.log('\nTEST 7: Citizen Deletes Own Eligible Complaint');
    await runDb("UPDATE complaints SET status = 'Submitted', assigned_worker_id = NULL WHERE id = ?", [complaintId]);
    
    // Check initial counts
    const listBefore = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/citizen/my-complaints',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    const countBefore = listBefore.body.length;

    const validDeleteRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/citizen/complaints/${complaintCode}`,
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    assert(validDeleteRes.status === 200 && validDeleteRes.body.success === true, 'Owner successfully deleted complaint with HTTP 200');

    // 8. Verify complaint disappeared from citizen list and counts decreased
    console.log('\nTEST 8: Dashboard Consistency & Complaint Disappearance');
    const listAfter = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/citizen/my-complaints',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    assert(listAfter.body.length === countBefore - 1, `Active complaint count decreased from ${countBefore} to ${listAfter.body.length}`);
    const found = listAfter.body.find(c => c.id === complaintId || c.complaint_code === complaintCode);
    assert(!found, 'Deleted complaint completely absent from active list');

    // 9. Verify database cascading cleanup and audit logging
    console.log('\nTEST 9: Database Cleanup & Audit Trail Verification');
    const dbRow = await queryDb('SELECT * FROM complaints WHERE id = ?', [complaintId]);
    assert(dbRow.length === 0, 'Complaint record permanently removed from complaints table');
    const timelineRows = await queryDb('SELECT * FROM complaint_timeline WHERE complaint_id = ?', [complaintId]);
    assert(timelineRows.length === 0, 'Cascade cleaned complaint_timeline table');

    const auditRow = await queryDb("SELECT * FROM audit_logs WHERE action = 'CITIZEN_DELETE_COMPLAINT' ORDER BY id DESC LIMIT 1");
    assert(auditRow.length > 0 && auditRow[0].details.includes(complaintCode), 'Deletion action preserved in system audit log');

    // 10. Alias Route Test: /api/complaints/:id
    console.log('\nTEST 10: Alias Route /api/complaints/:id');
    const createRes2 = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/citizen/complaints',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token1}`
      }
    }, {
      title: 'Temporary Alias Test For Deletion',
      category: 'Street Lighting',
      description: 'Testing alias route deletion.',
      location: 'Main Ring Road',
      priority: 'Low'
    });
    const c2 = createRes2.body.complaint;
    const aliasDeleteRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: `/api/complaints/${c2.complaint_code}`,
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    assert(aliasDeleteRes.status === 200, 'Alias route /api/complaints/:id successfully deleted complaint');

    console.log('\n===============================================================');
    console.log(` SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log('===============================================================');

    if (failed > 0) process.exit(1);
    else process.exit(0);

  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
}

run();
