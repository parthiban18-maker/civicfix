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

const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => {
    if (err) reject(err);
    else resolve(rows);
  });
});

const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => {
    if (err) reject(err);
    else resolve(row);
  });
});

async function migrate() {
  console.log('=== MULTI-DEPARTMENT ARCHITECTURE MIGRATION ===\n');

  try {
    // 1. Create Categories Table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        code TEXT UNIQUE,
        department_id INTEGER,
        description TEXT,
        icon TEXT,
        priority_default TEXT DEFAULT 'Medium',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
      )
    `);
    console.log('✓ Categories table ready.');

    // 2. Ensure all 10 Municipal Departments exist
    const departmentsList = [
      {
        id: 1,
        name: 'Roads & Highways',
        code: 'ROADS',
        description: 'City roads, asphalt highways, potholes, pedestrian footpaths, curbs, and traffic dividers.',
        categories: JSON.stringify(['Potholes and Road Damage', 'Road Pothole', 'Roads and Footpaths', 'Damaged Pavement']),
        head_name: 'Superintendent Engineer V. Raman'
      },
      {
        id: 2,
        name: 'Water Supply & Reservoirs',
        code: 'WATER',
        description: 'Municipal water distribution, pipeline maintenance, overhead reservoirs, and leak repairs.',
        categories: JSON.stringify(['Water Leakage', 'Water Supply', 'Damaged Water Reservoir', 'Pipeline Burst', 'Low Water Pressure']),
        head_name: 'Chief Engineer P. Srinivasan'
      },
      {
        id: 3,
        name: 'Waste Management & Sanitation',
        code: 'SANITATION',
        description: 'Solid waste management, garbage collection, illegal dumping, public bins, and street sweeping.',
        categories: JSON.stringify(['Garbage and Sanitation', 'Garbage Accumulation', 'Environment and Pollution', 'Environment & Pollution', 'Illegal Waste Dumping']),
        head_name: 'Director of Sanitation K. Malathi'
      },
      {
        id: 4,
        name: 'Street Lighting & Electrical Infrastructure',
        code: 'LIGHTING',
        description: 'Streetlights, electrical junction boxes, LED fixtures, and underground municipal cabling.',
        categories: JSON.stringify(['Street Lighting', 'Broken Streetlight', 'Damaged Electrical Pole', 'Exposed Wire / Junction Box']),
        head_name: 'Executive Electrical Engineer M. Das'
      },
      {
        id: 5,
        name: 'Drainage & Sewerage',
        code: 'DRAINAGE',
        description: 'Stormwater drains, underground sewers, manhole covers, and urban flood prevention.',
        categories: JSON.stringify(['Drainage and Sewerage', 'Blocked Drain', 'Clogged Sewer Line', 'Open Manhole', 'Flood Control and Water Resources', 'Flood Control & Water Resources']),
        head_name: 'Drainage Division Head T. Anandan'
      },
      {
        id: 6,
        name: 'Parks & Public Spaces',
        code: 'PARKS',
        description: 'Public parks, community green spaces, roadside tree trimming, and playground maintenance.',
        categories: JSON.stringify(['Parks & Public Spaces', 'Parks and Public Spaces', 'Damaged Park Equipment', 'Fallen Tree / Overgrown Branches']),
        head_name: 'Horticulture Officer S. Mehra'
      },
      {
        id: 7,
        name: 'Public Buildings & Facilities',
        code: 'BUILDINGS',
        description: 'Civic centres, public library facilities, municipal dispensaries, and public restrooms.',
        categories: JSON.stringify(['Public Buildings and Facilities', 'Public Buildings & Facilities', 'Damaged Municipal Building', 'Public Toilet Damage']),
        head_name: 'Civil Works Director R. Kaul'
      },
      {
        id: 8,
        name: 'Public Health & Vector Control',
        code: 'HEALTH',
        description: 'Public health monitoring, mosquito and vector abatement, stagnant water disinfection, and sanitation inspections.',
        categories: JSON.stringify(['Public Health and Vector Control', 'Public Health & Vector Control', 'Mosquito Breeding', 'Stagnant Water Contamination']),
        head_name: 'Chief Health Officer Dr. Ananya Sen'
      },
      {
        id: 9,
        name: 'Traffic & Road Safety',
        code: 'TRAFFIC',
        description: 'Traffic signals, pedestrian crossings, speed humps, road signage, and road safety infrastructure.',
        categories: JSON.stringify(['Traffic and Road Safety', 'Traffic & Road Safety', 'Traffic Signal Failure', 'Damaged Road Signs and Dividers', 'Public Transport and Traffic Infrastructure', 'Public Transport Infrastructure']),
        head_name: 'Traffic Safety Commissioner K. Ramanathan'
      },
      {
        id: 10,
        name: 'Public Facilities & Community Infrastructure',
        code: 'FACILITIES',
        description: 'Community halls, crematoriums, bus shelters, public markets, and municipal civic amenities.',
        categories: JSON.stringify(['Public Facilities and Community Infrastructure', 'Public Facilities & Community Infrastructure', 'Community Hall Damage', 'Bus Shelter Damage']),
        head_name: 'Community Infrastructure Lead Deepak Patel'
      }
    ];

    for (const d of departmentsList) {
      const existing = await dbGet('SELECT id FROM departments WHERE id = ? OR code = ?', [d.id, d.code]);
      if (existing) {
        await dbRun(`
          UPDATE departments 
          SET name = ?, code = ?, description = ?, categories = ?, head_name = ?, status = 'ACTIVE'
          WHERE id = ?
        `, [d.name, d.code, d.description, d.categories, d.head_name, existing.id]);
      } else {
        await dbRun(`
          INSERT INTO departments (id, name, code, description, categories, head_name, status)
          VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
        `, [d.id, d.name, d.code, d.description, d.categories, d.head_name]);
      }
    }
    console.log('✓ All 10 municipal departments configured and active.');

    // 3. Populate Categories Table
    const categoryEntries = [
      // Roads
      { name: 'Potholes and Road Damage', code: 'POTHOLE', dept: 1, desc: 'Road craters, fissures, and broken asphalt.' },
      { name: 'Road Pothole', code: 'ROAD_POTHOLE', dept: 1, desc: 'Isolated potholes on municipal streets.' },
      { name: 'Roads and Footpaths', code: 'FOOTPATH', dept: 1, desc: 'Broken pedestrian sidewalks and curbs.' },
      { name: 'Damaged Pavement', code: 'PAVEMENT', dept: 1, desc: 'Interlocking paver displacement and cracks.' },

      // Water Supply
      { name: 'Water Leakage', code: 'WATER_LEAK', dept: 2, desc: 'Burst supply mains, leaking junctions, and roadside water loss.' },
      { name: 'Water Supply', code: 'WATER_SUPPLY', dept: 2, desc: 'Contaminated water supply or low distribution pressure.' },
      { name: 'Damaged Water Reservoir', code: 'WATER_RESERVOIR', dept: 2, desc: 'Cracked overhead tank or reservoir leakage.' },
      { name: 'Pipeline Burst', code: 'PIPELINE_BURST', dept: 2, desc: 'Underground municipal water pipeline rupture.' },

      // Waste & Sanitation
      { name: 'Garbage and Sanitation', code: 'GARBAGE', dept: 3, desc: 'Overflowing public bins, uncollected waste, and littering.' },
      { name: 'Garbage Accumulation', code: 'GARBAGE_ACCUM', dept: 3, desc: 'Heaps of uncollected solid municipal waste.' },
      { name: 'Environment and Pollution', code: 'ENVIRONMENT_AND', dept: 3, desc: 'Open plastic burning and toxic neighborhood smoke.' },
      { name: 'Environment & Pollution', code: 'ENVIRONMENT_AMP', dept: 3, desc: 'Air, noise, or industrial runoff pollution.' },
      { name: 'Illegal Waste Dumping', code: 'ILLEGAL_DUMP', dept: 3, desc: 'Unauthorized dumping in vacant municipal plots.' },

      // Street Lighting
      { name: 'Street Lighting', code: 'STREET_LIGHT', dept: 4, desc: 'Dark street fixtures, damaged electric poles, and flickering lamps.' },
      { name: 'Broken Streetlight', code: 'BROKEN_LIGHT', dept: 4, desc: 'Non-functional street light or LED fixture.' },
      { name: 'Damaged Electrical Pole', code: 'ELEC_POLE', dept: 4, desc: 'Tilted or damaged municipal electrical utility pole.' },

      // Drainage & Sewerage
      { name: 'Drainage and Sewerage', code: 'DRAINAGE', dept: 5, desc: 'Clogged storm drains, blocked sewer lines, and open manholes.' },
      { name: 'Blocked Drain', code: 'BLOCKED_DRAIN', dept: 5, desc: 'Sediment and trash blocking stormwater flow.' },
      { name: 'Open Manhole', code: 'OPEN_MANHOLE', dept: 5, desc: 'Missing or dislodged sewer manhole cover.' },
      { name: 'Flood Control and Water Resources', code: 'FLOOD_AND', dept: 5, desc: 'Retention pond overflow and seasonal monsoon waterlogging.' },
      { name: 'Flood Control & Water Resources', code: 'FLOOD_AMP', dept: 5, desc: 'Retention pond overflow and urban flood risks.' },

      // Parks & Spaces
      { name: 'Parks & Public Spaces', code: 'PARKS_AMP', dept: 6, desc: 'Broken park benches, fallen trees, and overgrown vegetation.' },
      { name: 'Parks and Public Spaces', code: 'PARKS_AND', dept: 6, desc: 'Broken park benches, fallen trees, and overgrown vegetation.' },
      { name: 'Damaged Park Equipment', code: 'PARK_EQUIP', dept: 6, desc: 'Damaged children swings, slides, or fitness equipment.' },

      // Public Buildings
      { name: 'Public Buildings and Facilities', code: 'BUILDINGS_AND', dept: 7, desc: 'Damaged civic centres, municipal dispensaries, and public restrooms.' },
      { name: 'Public Buildings & Facilities', code: 'BUILDINGS_AMP', dept: 7, desc: 'Damaged civic centres, municipal dispensaries, and public restrooms.' },
      { name: 'Damaged Municipal Building', code: 'MUNI_BUILDING', dept: 7, desc: 'Structural cracks or leaks in municipal public buildings.' },

      // Public Health
      { name: 'Public Health and Vector Control', code: 'HEALTH_AND', dept: 8, desc: 'Mosquito breeding in stagnant water and vector abatement.' },
      { name: 'Public Health & Vector Control', code: 'HEALTH_AMP', dept: 8, desc: 'Mosquito breeding in stagnant water and vector abatement.' },
      { name: 'Mosquito Breeding', code: 'MOSQUITO', dept: 8, desc: 'Severe mosquito breeding hazards in stagnant municipal pools.' },

      // Traffic & Safety
      { name: 'Traffic and Road Safety', code: 'TRAFFIC_AND', dept: 9, desc: 'Traffic signal failure, missing road signs, and damaged dividers.' },
      { name: 'Traffic & Road Safety', code: 'TRAFFIC_AMP', dept: 9, desc: 'Traffic signal failure, missing road signs, and damaged dividers.' },
      { name: 'Traffic Signal Failure', code: 'TRAFFIC_SIGNAL', dept: 9, desc: 'Blinking or dead junction traffic signals.' },
      { name: 'Public Transport Infrastructure', code: 'TRANSPORT_INFRA', dept: 9, desc: 'Damaged bus bays and commuter traffic amenities.' },
      { name: 'Public Transport and Traffic Infrastructure', code: 'TRANSPORT_AND', dept: 9, desc: 'Damaged bus bays and commuter traffic amenities.' },

      // Facilities
      { name: 'Public Facilities and Community Infrastructure', code: 'FACILITIES_AND', dept: 10, desc: 'Community halls, bus shelters, and civic amenities.' },
      { name: 'Public Facilities & Community Infrastructure', code: 'FACILITIES_AMP', dept: 10, desc: 'Community halls, bus shelters, and civic amenities.' },
      { name: 'Bus Shelter Damage', code: 'BUS_SHELTER', dept: 10, desc: 'Broken roof or glass in municipal commuter shelters.' }
    ];

    for (const c of categoryEntries) {
      await dbRun(`
        INSERT INTO categories (name, code, department_id, description, priority_default)
        VALUES (?, ?, ?, ?, 'Medium')
        ON CONFLICT(name) DO UPDATE SET
          department_id = excluded.department_id,
          description = excluded.description,
          code = excluded.code
      `, [c.name, c.code, c.dept, c.desc]);
    }
    console.log(`✓ Populated ${categoryEntries.length} category-to-department routing rules.`);

    // 4. Seed Department Admin Accounts for all 10 departments
    const defaultHash = bcrypt.hashSync('password123', 10);
    const departmentAdmins = [
      { id: 2, name: 'Rajesh Varma (Roads Dept Admin)', email: 'admin@civicfix.com', phone: '+91 98450 11223', dept: 1 },
      { id: 8, name: 'Sunita Rao (Water Supply Admin)', email: 'admin.water@civicfix.com', phone: '+91 98450 22334', dept: 2 },
      { id: 9, name: 'Vikram Seth (Sanitation Admin)', email: 'admin.sanitation@civicfix.com', phone: '+91 98450 33445', dept: 3 },
      { id: 10, name: 'Manoj Das (Electrical & Lighting Admin)', email: 'admin.lighting@civicfix.com', phone: '+91 98450 44556', dept: 4 },
      { id: 11, name: 'T. Anandan (Drainage & Sewerage Admin)', email: 'admin.drainage@civicfix.com', phone: '+91 98450 55667', dept: 5 },
      { id: 12, name: 'Sonia Mehra (Parks & Horticulture Admin)', email: 'admin.parks@civicfix.com', phone: '+91 98450 66778', dept: 6 },
      { id: 13, name: 'R. K. Sharma (Public Buildings Admin)', email: 'admin.buildings@civicfix.com', phone: '+91 98450 77889', dept: 7 },
      { id: 14, name: 'Dr. Ananya Sen (Public Health Admin)', email: 'admin.health@civicfix.com', phone: '+91 98450 88990', dept: 8 },
      { id: 15, name: 'K. Ramanathan (Traffic Safety Admin)', email: 'admin.traffic@civicfix.com', phone: '+91 98450 99001', dept: 9 },
      { id: 16, name: 'Deepak Patel (Community Infrastructure Admin)', email: 'admin.facilities@civicfix.com', phone: '+91 98450 10102', dept: 10 }
    ];

    for (const adm of departmentAdmins) {
      await dbRun(`
        INSERT INTO users (id, name, email, phone, password, role, department_id, status, skills)
        VALUES (?, ?, ?, ?, ?, 'DEPT_ADMIN', ?, 'ACTIVE', 'Departmental Operations, Crew Scheduling, Quality Signoff')
        ON CONFLICT(email) DO UPDATE SET
          name = excluded.name,
          phone = excluded.phone,
          department_id = excluded.department_id,
          role = 'DEPT_ADMIN',
          status = 'ACTIVE'
      `, [adm.id, adm.name, adm.email, adm.phone, defaultHash, adm.dept]);
    }
    console.log(`✓ All 10 Department Admin accounts seeded.`);

    // 5. Seed Field Workers for all 10 departments
    const fieldWorkers = [
      { id: 3, name: 'Arun Kumar (Senior Field Technician)', email: 'worker@civicfix.com', phone: '+91 97890 55441', dept: 1, skills: 'Asphalt Patching, Heavy Equipment, Road Leveling' },
      { id: 5, name: 'Suresh Raina (Electrical Crew)', email: 'worker.electric@civicfix.com', phone: '+91 91234 56780', dept: 4, skills: 'High Voltage Wiring, LED Fixture Replacement, Pole Maintenance' },
      { id: 6, name: 'Kavita Nair (Sanitation Lead)', email: 'worker.sanitation@civicfix.com', phone: '+91 93456 78901', dept: 3, skills: 'Waste Clearance, Compactor Operation, Disinfection' },
      { id: 7, name: 'Mohan Lal (Drainage Specialist)', email: 'worker.drainage@civicfix.com', phone: '+91 94567 89012', dept: 5, skills: 'Sewer Desilting, Suction Machine Operation, Manhole Replacement' },
      { id: 17, name: 'Gopal Krishna (Water Supply Technician)', email: 'worker.water@civicfix.com', phone: '+91 95678 90123', dept: 2, skills: 'Pipeline Welding, Valve Replacement, Leak Detection' },
      { id: 18, name: 'Ravi Shastri (Horticulture Specialist)', email: 'worker.parks@civicfix.com', phone: '+91 96789 01234', dept: 6, skills: 'Tree Trimming, Landscaping, Turf Maintenance' },
      { id: 19, name: 'Amitabh Joshi (Civil Infrastructure Crew)', email: 'worker.buildings@civicfix.com', phone: '+91 97890 12345', dept: 7, skills: 'Masonry, Plastering, Structural Maintenance' },
      { id: 20, name: 'Dr. Preeti Verma (Vector Control Field Officer)', email: 'worker.health@civicfix.com', phone: '+91 98901 23456', dept: 8, skills: 'Larvicide Spraying, Fogging, Water Sampling' },
      { id: 21, name: 'S. Sundaram (Traffic Signals Specialist)', email: 'worker.traffic@civicfix.com', phone: '+91 99012 34567', dept: 9, skills: 'Traffic Controller Programming, Signage Installation' },
      { id: 22, name: 'Naresh Goyal (Facilities Maintenance Lead)', email: 'worker.facilities@civicfix.com', phone: '+91 90123 45678', dept: 10, skills: 'Public Amenities Repair, Roofing, Plumbing' }
    ];

    for (const w of fieldWorkers) {
      await dbRun(`
        INSERT INTO users (id, name, email, phone, password, role, department_id, status, skills)
        VALUES (?, ?, ?, ?, ?, 'WORKER', ?, 'ACTIVE', ?)
        ON CONFLICT(email) DO UPDATE SET
          name = excluded.name,
          phone = excluded.phone,
          department_id = excluded.department_id,
          role = 'WORKER',
          status = 'ACTIVE',
          skills = excluded.skills
      `, [w.id, w.name, w.email, w.phone, defaultHash, w.dept, w.skills]);
    }
    console.log(`✓ All 10 Department field workers seeded.`);

    // 6. Verify existing complaints
    const existingComplaints = await dbAll('SELECT id, complaint_code, title, category, department_id FROM complaints');
    console.log('\n--- EXISTING COMPLAINTS ROUTING CHECK ---');
    for (const c of existingComplaints) {
      // Re-resolve department to ensure consistency
      const catRec = await dbGet(`
        SELECT department_id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))
      `, [c.category]);
      const expectedDept = catRec ? catRec.department_id : null;
      console.log(`Complaint ${c.complaint_code} ("${c.title}") | Category: "${c.category}" | Current Dept: ${c.department_id} | Resolved Dept: ${expectedDept}`);
      if (expectedDept && c.department_id !== expectedDept) {
        await dbRun('UPDATE complaints SET department_id = ? WHERE id = ?', [expectedDept, c.id]);
        console.log(`  -> Corrected department_id to ${expectedDept}`);
      }
    }

    console.log('\n✅ MIGRATION COMPLETED SUCCESSFULLY!');
    db.close();
  } catch (err) {
    console.error('Migration error:', err);
    db.close();
  }
}

migrate();
