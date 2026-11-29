// CivicFix - Controlled Demonstration Cleanup Script
// Safely removes confirmed dummy/test artifacts while strictly preserving genuine records & configurations

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'civicfix.db');
const db = new sqlite3.Database(dbPath);

console.log('================================================================');
console.log('   CIVICFIX CONTROLLED DEMO CLEANUP & PURGE SCRIPT              ');
console.log('================================================================\n');

db.serialize(() => {
  // 1. Audit current counts before deletion
  console.log('--- STEP 1: Pre-Cleanup Audit ---');
  db.all('SELECT id, complaint_code, title FROM complaints', (err, comps) => {
    if (err) throw err;
    console.log(`Current complaints count: ${comps.length}`);
    comps.forEach(c => console.log(` - ID: ${c.id} | Code: ${c.complaint_code} | Title: "${c.title}"`));

    // Confirm candidate for deletion: ID 12 (CF-1002 - "Temporary Pothole for Delete Test")
    const testComplaintIds = comps
      .filter(c => c.title.toLowerCase().includes('delete test') || c.title.toLowerCase().includes('temporary pothole'))
      .map(c => c.id);

    console.log(`Confirmed test complaints to remove: ${testComplaintIds.join(', ') || 'None'}`);

    // Begin Transaction
    db.run('BEGIN TRANSACTION', (err) => {
      if (err) throw err;

      // 2. Delete test complaints
      if (testComplaintIds.length > 0) {
        const placeholders = testComplaintIds.map(() => '?').join(',');
        db.run(`DELETE FROM complaints WHERE id IN (${placeholders})`, testComplaintIds, function (delErr) {
          if (delErr) {
            db.run('ROLLBACK');
            throw delErr;
          }
          console.log(`✓ Removed ${this.changes} confirmed test complaint(s) from 'complaints' table.`);
        });
      }

      // 3. Purge orphaned complaint timelines
      db.run(`DELETE FROM complaint_timeline WHERE complaint_id NOT IN (SELECT id FROM complaints)`, function (err) {
        if (err) {
          db.run('ROLLBACK');
          throw err;
        }
        console.log(`✓ Purged ${this.changes} orphaned record(s) from 'complaint_timeline'.`);
      });

      // 4. Purge orphaned deadline histories
      db.run(`DELETE FROM deadline_history WHERE complaint_id NOT IN (SELECT id FROM complaints)`, function (err) {
        if (err) {
          db.run('ROLLBACK');
          throw err;
        }
        console.log(`✓ Purged ${this.changes} orphaned record(s) from 'deadline_history'.`);
      });

      // 5. Purge orphaned reviews
      db.run(`DELETE FROM citizen_reviews WHERE complaint_id NOT IN (SELECT id FROM complaints)`, function (err) {
        if (err) {
          db.run('ROLLBACK');
          throw err;
        }
        console.log(`✓ Purged ${this.changes} orphaned record(s) from 'citizen_reviews'.`);
      });

      // 6. Purge orphaned notifications tied to deleted complaints
      db.run(`DELETE FROM notifications WHERE complaint_id IS NOT NULL AND complaint_id NOT IN (SELECT id FROM complaints)`, function (err) {
        if (err) {
          db.run('ROLLBACK');
          throw err;
        }
        console.log(`✓ Purged ${this.changes} orphaned notification(s) from 'notifications'.`);
      });

      // 7. Reset active worker assignments if assigned complaint no longer exists
      db.run(`
        UPDATE complaints 
        SET assigned_worker_id = NULL, status = 'Submitted' 
        WHERE assigned_worker_id IS NOT NULL 
          AND assigned_worker_id NOT IN (SELECT id FROM users WHERE role = 'WORKER')
      `, function (err) {
        if (err) {
          db.run('ROLLBACK');
          throw err;
        }
        if (this.changes > 0) {
          console.log(`✓ Realigned ${this.changes} complaint assignments with valid worker accounts.`);
        }
      });

      // Commit Transaction
      db.run('COMMIT', (commitErr) => {
        if (commitErr) {
          db.run('ROLLBACK');
          throw commitErr;
        }
        console.log('\n✓ Cleanup transaction committed successfully.');

        // 8. Post-Cleanup Verification
        console.log('\n--- STEP 2: Post-Cleanup State Verification ---');
        db.get('SELECT COUNT(*) as count FROM complaints', (e, r) => console.log(`Remaining complaints: ${r.count}`));
        db.get('SELECT COUNT(*) as count FROM complaint_timeline', (e, r) => console.log(`Remaining timelines: ${r.count}`));
        db.get('SELECT COUNT(*) as count FROM notifications', (e, r) => console.log(`Remaining notifications: ${r.count}`));
        db.get('SELECT COUNT(*) as count FROM citizen_reviews', (e, r) => console.log(`Remaining reviews: ${r.count}`));
        db.get('SELECT COUNT(*) as count FROM users WHERE role = "WORKER"', (e, r) => console.log(`Preserved registered workers: ${r.count} (Target: 50)`));
        db.get('SELECT COUNT(*) as count FROM departments', (e, r) => console.log(`Preserved municipal departments: ${r.count} (Target: 10)`));

        db.all('SELECT id, complaint_code, title, category, status FROM complaints', (e, remaining) => {
          console.log('\nPreserved genuine complaints for review:');
          remaining.forEach(c => console.log(` [PRESERVED] Code: ${c.complaint_code} | Title: "${c.title}" | Status: ${c.status}`));
          db.close();
        });
      });
    });
  });
});
