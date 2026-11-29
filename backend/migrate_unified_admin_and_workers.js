// backend/migrate_unified_admin_and_workers.js
// Safe database migration for Unified Admin role and 50 workers (5 per department)

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'civicfix.db');
const db = new sqlite3.Database(dbPath);

const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    if (err) reject(err);
    else resolve(this);
  });
});

const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => {
    if (err) reject(err);
    else resolve(row);
  });
});

const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => {
    if (err) reject(err);
    else resolve(rows);
  });
});

async function migrate() {
  console.log('================================================================');
  console.log('MIGRATION: UNIFIED ADMIN & 50 WORKERS (5 PER DEPARTMENT)');
  console.log('================================================================\n');

  // 1. Check users table DDL for UNIFIED_ADMIN role support
  const userTableInfo = await dbGet("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'");
  console.log('[Step 1] Inspecting users table schema...');
  const needsRoleUpgrade = !userTableInfo.sql.includes('UNIFIED_ADMIN') || !userTableInfo.sql.includes('worker_code');

  if (needsRoleUpgrade) {
    console.log('  -> Upgrading users table schema to support UNIFIED_ADMIN and worker metadata...');
    await dbRun('PRAGMA foreign_keys = OFF');
    await dbRun('DROP TABLE IF EXISTS users_new');
    await dbRun(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password TEXT NOT NULL,
        role TEXT CHECK(role IN ('CITIZEN', 'DEPT_ADMIN', 'WORKER', 'SUPER_ADMIN', 'UNIFIED_ADMIN')) NOT NULL,
        department_id INTEGER,
        status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
        skills TEXT,
        worker_code TEXT UNIQUE,
        age INTEGER,
        duty_status TEXT DEFAULT 'AVAILABLE' CHECK(duty_status IN ('AVAILABLE', 'BUSY', 'OFF_DUTY', 'UNAVAILABLE')),
        max_capacity INTEGER DEFAULT 3,
        is_initial_setup INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id)
      )
    `);

    // Copy existing data
    await dbRun(`
      INSERT INTO users_new (id, name, email, phone, password, role, department_id, status, skills, created_at)
      SELECT id, name, email, phone, password, role, department_id, status, skills, created_at
      FROM users
    `);

    await dbRun('DROP TABLE users');
    await dbRun('ALTER TABLE users_new RENAME TO users');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_users_dept ON users(department_id)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_users_worker_code ON users(worker_code)');
    await dbRun('PRAGMA foreign_keys = ON');
    console.log('  ✓ Users table upgraded successfully.');
  } else {
    console.log('  ✓ Users table already supports UNIFIED_ADMIN and worker metadata.');
  }

  // 2. Ensure Unified Admin Account
  console.log('\n[Step 2] Ensuring Unified Admin Account...');
  const defaultHash = bcrypt.hashSync('password123', 10);
  const existingUnified = await dbGet("SELECT id FROM users WHERE email = 'unifiedadmin@civicfix.com'");
  if (!existingUnified) {
    await dbRun(`
      INSERT INTO users (name, email, phone, password, role, department_id, status, skills)
      VALUES (?, ?, ?, ?, 'UNIFIED_ADMIN', NULL, 'ACTIVE', ?)
    `, [
      'Vikramaditya Roy (Chief Operations Admin)',
      'unifiedadmin@civicfix.com',
      '+91 94440 88776',
      defaultHash,
      'Citywide Logistics, Multi-Department Workforce Allocation, SLA Escalation, Cross-Department Routing'
    ]);
    console.log('  ✓ Created Unified Admin account: unifiedadmin@civicfix.com');
  } else {
    await dbRun(`
      UPDATE users 
      SET role = 'UNIFIED_ADMIN',
          name = 'Vikramaditya Roy (Chief Operations Admin)',
          skills = 'Citywide Logistics, Multi-Department Workforce Allocation, SLA Escalation, Cross-Department Routing'
      WHERE email = 'unifiedadmin@civicfix.com'
    `);
    console.log('  ✓ Unified Admin account verified & updated: unifiedadmin@civicfix.com');
  }

  // 3. Map existing 10 workers with unique worker_code, age, and duty_status
  console.log('\n[Step 3] Reconciling existing workers with stable Worker Codes and Ages...');
  const existingWorkersMap = {
    // Dept 1: Roads & Highways
    'worker@civicfix.com': { code: 'RDS-W01', age: 38, skills: 'Asphalt Patching, Heavy Equipment, Road Leveling' },
    // Dept 2: Water Supply & Reservoirs
    'worker.water@civicfix.com': { code: 'WAT-W01', age: 41, skills: 'Pipeline Welding, Valve Replacement, Leak Detection' },
    // Dept 3: Waste Management & Sanitation
    'worker.sanitation@civicfix.com': { code: 'SAN-W01', age: 34, skills: 'Waste Clearance, Compactor Operation, Disinfection' },
    // Dept 4: Street Lighting & Electrical
    'worker.electric@civicfix.com': { code: 'ELE-W01', age: 36, skills: 'High Voltage Wiring, LED Fixture Replacement, Pole Maintenance' },
    // Dept 5: Drainage & Sewerage
    'worker.drainage@civicfix.com': { code: 'DRN-W01', age: 45, skills: 'Sewer Desilting, Suction Machine Operation, Manhole Replacement' },
    // Dept 6: Parks & Public Spaces
    'worker.parks@civicfix.com': { code: 'PRK-W01', age: 39, skills: 'Tree Trimming, Landscaping, Turf Maintenance' },
    // Dept 7: Public Buildings & Facilities
    'worker.buildings@civicfix.com': { code: 'BLD-W01', age: 42, skills: 'Masonry, Plastering, Structural Maintenance' },
    // Dept 8: Public Health & Vector Control
    'worker.health@civicfix.com': { code: 'HLT-W01', age: 37, skills: 'Larvicide Spraying, Fogging, Water Sampling' },
    // Dept 9: Traffic & Road Safety
    'worker.traffic@civicfix.com': { code: 'TRF-W01', age: 43, skills: 'Traffic Controller Programming, Signage Installation' },
    // Dept 10: Public Facilities & Community Infrastructure
    'worker.facilities@civicfix.com': { code: 'FAC-W01', age: 46, skills: 'Public Amenities Repair, Roofing, Plumbing' }
  };

  for (const [email, meta] of Object.entries(existingWorkersMap)) {
    await dbRun(`
      UPDATE users 
      SET worker_code = ?,
          age = COALESCE(age, ?),
          duty_status = COALESCE(duty_status, 'AVAILABLE'),
          max_capacity = COALESCE(max_capacity, 3),
          is_initial_setup = 0
      WHERE email = ? AND role = 'WORKER'
    `, [meta.code, meta.age, email]);
  }
  console.log('  ✓ Updated all 10 existing workers with stable codes (RDS-W01, WAT-W01, etc.).');

  // 4. Seed missing worker profiles until every department has exactly 5 workers (50 total)
  console.log('\n[Step 4] Checking worker counts per department and seeding missing profiles (5 per dept)...');

  // Department configuration with prefix and worker definitions
  const departmentWorkerTemplates = [
    {
      deptId: 1, prefix: 'RDS',
      workers: [
        { code: 'RDS-W02', name: 'Vikram Singh (Setup Profile)', age: 32, email: 'worker.rds02@civicfix.com', phone: '+91 98451 10002', skills: 'Bituminous Paving, Curb Laying & Sidewalk Restoration', duty: 'AVAILABLE' },
        { code: 'RDS-W03', name: 'Karthik Raja (Setup Profile)', age: 41, email: 'worker.rds03@civicfix.com', phone: '+91 98451 10003', skills: 'Heavy Machinery, Road Milling & Compaction Operations', duty: 'AVAILABLE' },
        { code: 'RDS-W04', name: 'Manoj Pandian (Setup Profile)', age: 29, email: 'worker.rds04@civicfix.com', phone: '+91 98451 10004', skills: 'Pot-Hole Rapid Patching, Traffic Cone & Barricade Safety', duty: 'OFF_DUTY' },
        { code: 'RDS-W05', name: 'Dinesh Babu (Setup Profile)', age: 36, email: 'worker.rds05@civicfix.com', phone: '+91 98451 10005', skills: 'Thermal Asphalt Laser Profiling & Quality Testing', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 2, prefix: 'WAT',
      workers: [
        { code: 'WAT-W02', name: 'Senthil Nathan (Setup Profile)', age: 35, email: 'worker.wat02@civicfix.com', phone: '+91 98452 20002', skills: 'High-Pressure Main Leak Repair & Sluice Valve Overhauls', duty: 'AVAILABLE' },
        { code: 'WAT-W03', name: 'Balaji Govind (Setup Profile)', age: 30, email: 'worker.wat03@civicfix.com', phone: '+91 98452 20003', skills: 'Acoustic Pipe Leak Detection & Underground Sonar Tracing', duty: 'AVAILABLE' },
        { code: 'WAT-W04', name: 'Murugan Shanmugam (Setup Profile)', age: 44, email: 'worker.wat04@civicfix.com', phone: '+91 98452 20004', skills: 'Overhead Reservoir Float Valves & Municipal Booster Pumps', duty: 'OFF_DUTY' },
        { code: 'WAT-W05', name: 'Praveen Kumar (Setup Profile)', age: 28, email: 'worker.wat05@civicfix.com', phone: '+91 98452 20005', skills: 'Chlorination Level Sampling & Water Quality Meter Testing', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 3, prefix: 'SAN',
      workers: [
        { code: 'SAN-W02', name: 'Ganesh Moorthy (Setup Profile)', age: 37, email: 'worker.san02@civicfix.com', phone: '+91 98453 30002', skills: 'Hydraulic Garbage Compactor Truck & Bin Loading Operations', duty: 'AVAILABLE' },
        { code: 'SAN-W03', name: 'Anand Natarajan (Setup Profile)', age: 33, email: 'worker.san03@civicfix.com', phone: '+91 98453 30003', skills: 'Illegal Dumping Site Clearance & Soil Bio-Remediation', duty: 'AVAILABLE' },
        { code: 'SAN-W04', name: 'Lakshmi Narayanan (Setup Profile)', age: 42, email: 'worker.san04@civicfix.com', phone: '+91 98453 30004', skills: 'Mechanical Street Sweeper Vehicle & Debris Removal', duty: 'OFF_DUTY' },
        { code: 'SAN-W05', name: 'Sanjay Pillai (Setup Profile)', age: 27, email: 'worker.san05@civicfix.com', phone: '+91 98453 30005', skills: 'Commercial Market Organic Waste Segregation & Disinfection', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 4, prefix: 'ELE',
      workers: [
        { code: 'ELE-W02', name: 'Ajith Kumar (Setup Profile)', age: 31, email: 'worker.ele02@civicfix.com', phone: '+91 98454 40002', skills: 'Smart LED Luminaire Telemetry & Underground Cable Fault Finding', duty: 'AVAILABLE' },
        { code: 'ELE-W03', name: 'Deepak Chawla (Setup Profile)', age: 45, email: 'worker.ele03@civicfix.com', phone: '+91 98454 40003', skills: 'High-Tension Power Utility Lines & Transformer Step-Down Hubs', duty: 'AVAILABLE' },
        { code: 'ELE-W04', name: 'Kishore Iyer (Setup Profile)', age: 29, email: 'worker.ele04@civicfix.com', phone: '+91 98454 40004', skills: 'Streetlight Timer Relays, Photo-Sensors & Circuit Breakers', duty: 'OFF_DUTY' },
        { code: 'ELE-W05', name: 'Venkatesh Prasad (Setup Profile)', age: 38, email: 'worker.ele05@civicfix.com', phone: '+91 98454 40005', skills: 'Hydraulic Cherry-Picker Boom Lift & Mast Lighting Safety', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 5, prefix: 'DRN',
      workers: [
        { code: 'DRN-W02', name: 'Rajendran Selvam (Setup Profile)', age: 39, email: 'worker.drn02@civicfix.com', phone: '+91 98455 50002', skills: 'High-Volume Stormwater Sump Pumping & Desilting Operations', duty: 'AVAILABLE' },
        { code: 'DRN-W03', name: 'Saravanan Velu (Setup Profile)', age: 34, email: 'worker.drn03@civicfix.com', phone: '+91 98455 50003', skills: 'Reinforced Concrete Manhole Ring & Heavy Cover Installation', duty: 'AVAILABLE' },
        { code: 'DRN-W04', name: 'Harishankar Pandey (Setup Profile)', age: 47, email: 'worker.drn04@civicfix.com', phone: '+91 98455 50004', skills: 'CCTV Pipeline Crawler Robotics & Sewer Obstruction Cleansing', duty: 'OFF_DUTY' },
        { code: 'DRN-W05', name: 'Vijay Raghavan (Setup Profile)', age: 29, email: 'worker.drn05@civicfix.com', phone: '+91 98455 50005', skills: 'Monsoon Sluice Gate Automation & Culvert Silt Extraction', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 6, prefix: 'PRK',
      workers: [
        { code: 'PRK-W02', name: 'Manikandan Raju (Setup Profile)', age: 33, email: 'worker.prk02@civicfix.com', phone: '+91 98456 60002', skills: 'Chainsaw Arborist & Emergency Fallen Timber Clearing', duty: 'AVAILABLE' },
        { code: 'PRK-W03', name: 'Sundar Pichaimuthu (Setup Profile)', age: 42, email: 'worker.prk03@civicfix.com', phone: '+91 98456 60003', skills: 'Children Playground Swings, Slides & Metal Gym Repair', duty: 'AVAILABLE' },
        { code: 'PRK-W04', name: 'Ramesh Kannan (Setup Profile)', age: 26, email: 'worker.prk04@civicfix.com', phone: '+91 98456 60004', skills: 'Drip Irrigation Systems, Lawn Aeration & Shrub Pruning', duty: 'OFF_DUTY' },
        { code: 'PRK-W05', name: 'Ashok Chakravarthy (Setup Profile)', age: 37, email: 'worker.prk05@civicfix.com', phone: '+91 98456 60005', skills: 'Urban Micro-Forestry, Botanical Landscaping & Fence Mending', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 7, prefix: 'BLD',
      workers: [
        { code: 'BLD-W02', name: 'Selvaraj Thangam (Setup Profile)', age: 36, email: 'worker.bld02@civicfix.com', phone: '+91 98457 70002', skills: 'Reinforced Structural Cracking Restoration & Waterproofing', duty: 'AVAILABLE' },
        { code: 'BLD-W03', name: 'Naveen Chandran (Setup Profile)', age: 31, email: 'worker.bld03@civicfix.com', phone: '+91 98457 70003', skills: 'Municipal Dispensary Plumbing, Tiling & Public Restroom Fixtures', duty: 'AVAILABLE' },
        { code: 'BLD-W04', name: 'Baskar Srinivasan (Setup Profile)', age: 48, email: 'worker.bld04@civicfix.com', phone: '+91 98457 70004', skills: 'Carpentry, Civic Hall Door Locks, Window Glazing & Roof Flashing', duty: 'OFF_DUTY' },
        { code: 'BLD-W05', name: 'Girish Bhatt (Setup Profile)', age: 28, email: 'worker.bld05@civicfix.com', phone: '+91 98457 70005', skills: 'Anti-Corrosive Industrial Painting & Weatherproof Sealing', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 8, prefix: 'HLT',
      workers: [
        { code: 'HLT-W02', name: 'Dr. Sanjay Deshmukh (Setup Profile)', age: 40, email: 'worker.hlt02@civicfix.com', phone: '+91 98458 80002', skills: 'Thermal Fogging Machine Operation & Vector Abatement Protocols', duty: 'AVAILABLE' },
        { code: 'HLT-W03', name: 'Meenakshi Sundari (Setup Profile)', age: 32, email: 'worker.hlt03@civicfix.com', phone: '+91 98458 80003', skills: 'Stagnant Water Larvicidal Treatment & Larva Dip Testing', duty: 'AVAILABLE' },
        { code: 'HLT-W04', name: 'Pradeep Kulshrestha (Setup Profile)', age: 45, email: 'worker.hlt04@civicfix.com', phone: '+91 98458 80004', skills: 'Epidemic Source Elimination & Neighborhood Disinfection Spraying', duty: 'OFF_DUTY' },
        { code: 'HLT-W05', name: 'Anitha Radhakrishnan (Setup Profile)', age: 29, email: 'worker.hlt05@civicfix.com', phone: '+91 98458 80005', skills: 'Public Health Sanitation Auditing & Open Water Reservoir Testing', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 9, prefix: 'TRF',
      workers: [
        { code: 'TRF-W02', name: 'Vigneshwaran Chettiar (Setup Profile)', age: 35, email: 'worker.trf02@civicfix.com', phone: '+91 98459 90002', skills: 'Microprocessor Traffic Signal Timing & Loop Sensor Replacement', duty: 'AVAILABLE' },
        { code: 'TRF-W03', name: 'Senthilkumar Paulraj (Setup Profile)', age: 38, email: 'worker.trf03@civicfix.com', phone: '+91 98459 90003', skills: 'High-Visibility Thermoplastic Road Striping & Zebra Crossings', duty: 'AVAILABLE' },
        { code: 'TRF-W04', name: 'Imran Farooq (Setup Profile)', age: 31, email: 'worker.trf04@civicfix.com', phone: '+91 98459 90004', skills: 'Steel Crash Barrier & Median Traffic Divider Re-alignment', duty: 'OFF_DUTY' },
        { code: 'TRF-W05', name: 'Kailash Chand (Setup Profile)', age: 46, email: 'worker.trf05@civicfix.com', phone: '+91 98459 90005', skills: 'Retro-Reflective Cautionary Road Signage & Speed Hump Installation', duty: 'AVAILABLE' }
      ]
    },
    {
      deptId: 10, prefix: 'FAC',
      workers: [
        { code: 'FAC-W02', name: 'Govindaraj Murthi (Setup Profile)', age: 38, email: 'worker.fac02@civicfix.com', phone: '+91 98460 00002', skills: 'Bus Shelter Polycarbonate Roofing & Steel Truss Reinforcement', duty: 'AVAILABLE' },
        { code: 'FAC-W03', name: 'Karthikeyan Venkat (Setup Profile)', age: 33, email: 'worker.fac03@civicfix.com', phone: '+91 98460 00003', skills: 'Community Centre Electrical Switchgear & Ventilation Servicing', duty: 'AVAILABLE' },
        { code: 'FAC-W04', name: 'Subramani Muthu (Setup Profile)', age: 50, email: 'worker.fac04@civicfix.com', phone: '+91 98460 00004', skills: 'Public Toilet Water Cisterns, Urinal Sensors & Sewage Outlets', duty: 'OFF_DUTY' },
        { code: 'FAC-W05', name: 'Akash Deep Sharma (Setup Profile)', age: 27, email: 'worker.fac05@civicfix.com', phone: '+91 98460 00005', skills: 'Civic Auditorium Seating, Handicap Ramp Access & Railing Mending', duty: 'AVAILABLE' }
      ]
    }
  ];

  let addedCount = 0;
  for (const dept of departmentWorkerTemplates) {
    const currentWorkers = await dbAll(
      "SELECT id, email, worker_code FROM users WHERE role = 'WORKER' AND department_id = ?",
      [dept.deptId]
    );

    console.log(`  Dept ${dept.deptId} currently has ${currentWorkers.length} worker(s). Target: 5.`);

    for (const w of dept.workers) {
      // Check if code or email exists
      const exists = await dbGet(
        "SELECT id FROM users WHERE email = ? OR worker_code = ?",
        [w.email, w.code]
      );
      if (!exists && currentWorkers.length + addedCount < 50) {
        await dbRun(`
          INSERT INTO users (name, email, phone, password, role, department_id, status, skills, worker_code, age, duty_status, max_capacity, is_initial_setup)
          VALUES (?, ?, ?, ?, 'WORKER', ?, 'ACTIVE', ?, ?, ?, ?, 3, 1)
        `, [w.name, w.email, w.phone, defaultHash, dept.deptId, w.skills, w.code, w.age, w.duty]);
        addedCount++;
        console.log(`    + Added initial worker profile: ${w.code} - ${w.name} (Dept: ${dept.deptId})`);
      }
    }
  }

  // 5. Verification of final counts
  console.log('\n[Step 5] Reconciling workforce across all 10 departments:');
  const report = await dbAll(`
    SELECT d.id, d.name, d.code,
           COUNT(u.id) AS total_workers,
           SUM(CASE WHEN u.duty_status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available,
           SUM(CASE WHEN u.duty_status = 'OFF_DUTY' THEN 1 ELSE 0 END) AS off_duty,
           SUM(CASE WHEN u.duty_status = 'UNAVAILABLE' THEN 1 ELSE 0 END) AS unavailable
    FROM departments d
    LEFT JOIN users u ON u.department_id = d.id AND u.role = 'WORKER'
    GROUP BY d.id
    ORDER BY d.id ASC
  `);
  console.table(report);

  const grandTotal = await dbGet("SELECT COUNT(*) AS total FROM users WHERE role = 'WORKER'");
  console.log(`Grand Total Registered Workers in Database: ${grandTotal.total}`);
  if (grandTotal.total === 50) {
    console.log('✓ EXACT TARGET OF 50 WORKERS (5 PER DEPARTMENT) ACHIEVED!');
  } else {
    console.warn(`Workforce count is ${grandTotal.total} (Target: 50)`);
  }

  db.close();
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  db.close();
  process.exit(1);
});
