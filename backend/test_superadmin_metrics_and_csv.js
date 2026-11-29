const http = require('http');

async function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:5000${path}`, options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        }
      });
    });
    req.on('error', reject);
    if (options.body) req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    req.end();
  });
}

async function runTest() {
  console.log('Testing Super Admin Overview & Endpoints...');

  // 1. Login as Super Admin via demo login
  const loginRes = await request('/api/auth/demo-login/super-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });

  if (loginRes.status !== 200 || !loginRes.body.token) {
    console.error('Super Admin demo login failed:', loginRes);
    process.exit(1);
  }

  const token = loginRes.body.token;
  console.log('  [PASS] Super Admin logged in successfully.');

  // 2. Fetch Overview
  const overviewRes = await request('/api/superadmin/overview', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });

  if (overviewRes.status !== 200) {
    console.error('Overview request failed:', overviewRes);
    process.exit(1);
  }

  const { metrics, departments, categories } = overviewRes.body;
  console.log('  [PASS] Fetched /api/superadmin/overview');
  console.log('  Metrics:', {
    total: metrics.total_complaints,
    pending: metrics.pending_complaints,
    active: metrics.active_complaints,
    solved: metrics.solved_complaints,
    overdue: metrics.overdue,
    resolution_rate: `${metrics.resolution_rate}%`
  });

  // Check metrics properties
  if (
    typeof metrics.total_complaints !== 'number' ||
    typeof metrics.pending_complaints !== 'number' ||
    typeof metrics.active_complaints !== 'number' ||
    typeof metrics.solved_complaints !== 'number' ||
    typeof metrics.overdue !== 'number' ||
    typeof metrics.resolution_rate !== 'number'
  ) {
    console.error('Missing expected metrics properties');
    process.exit(1);
  }
  console.log('  [PASS] All 6 summary metrics are numeric and present.');

  // Check department consistency: pending + active + resolved === total_issues
  let allDeptsConsistent = true;
  for (const dept of departments) {
    const sum = dept.pending + dept.active + dept.resolved;
    if (sum !== dept.total_issues) {
      console.error(`Mismatch in department ${dept.name}: pending(${dept.pending}) + active(${dept.active}) + resolved(${dept.resolved}) !== total(${dept.total_issues})`);
      allDeptsConsistent = false;
    }
  }

  if (allDeptsConsistent) {
    console.log(`  [PASS] All ${departments.length} departments have mathematically consistent status counts: pending + active + resolved === total_issues.`);
  } else {
    process.exit(1);
  }

  // 3. Test complaints endpoint for CSV export
  const complaintsRes = await request('/api/superadmin/complaints', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });

  if (complaintsRes.status !== 200 || !Array.isArray(complaintsRes.body)) {
    console.error('Failed to fetch complaints list:', complaintsRes);
    process.exit(1);
  }

  console.log(`  [PASS] Complaints list fetched: ${complaintsRes.body.length} complaints returned.`);
  console.log('ALL BACKEND CHECKS PASSED SUCCESSFULLY!');
}

runTest().catch(err => {
  console.error(err);
  process.exit(1);
});
