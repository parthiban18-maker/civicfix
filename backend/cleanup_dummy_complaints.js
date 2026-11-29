const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'civicfix.db');
const uploadsDir = path.join(__dirname, 'uploads');
const db = new sqlite3.Database(dbPath);

const dummyComplaintIds = [1, 2, 3, 4];
const dummyCodes = ['CF-1001', 'CF-2', 'CF-3', 'CF-4'];

console.log('=== TARGETED DUMMY COMPLAINT CLEANUP ===\n');

db.serialize(() => {
  // 1. Check existing complaints
  db.all('SELECT id, complaint_code, title FROM complaints', (err, rows) => {
    if (err) throw err;
    console.log(`Found ${rows.length} total complaints in database:`);
    rows.forEach(r => console.log(` - ID ${r.id}: ${r.complaint_code} ("${r.title}")`));

    // 2. Identify proof and photo files to remove
    db.all(`SELECT photo_url, proof_url FROM complaints WHERE id IN (${dummyComplaintIds.join(',')})`, (err2, files) => {
      if (err2) throw err2;
      const filesToDelete = [];
      files.forEach(f => {
        if (f.photo_url) {
          const fname = path.basename(f.photo_url);
          filesToDelete.push(fname);
        }
        if (f.proof_url) {
          const fname = path.basename(f.proof_url);
          filesToDelete.push(fname);
        }
      });

      console.log(`\nIdentified ${filesToDelete.length} complaint attachments to remove:`, filesToDelete);

      // Begin deletion transaction
      db.run('BEGIN TRANSACTION');

      // 3. Delete from citizen_reviews
      db.run(`DELETE FROM citizen_reviews WHERE complaint_id IN (${dummyComplaintIds.join(',')})`, function(err3) {
        if (err3) throw err3;
        console.log(`✓ Deleted ${this.changes} citizen reviews.`);

        // 4. Delete from complaint_timeline
        db.run(`DELETE FROM complaint_timeline WHERE complaint_id IN (${dummyComplaintIds.join(',')})`, function(err4) {
          if (err4) throw err4;
          console.log(`✓ Deleted ${this.changes} timeline records.`);

          // 5. Delete from deadline_history
          db.run(`DELETE FROM deadline_history WHERE complaint_id IN (${dummyComplaintIds.join(',')})`, function(err5) {
            if (err5) throw err5;
            console.log(`✓ Deleted ${this.changes} deadline history records.`);

            // 6. Delete from notifications
            db.run(`DELETE FROM notifications WHERE complaint_id IN (${dummyComplaintIds.join(',')})`, function(err6) {
              if (err6) throw err6;
              console.log(`✓ Deleted ${this.changes} complaint-related notifications.`);

              // 7. Delete from audit_logs
              db.run(`DELETE FROM audit_logs WHERE details LIKE '%CF-1001%' OR details LIKE '%CF-2%' OR details LIKE '%CF-3%' OR details LIKE '%CF-4%'`, function(err7) {
                if (err7) throw err7;
                console.log(`✓ Deleted ${this.changes} audit log entries referencing dummy complaints.`);

                // 8. Delete the complaints themselves
                db.run(`DELETE FROM complaints WHERE id IN (${dummyComplaintIds.join(',')})`, function(err8) {
                  if (err8) throw err8;
                  console.log(`✓ Deleted ${this.changes} dummy complaint records.`);

                  // Reset sqlite_sequence for complaints if empty
                  db.run("DELETE FROM sqlite_sequence WHERE name='complaints'", function() {
                    console.log('✓ Reset sequence counter for complaints (next complaint will start clean as CF-1001).');
                  });

                  db.run('COMMIT', (errCommit) => {
                    if (errCommit) throw errCommit;
                    console.log('\n✓ Database transaction committed successfully!');

                    // Delete files from uploads folder
                    filesToDelete.forEach(fname => {
                      const fpath = path.join(uploadsDir, fname);
                      if (fs.existsSync(fpath)) {
                        fs.unlinkSync(fpath);
                        console.log(`✓ Removed attachment: ${fname}`);
                      }
                    });

                    // Verification
                    console.log('\n--- VERIFICATION OF REMAINING DATA ---');
                    db.get('SELECT COUNT(*) AS count FROM complaints', (e1, r1) => {
                      console.log(`Remaining complaints: ${r1.count}`);
                    });
                    db.get('SELECT COUNT(*) AS count FROM users', (e2, r2) => {
                      console.log(`Preserved user accounts: ${r2.count}`);
                    });
                    db.get('SELECT COUNT(*) AS count FROM departments', (e3, r3) => {
                      console.log(`Preserved departments: ${r3.count}`);
                      db.close();
                      console.log('\nCleanup finished.');
                    });
                  });
                });
              });
            });
          });
        });
      });
    });
  });
});
