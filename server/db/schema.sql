-- 连锁牙科诊所管理系统 · SQLite schema
-- 约定：
--   金额一律用「分」存 INTEGER，避免浮点误差
--   日期 TEXT 'YYYY-MM-DD'，时间 TEXT 'HH:MM'，时间戳 TEXT ISO
--   状态值用英文枚举，前端统一映射为中文

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL DEFAULT '08:30-18:00',
  intro TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT 'unknown' CHECK (gender IN ('male','female','unknown')),
  birth_date TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  allergy TEXT NOT NULL DEFAULT '',
  history_summary TEXT NOT NULL DEFAULT '',
  store_id INTEGER NOT NULL REFERENCES stores(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
CREATE INDEX IF NOT EXISTS idx_patients_store ON patients(store_id);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','front','doctor','patient')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  store_id INTEGER REFERENCES stores(id),
  title TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  patient_id INTEGER REFERENCES patients(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_store ON users(store_id);

CREATE TABLE IF NOT EXISTS chairs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled'))
);
CREATE INDEX IF NOT EXISTS idx_chairs_store ON chairs(store_id);

CREATE TABLE IF NOT EXISTS service_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '综合',
  price_cents INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT '次',
  duration_min INTEGER NOT NULL DEFAULT 30,
  is_high_risk INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_services_status ON service_items(status);

CREATE TABLE IF NOT EXISTS schedule_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL REFERENCES users(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  period TEXT NOT NULL CHECK (period IN ('AM','PM')),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  slot_minutes INTEGER NOT NULL DEFAULT 30,
  effective_from TEXT NOT NULL,
  effective_to TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (doctor_id, weekday, period, effective_from)
);
CREATE INDEX IF NOT EXISTS idx_templates_store ON schedule_templates(store_id);

CREATE TABLE IF NOT EXISTS roster_shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL REFERENCES users(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  date TEXT NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('AM','PM')),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'on' CHECK (status IN ('on','suspended','leave','swapped')),
  source TEXT NOT NULL DEFAULT 'template' CHECK (source IN ('template','override')),
  template_id INTEGER REFERENCES schedule_templates(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (doctor_id, date, period)
);
CREATE INDEX IF NOT EXISTS idx_roster_store_date ON roster_shifts(store_id, date);
CREATE INDEX IF NOT EXISTS idx_roster_doctor_date ON roster_shifts(doctor_id, date);

CREATE TABLE IF NOT EXISTS schedule_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL REFERENCES users(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  type TEXT NOT NULL CHECK (type IN ('leave','swap','extra')),
  from_shift_id INTEGER REFERENCES roster_shifts(id),
  target_date TEXT NOT NULL,
  target_period TEXT NOT NULL CHECK (target_period IN ('AM','PM')),
  target_start_time TEXT NOT NULL,
  target_end_time TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  affected_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_status ON schedule_requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_doctor ON schedule_requests(doctor_id);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  no TEXT NOT NULL UNIQUE,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  doctor_id INTEGER NOT NULL REFERENCES users(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  chair_id INTEGER REFERENCES chairs(id),
  shift_id INTEGER REFERENCES roster_shifts(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('AM','PM')),
  type TEXT NOT NULL DEFAULT 'initial' CHECK (type IN ('initial','followup','cleaning','emergency')),
  reason TEXT NOT NULL DEFAULT '',
  plan_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','checked_in','in_progress','completed','cancelled','no_show')),
  source TEXT NOT NULL DEFAULT 'patient' CHECK (source IN ('patient','front')),
  created_by INTEGER REFERENCES users(id),
  cancel_reason TEXT NOT NULL DEFAULT '',
  cancelled_by INTEGER REFERENCES users(id),
  checked_in_at TEXT,
  in_progress_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appt_store_date ON appointments(store_id, date);
CREATE INDEX IF NOT EXISTS idx_appt_doctor_date ON appointments(doctor_id, date);
CREATE INDEX IF NOT EXISTS idx_appt_patient_date ON appointments(patient_id, date);
CREATE UNIQUE INDEX IF NOT EXISTS ux_appt_doctor_slot ON appointments(doctor_id, date, start_time)
  WHERE status IN ('pending','confirmed','checked_in','in_progress');
CREATE UNIQUE INDEX IF NOT EXISTS ux_appt_patient_slot ON appointments(patient_id, date, start_time)
  WHERE status IN ('pending','confirmed','checked_in','in_progress');
CREATE UNIQUE INDEX IF NOT EXISTS ux_appt_chair_slot ON appointments(chair_id, date, start_time)
  WHERE status IN ('pending','confirmed','checked_in','in_progress') AND chair_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  doctor_id INTEGER NOT NULL REFERENCES users(id),
  appointment_id INTEGER UNIQUE REFERENCES appointments(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  date TEXT NOT NULL,
  chief_complaint TEXT NOT NULL DEFAULT '',
  exam_result TEXT NOT NULL DEFAULT '',
  diagnosis TEXT NOT NULL DEFAULT '',
  advice TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  plan_id INTEGER,
  plan_step INTEGER,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','completed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visits_patient ON visits(patient_id, date);
CREATE INDEX IF NOT EXISTS idx_visits_doctor ON visits(doctor_id, date);

CREATE TABLE IF NOT EXISTS tooth_exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  tooth_code TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT '',
  suggestion TEXT NOT NULL DEFAULT '',
  UNIQUE (visit_id, tooth_code)
);

CREATE TABLE IF NOT EXISTS visit_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES service_items(id),
  name_snapshot TEXT NOT NULL,
  tooth_code TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS treatment_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  no TEXT NOT NULL UNIQUE,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  doctor_id INTEGER NOT NULL REFERENCES users(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  title TEXT NOT NULL,
  total_cents INTEGER NOT NULL DEFAULT 0,
  paid_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','agreed','active','completed','rejected','terminated')),
  submitted_at TEXT,
  confirmed_at TEXT,
  rejected_reason TEXT NOT NULL DEFAULT '',
  terminated_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plans_patient ON treatment_plans(patient_id, created_at);

CREATE TABLE IF NOT EXISTS plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES treatment_plans(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES service_items(id),
  name_snapshot TEXT NOT NULL,
  tooth_code TEXT NOT NULL DEFAULT '',
  step INTEGER NOT NULL DEFAULT 1,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  interval_days INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS consent_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES treatment_plans(id),
  patient_user_id INTEGER NOT NULL REFERENCES users(id),
  content_version TEXT NOT NULL DEFAULT 'v1',
  confirmed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  no TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('treatment','reversal')),
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  visit_id INTEGER REFERENCES visits(id),
  plan_id INTEGER REFERENCES treatment_plans(id),
  store_id INTEGER NOT NULL REFERENCES stores(id),
  original_bill_id INTEGER REFERENCES bills(id),
  total_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  deposit_cents INTEGER NOT NULL DEFAULT 0,
  payable_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','cancelled','reversed')),
  created_by INTEGER REFERENCES users(id),
  paid_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bills_patient ON bills(patient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bills_store ON bills(store_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(status);

CREATE TABLE IF NOT EXISTS bill_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES service_items(id),
  name_snapshot TEXT NOT NULL,
  tooth_code TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL REFERENCES bills(id),
  method TEXT NOT NULL CHECK (method IN ('cash','wechat','alipay','card')),
  amount_cents INTEGER NOT NULL,
  received_by INTEGER REFERENCES users(id),
  received_at TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_payments_bill ON payments(bill_id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  related_type TEXT NOT NULL DEFAULT '',
  related_id INTEGER,
  dedupe_key TEXT UNIQUE,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS code_seq (
  prefix TEXT NOT NULL,
  date TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, date)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id INTEGER,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
