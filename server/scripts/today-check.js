import { openDb, all, one } from '../src/db.js';

openDb();
console.log('today appointments:');
for (const row of all("SELECT a.id, a.start_time, a.status, p.name AS patient, d.name AS doctor, s.name AS store FROM appointments a JOIN patients p ON p.id = a.patient_id JOIN users d ON d.id = a.doctor_id JOIN stores s ON s.id = a.store_id WHERE a.date = date('now','localtime') ORDER BY a.start_time")) {
  console.log(`  ${row.start_time} ${row.status} ${row.patient} / ${row.doctor} / ${row.store}`);
}
console.log('pending requests:');
for (const row of all("SELECT r.id, r.type, d.name AS doctor, r.target_date, r.target_period, r.target_start_time, r.target_end_time, r.affected_count FROM schedule_requests r JOIN users d ON d.id = r.doctor_id WHERE r.status='pending'")) {
  console.log(`  #${row.id} ${row.type} ${row.doctor} ${row.target_date} ${row.target_period} ${row.target_start_time}-${row.target_end_time} affected=${row.affected_count}`);
}
console.log('unpaid bills:', one("SELECT COUNT(*) AS c FROM bills WHERE status='unpaid'").c);
console.log('employee counts:', one('SELECT COUNT(*) AS c FROM users').c);
