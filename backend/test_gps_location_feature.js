/**
 * Automated Verification Suite for CivicFix Live GPS Location Tracking
 * & Reverse Geocoding Feature
 */

const assert = require('assert');
const http = require('http');
const jwt = require('jsonwebtoken');

const JWT_SECRET = 'civicfix_secure_jwt_secret_key_2026';
const citizenToken = jwt.sign(
  { id: 1, role: 'CITIZEN', email: 'citizen@civicfix.gov.in', name: 'Ramesh Citizen' },
  JWT_SECRET,
  { expiresIn: '1h' }
);

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(`http://localhost:5000${path}`);
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    let payload = null;
    if (body) {
      payload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTestSuite() {
  console.log('=== CivicFix GPS Location & Reverse-Geocoding Test Suite ===\n');
  const createdTestComplaintIds = [];

  try {
    // 1. Unauthenticated Request Security Test
    console.log('Test 1: Unauthenticated access to /api/location/reverse-geocode');
    const unauthRes = await request('GET', '/api/location/reverse-geocode?lat=13.0827&lng=80.2707');
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must be rejected with 401');
    console.log('✓ PASS: Rejected unauthenticated reverse-geocoding request.\n');

    // 2. Missing Parameters Validation
    console.log('Test 2: Validation on missing lat/lng query parameters');
    const missingRes = await request('GET', '/api/location/reverse-geocode?lat=13.0827', null, citizenToken);
    assert.strictEqual(missingRes.status, 400, 'Missing lng must return 400');
    console.log('✓ PASS: Rejected missing parameter with 400.\n');

    // 3. Out-of-bounds Coordinates Validation
    console.log('Test 3: Coordinate bounds validation (e.g. lat > 90, lng < -180)');
    const invalidLatRes = await request('GET', '/api/location/reverse-geocode?lat=95.0&lng=80.0', null, citizenToken);
    assert.strictEqual(invalidLatRes.status, 400, 'Latitude > 90 must return 400');
    const invalidLngRes = await request('GET', '/api/location/reverse-geocode?lat=13.0&lng=-195.0', null, citizenToken);
    assert.strictEqual(invalidLngRes.status, 400, 'Longitude < -180 must return 400');
    console.log('✓ PASS: Coordinate range validation enforced correctly.\n');

    // 4. Real Reverse Geocoding with Address Formatting
    console.log('Test 4: Real reverse-geocoding resolution for Chennai coordinates (13.0827, 80.2707)');
    const geoRes = await request('GET', '/api/location/reverse-geocode?lat=13.0827&lng=80.2707', null, citizenToken);
    assert.strictEqual(geoRes.status, 200, 'Valid coordinates must return HTTP 200');
    assert.strictEqual(geoRes.body.success, true, 'Response must have success: true');
    assert(typeof geoRes.body.address === 'string' && geoRes.body.address.length > 0, 'Must return formatted human-readable address');
    assert(geoRes.body.address.includes('Chennai') || geoRes.body.address.includes('Tamil Nadu'), 'Address must contain expected locality');
    console.log(`✓ PASS: Resolved Address: "${geoRes.body.address}"`);
    console.log(`  Attribution: ${geoRes.body.attribution}\n`);

    // 5. Cache Verification
    console.log('Test 5: In-memory cache verification for subsequent requests');
    const cachedRes = await request('GET', '/api/location/reverse-geocode?lat=13.0827&lng=80.2707', null, citizenToken);
    assert.strictEqual(cachedRes.status, 200);
    assert.strictEqual(cachedRes.body.cached, true, 'Subsequent request must hit in-memory cache to respect OSM rate limits');
    console.log('✓ PASS: In-memory cache served response with zero external latency.\n');

    // 6. Option A: Complaint Submission with GPS Coordinates
    console.log('Test 6: Citizen complaint submission with GPS coordinates and accuracy');
    const gpsComplaintPayload = {
      title: 'Water pipe leak near central junction',
      category: 'Water Leakage',
      description: 'Major water leakage wasting potable water onto the road.',
      location: geoRes.body.address,
      latitude: 13.0827,
      longitude: 80.2707,
      location_accuracy: 14.5,
      location_capture_method: 'GPS',
      priority: 'High'
    };
    const gpsSubmitRes = await request('POST', '/api/citizen/complaints', gpsComplaintPayload, citizenToken);
    assert.strictEqual(gpsSubmitRes.status, 201, 'Complaint submission with GPS must return 201');
    assert(gpsSubmitRes.body.complaint && gpsSubmitRes.body.complaint.id, 'Complaint must have ID');
    const gpsComplaintId = gpsSubmitRes.body.complaint.id;
    createdTestComplaintIds.push(gpsComplaintId);

    assert.strictEqual(gpsSubmitRes.body.complaint.latitude, 13.0827, 'Latitude must be saved');
    assert.strictEqual(gpsSubmitRes.body.complaint.longitude, 80.2707, 'Longitude must be saved');
    assert.strictEqual(gpsSubmitRes.body.complaint.location_accuracy, 14.5, 'Location accuracy must be saved');
    assert.strictEqual(gpsSubmitRes.body.complaint.location_capture_method, 'GPS', 'Capture method must be GPS');
    console.log(`✓ PASS: Submitted complaint ${gpsSubmitRes.body.complaint.complaint_code} with GPS coordinates (${gpsSubmitRes.body.complaint.latitude}, ${gpsSubmitRes.body.complaint.longitude}).\n`);

    // 7. Verify Retrieval via Detailed Complaint Endpoint
    console.log(`Test 7: Verify complaint details endpoint (/api/complaints/${gpsComplaintId})`);
    const detailsRes = await request('GET', `/api/complaints/${gpsComplaintId}`, null, citizenToken);
    assert.strictEqual(detailsRes.status, 200, 'Complaint details must return 200');
    assert.strictEqual(detailsRes.body.location, geoRes.body.address, 'Human-readable address must match');
    assert.strictEqual(detailsRes.body.latitude, 13.0827, 'Stored latitude must match');
    assert.strictEqual(detailsRes.body.longitude, 80.2707, 'Stored longitude must match');
    assert.strictEqual(detailsRes.body.location_accuracy, 14.5, 'Stored accuracy must match');
    assert.strictEqual(detailsRes.body.location_capture_method, 'GPS', 'Stored capture method must match');
    console.log('✓ PASS: Complaint details endpoint returns persisted GPS coordinates and address.\n');

    // 8. Option B: Complaint Submission with Manual Location Only
    console.log('Test 8: Option B - Citizen complaint submission with manual address only');
    const manualComplaintPayload = {
      title: 'Broken street lamp post 12',
      category: 'Street Lighting',
      description: 'Lamp fixture flickering continuously at night.',
      location: '14 Anna Salai, Opposite Post Office, Chennai',
      priority: 'Low',
      location_capture_method: 'MANUAL'
    };
    const manualSubmitRes = await request('POST', '/api/citizen/complaints', manualComplaintPayload, citizenToken);
    assert.strictEqual(manualSubmitRes.status, 201, 'Manual complaint submission must return 201');
    const manualComplaintId = manualSubmitRes.body.complaint.id;
    createdTestComplaintIds.push(manualComplaintId);

    assert.strictEqual(manualSubmitRes.body.complaint.latitude, null, 'Manual submission latitude must be null');
    assert.strictEqual(manualSubmitRes.body.complaint.longitude, null, 'Manual submission longitude must be null');
    assert.strictEqual(manualSubmitRes.body.complaint.location_capture_method, 'MANUAL', 'Capture method must be MANUAL');
    console.log(`✓ PASS: Submitted manual complaint ${manualSubmitRes.body.complaint.complaint_code} with capture method MANUAL.\n`);

    // 9. Coordinate Out-of-Range Rejection on Complaint Submission
    console.log('Test 9: Complaint submission rejects invalid coordinates');
    const invalidCoordsPayload = {
      title: 'Invalid coordinates test',
      category: 'Garbage and Sanitation',
      location: 'Test Location',
      latitude: 120.0, // Invalid: > 90
      longitude: 80.0
    };
    const invalidSubmitRes = await request('POST', '/api/citizen/complaints', invalidCoordsPayload, citizenToken);
    assert.strictEqual(invalidSubmitRes.status, 400, 'Invalid latitude on submission must return 400');
    console.log('✓ PASS: Rejected invalid latitude with HTTP 400.\n');

    console.log('======================================================');
    console.log('ALL 9 TESTS PASSED: Live GPS Tracking & Reverse Geocoding fully verified!');
    console.log('======================================================\n');
  } finally {
    // Ephemeral Test Cleanup: delete test records so civicfix.db stays pristine
    console.log('Cleaning up ephemeral test complaints...');
    for (const id of createdTestComplaintIds) {
      await request('DELETE', `/api/citizen/complaints/${id}`, null, citizenToken);
    }
    console.log(`✓ Cleaned up ${createdTestComplaintIds.length} ephemeral test records.\n`);
  }
}

runTestSuite().catch((err) => {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
});
