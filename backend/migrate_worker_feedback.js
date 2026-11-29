const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'civicfix.db');
const db = new sqlite3.Database(dbPath);

const run = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function (err) {
    if (err) reject(err);
    else resolve(this);
  });
});

const all = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => {
    if (err) reject(err);
    else resolve(rows);
  });
});

async function migrate() {
  try {
    console.log('Migrating database for Worker Feedback and Ratings System...');

    await run(`CREATE TABLE IF NOT EXISTS worker_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL,
      citizen_id INTEGER NOT NULL,
      worker_id INTEGER NOT NULL,
      department_id INTEGER,
      overall_rating INTEGER NOT NULL CHECK(overall_rating BETWEEN 1 AND 5),
      behaviour_rating INTEGER CHECK(behaviour_rating BETWEEN 1 AND 5),
      response_time_rating INTEGER CHECK(response_time_rating BETWEEN 1 AND 5),
      work_quality_rating INTEGER CHECK(work_quality_rating BETWEEN 1 AND 5),
      professionalism_rating INTEGER CHECK(professionalism_rating BETWEEN 1 AND 5),
      resolution_rating INTEGER CHECK(resolution_rating BETWEEN 1 AND 5),
      comments TEXT,
      sentiment TEXT CHECK(sentiment IN ('Positive', 'Neutral', 'Negative')),
      photo_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
      FOREIGN KEY (citizen_id) REFERENCES users(id),
      FOREIGN KEY (worker_id) REFERENCES users(id),
      FOREIGN KEY (department_id) REFERENCES departments(id),
      UNIQUE(complaint_id, worker_id, citizen_id)
    )`);

    await run(`CREATE INDEX IF NOT EXISTS idx_wf_complaint ON worker_feedback(complaint_id)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_wf_worker ON worker_feedback(worker_id)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_wf_citizen ON worker_feedback(citizen_id)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_wf_department ON worker_feedback(department_id)`);

    // Check if there are existing citizen_reviews to migrate
    const legacyReviews = await all(`
      SELECT cr.*, c.department_id, c.assigned_worker_id
      FROM citizen_reviews cr
      LEFT JOIN complaints c ON cr.complaint_id = c.id
    `);

    console.log(`Found ${legacyReviews.length} legacy reviews to check.`);

    for (const r of legacyReviews) {
      const workerId = r.worker_id || r.assigned_worker_id;
      if (!workerId) continue;
      const sentiment = r.rating >= 4 ? 'Positive' : r.rating === 3 ? 'Neutral' : 'Negative';
      
      await run(`
        INSERT OR IGNORE INTO worker_feedback (
          complaint_id, citizen_id, worker_id, department_id,
          overall_rating, behaviour_rating, response_time_rating,
          work_quality_rating, professionalism_rating, resolution_rating,
          comments, sentiment, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        r.complaint_id, r.citizen_id, workerId, r.department_id,
        r.rating, r.rating, r.rating, r.rating, r.rating, r.rating,
        r.comment || '', sentiment, r.created_at, r.created_at
      ]);
    }

    console.log('worker_feedback table and indexes verified successfully.');
    db.close();
  } catch (err) {
    console.error('Migration error:', err);
    process.exit(1);
  }
}

migrate();
