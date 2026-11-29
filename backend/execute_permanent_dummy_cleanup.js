const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'civicfix.db');
const uploadsDir = path.join(__dirname, 'uploads');
const db = new sqlite3.Database(dbPath);

console.log('===============================================================');
console.log(' CIVICFIX PERMANENT REMOVAL OF DUMMY BUSINESS DATA');
console.log('===============================================================');

db.serialize(() => {
  // 1. Inspect existing complaints
  db.all('SELECT id, complaint_code, title, photo_url, proof_url FROM complaints', (err, rows) => {
    if (err) throw err;
    console.log(`\nIdentified ${rows.length} dummy complaint records to permanently delete:`);
    const filesToDelete = [];
    const ids = [];

    rows.forEach(r => {
      console.log(` - ID ${r.id}: ${r.complaint_code} ("${r.title}")`);
      ids.push(r.id);

      if (r.photo_url) {
        const fname = path.basename(r.photo_url);
        filesToDelete.push(fname);
      }
      if (r.proof_url) {
        const fname = path.basename(r.proof_url);
        filesToDelete.push(fname);
      }
    });

    console.log(`\nIdentified ${filesToDelete.length} dummy attachments to remove:`, filesToDelete);

    // Begin atomic transaction
    db.run('BEGIN TRANSACTION', (errBegin) => {
      if (errBegin) throw errBegin;

      // 2. Delete from citizen_reviews
      db.run('DELETE FROM citizen_reviews', function(e1) {
        if (e1) throw e1;
        console.log(`✓ Deleted ${this.changes} citizen reviews.`);

        // 3. Delete from complaint_timeline
        db.run('DELETE FROM complaint_timeline', function(e2) {
          if (e2) throw e2;
          console.log(`✓ Deleted ${this.changes} complaint timeline events.`);

          // 4. Delete from deadline_history
          db.run('DELETE FROM deadline_history', function(e3) {
            if (e3) throw e3;
            console.log(`✓ Deleted ${this.changes} deadline history entries.`);

            // 5. Delete all complaint-related notifications
            db.run("DELETE FROM notifications WHERE complaint_id IS NOT NULL OR message LIKE '%CF-%'", function(e4) {
              if (e4) throw e4;
              console.log(`✓ Deleted ${this.changes} dummy complaint notifications.`);

              // 6. Delete audit logs referencing dummy complaints
              db.run("DELETE FROM audit_logs WHERE details LIKE '%CF-10%' OR details LIKE '%CF-2%' OR details LIKE '%CF-3%' OR details LIKE '%CF-4%'", function(e5) {
                if (e5) throw e5;
                console.log(`✓ Deleted ${this.changes} audit logs referencing dummy complaints.`);

                // 7. Delete all dummy complaints
                db.run('DELETE FROM complaints', function(e6) {
                  if (e6) throw e6;
                  console.log(`✓ Deleted ${this.changes} dummy complaints from complaints table.`);

                  // 8. Reset sqlite_sequence for complaints so future genuine complaints start cleanly at CF-1001
                  db.run("DELETE FROM sqlite_sequence WHERE name='complaints'", function(e7) {
                    if (e7) console.warn('Could not reset sequence:', e7.message);
                    else console.log('✓ Reset sequence counter for complaints (next complaint will start clean as CF-1001).');

                    db.run('COMMIT', (errCommit) => {
                      if (errCommit) throw errCommit;
                      console.log('\n✓ Database transaction committed successfully!');

                      // Remove attachment files
                      filesToDelete.forEach(fname => {
                        const fpath = path.join(uploadsDir, fname);
                        if (fs.existsSync(fpath)) {
                          try {
                            fs.unlinkSync(fpath);
                            console.log(`✓ Removed attachment: ${fname}`);
                          } catch (e) {
                            console.warn(`Could not delete file ${fname}:`, e.message);
                          }
                        }
                      });

                      // Verify database state
                      console.log('\n--- VERIFICATION OF PERMANENT CLEANUP ---');
                      db.get('SELECT COUNT(*) AS count FROM complaints', (errC, rC) => {
                        console.log(`Active complaints in database: ${rC.count}`);
                      });
                      db.get('SELECT COUNT(*) AS count FROM complaint_timeline', (errT, rT) => {
                        console.log(`Timeline records: ${rT.count}`);
                      });
                      db.get('SELECT COUNT(*) AS count FROM notifications', (errN, rN) => {
                        console.log(`Notifications remaining: ${rN.count}`);
                      });
                      db.get('SELECT COUNT(*) AS count FROM users', (errU, rU) => {
                        console.log(`Preserved genuine user accounts: ${rU.count}`);
                      });
                      db.get('SELECT COUNT(*) AS count FROM departments', (errD, rD) => {
                        console.log(`Preserved municipal departments: ${rD.count}`);
                      });
                      db.get('SELECT COUNT(*) AS count FROM categories', (errCat, rCat) => {
                        console.log(`Preserved complaint categories: ${rCat.count}`);
                        db.close();
                        console.log('\nCleanup script completed successfully.');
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
});
