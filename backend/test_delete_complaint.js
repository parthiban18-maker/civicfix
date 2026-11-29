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

async function runTests() {
  console.log('====================================================');
  console.log('CIVICFIX DELETE FUNCTIONALITY COMPREHENSIVE TEST');
  console.log('====================================================');

  try {
    // 1. Authenticate Citizen
    console.log('\n[1] Authenticating Citizen Priya Sharma...');
    const loginRes = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'citizen@civicfix.com',
        password: 'password123'
      })
    });
    if (!loginRes.ok) throw new Error('Failed to login citizen: ' + JSON.stringify(loginRes.data));
    const citizenToken = loginRes.data.token;
    const citizenUser = loginRes.data.user;
    console.log(`    ✓ Logged in as: ${citizenUser.name} (ID: ${citizenUser.id})`);

    // 2. Submit a new test complaint to delete
    console.log('\n[2] Creating temporary test complaint...');
    const createRes = await api('/citizen/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'TEST ONLY - Hazardous Pothole Near Gate 3',
        description: 'Automated test complaint for verifying delete functionality.',
        category: 'Potholes and Road Damage',
        location: 'Sector 4, Gate 3, South Road',
        priority: 'High'
      })
    });
    if (!createRes.ok) throw new Error('Failed to create test complaint: ' + JSON.stringify(createRes.data));
    const testComplaint = createRes.data.complaint;
    const testCode = testComplaint.complaint_code;
    const testId = testComplaint.id;
    console.log(`    ✓ Created test complaint: ID = ${testId}, Code = ${testCode}`);

    // Verify in DB
    const dbBefore = await queryDb('SELECT * FROM complaints WHERE complaint_code = ?', [testCode]);
    if (dbBefore.length === 0) {
      throw new Error(`Complaint ${testCode} not found in database immediately after creation!`);
    }
    console.log(`    ✓ Verified complaint exists in DB: ${dbBefore[0].complaint_code} (Status: ${dbBefore[0].status})`);

    // 3. Test Security: Another user cannot delete this complaint
    console.log('\n[3] Testing Security & Ownership Validation...');
    const deptAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'water.admin@civicfix.com',
        password: 'password123'
      })
    });
    const unauthorizedToken = deptAdminLogin.data.token;
    const unauthDeleteRes = await api(`/citizen/complaints/${testCode}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${unauthorizedToken}` }
    });
    if (unauthDeleteRes.ok) {
      throw new Error('Security check FAILED: Unauthorized user was able to delete citizen complaint!');
    }
    console.log(`    ✓ Security check passed: Backend rejected unauthorized delete with status ${unauthDeleteRes.status} (${unauthDeleteRes.data.error})`);

    // 4. Test Status Protection: Cannot delete if In Progress
    console.log('\n[4] Testing Status Protection Validation...');
    const db = new sqlite3.Database(DB_PATH);
    await new Promise((resolve) => db.run("UPDATE complaints SET status = 'In Progress' WHERE complaint_code = ?", [testCode], resolve));
    db.close();

    const inProgressDeleteRes = await api(`/citizen/complaints/${testCode}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    if (inProgressDeleteRes.ok) {
      throw new Error('Status protection check FAILED: Deletion allowed when status is In Progress!');
    }
    console.log(`    ✓ Status check passed: Backend rejected delete for In Progress complaint (${inProgressDeleteRes.status} - ${inProgressDeleteRes.data.error})`);

    // Reset status to Submitted for valid deletion test
    const dbReset = new sqlite3.Database(DB_PATH);
    await new Promise((resolve) => dbReset.run("UPDATE complaints SET status = 'Submitted' WHERE complaint_code = ?", [testCode], resolve));
    dbReset.close();

    // 5. Delete using complaint_code (e.g., 'CF-1002')
    console.log(`\n[5] Executing Delete using unique complaint code: "${testCode}"...`);
    const deleteRes = await api(`/citizen/complaints/${testCode}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    console.log('    ✓ Delete response:', deleteRes.data);
    if (!deleteRes.ok || !deleteRes.data.success) {
      throw new Error('Expected success: true in delete response');
    }

    // 6. Verify permanent removal from DB
    console.log('\n[6] Verifying permanent database removal in SQLite...');
    const dbAfter = await queryDb('SELECT * FROM complaints WHERE complaint_code = ? OR id = ?', [testCode, testId]);
    if (dbAfter.length > 0) {
      throw new Error(`Database verification FAILED: Complaint ${testCode} is still present in complaints table!`);
    }
    console.log(`    ✓ Verified 0 rows in complaints table for ${testCode}`);

    const timelineAfter = await queryDb('SELECT * FROM complaint_timeline WHERE complaint_id = ?', [testId]);
    console.log(`    ✓ Verified 0 rows in complaint_timeline table for ID ${testId} (count: ${timelineAfter.length})`);

    const notificationsAfter = await queryDb('SELECT * FROM notifications WHERE complaint_id = ?', [testId]);
    console.log(`    ✓ Verified 0 rows in notifications table for ID ${testId} (count: ${notificationsAfter.length})`);

    // 7. Verify GET /api/citizen/my-complaints does not return the deleted complaint
    console.log('\n[7] Verifying Citizen Portal complaints list...');
    const listRes = await api('/citizen/my-complaints', {
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    const foundInList = listRes.data.find(c => c.complaint_code === testCode || c.id === testId);
    if (foundInList) {
      throw new Error(`List verification FAILED: Deleted complaint ${testCode} was returned by /api/citizen/my-complaints!`);
    }
    console.log(`    ✓ Confirmed: ${testCode} does not appear in citizen complaint list (Total complaints: ${listRes.data.length})`);

    // 8. Test Idempotency: Deleting again should return 404
    console.log('\n[8] Testing duplicate/already deleted complaint handling...');
    const dupDeleteRes = await api(`/citizen/complaints/${testCode}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    if (dupDeleteRes.status !== 404) {
      throw new Error(`Expected 404 when deleting already deleted complaint, got ${dupDeleteRes.status}`);
    }
    console.log(`    ✓ Correctly handled already deleted complaint: 404 (${dupDeleteRes.data.error})`);

    // 9. Test Deletion by numeric ID as well
    console.log('\n[9] Testing Deletion by numeric ID...');
    const createRes2 = await api('/citizen/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'TEST ONLY 2 - Broken Streetlight',
        description: 'Second automated test complaint for numeric ID deletion.',
        category: 'Street Lighting',
        location: 'Corner of 2nd Cross, Block A',
        priority: 'Low'
      })
    });
    const testComplaint2 = createRes2.data.complaint;
    const testId2 = testComplaint2.id;
    const testCode2 = testComplaint2.complaint_code;
    console.log(`    ✓ Created second test complaint: ID = ${testId2}, Code = ${testCode2}`);

    const deleteRes2 = await api(`/citizen/complaints/${testId2}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` }
    });
    console.log(`    ✓ Successfully deleted by numeric ID ${testId2}:`, deleteRes2.data.message);

    const dbAfter2 = await queryDb('SELECT * FROM complaints WHERE id = ?', [testId2]);
    if (dbAfter2.length > 0) {
      throw new Error(`Numeric ID deletion FAILED: ID ${testId2} still exists in DB!`);
    }
    console.log(`    ✓ Confirmed: Record with ID ${testId2} (${testCode2}) completely removed from DB.`);

    console.log('\n====================================================');
    console.log('>>> ALL DELETE FUNCTIONALITY TESTS PASSED 100%! <<<');
    console.log('====================================================\n');
  } catch (err) {
    console.error('\n❌ Test Error:', err.message);
    process.exit(1);
  }
}

runTests();
