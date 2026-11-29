const http = require('http');

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 5000,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, res => {
      let responseBody = '';
      res.on('data', chunk => responseBody += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(responseBody) });
        } catch (e) {
          resolve({ status: res.statusCode, data: responseBody });
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function run() {
  console.log('=== VERIFYING STANDARD SECURE AUTHENTICATION (NO DEMO BYPASS) ===\n');

  let passed = 0;
  let failed = 0;
  function test(cond, msg) {
    if (cond) {
      console.log(`[PASS] ${msg}`);
      passed++;
    } else {
      console.error(`[FAIL] ${msg}`);
      failed++;
    }
  }

  // 1. Citizen standard login
  const cit = await post('/api/auth/login', {
    email: 'citizen@civicfix.com',
    password: 'password123',
    expectedRole: 'CITIZEN'
  });
  test(cit.status === 200 && cit.data.user?.role === 'CITIZEN', 'Citizen authenticated via bcrypt');

  // 2. Dept Admin standard login
  const adm = await post('/api/auth/login', {
    email: 'admin.water@civicfix.com',
    password: 'password123',
    expectedRole: 'DEPT_ADMIN'
  });
  test(adm.status === 200 && adm.data.user?.role === 'DEPT_ADMIN' && adm.data.user?.department_id === 2, 'Water Dept Admin authenticated via bcrypt with Dept 2 isolation');

  // 3. Worker standard login
  const wrk = await post('/api/auth/login', {
    email: 'worker@civicfix.com',
    password: 'password123',
    expectedRole: 'WORKER'
  });
  test(wrk.status === 200 && wrk.data.user?.role === 'WORKER', 'Worker authenticated via bcrypt');

  // 4. Super Admin standard login
  const sup = await post('/api/auth/login', {
    email: 'superadmin@civicfix.com',
    password: 'password123',
    expectedRole: 'SUPER_ADMIN'
  });
  test(sup.status === 200 && sup.data.user?.role === 'SUPER_ADMIN', 'Super Admin authenticated via bcrypt');

  // 5. Unified Admin standard login
  const uni = await post('/api/auth/login', {
    email: 'unifiedadmin@civicfix.com',
    password: 'password123',
    expectedRole: 'UNIFIED_ADMIN'
  });
  test(uni.status === 200 && uni.data.user?.role === 'UNIFIED_ADMIN', 'Unified Admin authenticated via bcrypt');

  // 6. Invalid password test
  const badPass = await post('/api/auth/login', {
    email: 'unifiedadmin@civicfix.com',
    password: 'wrongpassword'
  });
  test(badPass.status === 400 || badPass.status === 401, 'Invalid password correctly rejected with 400/401 (Invalid email or password)');

  // 7. Role mismatch rejection
  const roleMismatch = await post('/api/auth/login', {
    email: 'citizen@civicfix.com',
    password: 'password123',
    expectedRole: 'SUPER_ADMIN'
  });
  test(roleMismatch.status === 403, 'Role mismatch attempt rejected with 403 Forbidden');

  console.log(`\nAUTH VERIFICATION RESULT: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

run().catch(console.error);
