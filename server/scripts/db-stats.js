import { openDb, one, all } from '../src/db.js';

openDb();
const tables = [
  'stores', 'users', 'patients', 'service_items', 'schedule_templates', 'roster_shifts',
  'appointments', 'visits', 'tooth_exams', 'visit_items', 'treatment_plans', 'plan_items',
  'bills', 'bill_items', 'payments', 'notifications', 'schedule_requests',
];
for (const table of tables) {
  console.log(String(table).padEnd(20), one(`SELECT COUNT(*) AS c FROM ${table}`).c);
}
console.log('appointments by status:', all('SELECT status, COUNT(*) AS c FROM appointments GROUP BY status').map((r) => `${r.status}:${r.c}`).join(' '));
console.log('today:', one("SELECT date('now','localtime') AS d").d);
console.log('today appointments:', one("SELECT COUNT(*) AS c FROM appointments WHERE date = date('now','localtime')").c);
console.log('next 7 days:', one("SELECT COUNT(*) AS c FROM appointments WHERE date > date('now','localtime') AND date <= date('now','localtime','+7 day')").c);
console.log('unpaid bills:', one("SELECT COUNT(*) AS c FROM bills WHERE status='unpaid'").c);
console.log('paid revenue cents:', one("SELECT SUM(payable_cents) AS s FROM bills WHERE status='paid'").s);
console.log('pending requests:', one("SELECT COUNT(*) AS c FROM schedule_requests WHERE status='pending'").c);
console.log('latest appointments:', JSON.stringify(all('SELECT id, no, date, start_time, status, patient_id, doctor_id FROM appointments ORDER BY date DESC, id DESC LIMIT 5')));
