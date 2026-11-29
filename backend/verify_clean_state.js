const http = require('http');

const BASE_URL = 'http://localhost:5000';

function request(method, pathUrl, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathUrl, BASE_URL);
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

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
    req.end();
  });
}

async function verify() {
  console.log('=== VERIFYING POST-CLEANUP EMPTY STATE ACROSS ALL 4 ROLES ===\n');

  // 1. Citizen
  const citLogin = await request('POST', '/api/auth/demo-login/citizen');
  console.log('1. Citizen Login:', citLogin.status === 200 ? 'SUCCESS' : 'FAILED', `(${citLogin.data.user.name})`);
  const citComplaints = await request('GET', '/api/citizen/my-complaints', citLogin.data.token);
  console.log('   Citizen Complaints Count:', citComplaints.data.length, '(Expected: 0)');

  // 2. Department Admin
  const admLogin = await request('POST', '/api/auth/demo-login/department-admin');
  console.log('\n2. Department Admin Login:', admLogin.status === 200 ? 'SUCCESS' : 'FAILED', `(${admLogin.data.user.name})`);
  const admComplaints = await request('GET', '/api/admin/complaints', admLogin.data.token);
  console.log('   Department Admin Complaints Count:', admComplaints.data.length, '(Expected: 0)');

  // 3. Worker
  const wrkLogin = await request('POST', '/api/auth/demo-login/worker');
  console.log('\n3. Worker Login:', wrkLogin.status === 200 ? 'SUCCESS' : 'FAILED', `(${wrkLogin.data.user.name})`);
  const wrkTasks = await request('GET', '/api/worker/tasks', wrkLogin.data.token);
  console.log('   Worker Dispatched Tasks Count:', wrkTasks.data.length, '(Expected: 0)');

  // 4. Super Admin
  const supLogin = await request('POST', '/api/auth/demo-login/super-admin');
  console.log('\n4. Super Admin Login:', supLogin.status === 200 ? 'SUCCESS' : 'FAILED', `(${supLogin.data.user.name})`);
  const supComplaints = await request('GET', '/api/superadmin/complaints', supLogin.data.token);
  console.log('   Super Admin All Complaints Count:', supComplaints.data.length, '(Expected: 0)');
  const supOverdue = await request('GET', '/api/superadmin/overdue-monitoring', supLogin.data.token);
  console.log('   Super Admin Overdue Complaints Count:', supOverdue.data.length, '(Expected: 0)');
  const supFeedback = await request('GET', '/api/superadmin/feedback', supLogin.data.token);
  console.log('   Super Admin Reviews Count:', supFeedback.data.length, '(Expected: 0)');
  const supOverview = await request('GET', '/api/superadmin/overview', supLogin.data.token);
  console.log('   Super Admin Metrics Overview:', {
    total_complaints: supOverview.data.metrics.total_complaints,
    open_complaints: supOverview.data.metrics.open_complaints,
    resolved: supOverview.data.metrics.resolved,
    overdue: supOverview.data.metrics.overdue,
    active_departments: (supOverview.data.departments || []).length,
    registered_workers: supOverview.data.metrics.registered_workers
  });

  console.log('\n=============================================================');
  if (
    citComplaints.data.length === 0 &&
    admComplaints.data.length === 0 &&
    wrkTasks.data.length === 0 &&
    supComplaints.data.length === 0 &&
    supOverdue.data.length === 0 &&
    supFeedback.data.length === 0 &&
    supOverview.data.metrics.total_complaints === 0
  ) {
    console.log('✅ ALL ROLES VERIFIED: 0 dummy complaints visible. System is 100% clean!');
  } else {
    console.error('❌ Residual complaints found!');
    process.exit(1);
  }
}

verify().catch(console.error);
