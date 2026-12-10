PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  student_code TEXT UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('student','staff','admin','technical')),
  password TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS floors (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS floor_layouts (
  floor_id INTEGER PRIMARY KEY REFERENCES floors(id)
);
CREATE TABLE IF NOT EXISTS zones (
  id INTEGER PRIMARY KEY, floor_id INTEGER NOT NULL REFERENCES floors(id),
  name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('quiet','group')),
  photo TEXT
);
CREATE TABLE IF NOT EXISTS study_spaces (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, layout TEXT NOT NULL CHECK(layout IN ('library','canteen','grid')),
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS space_zones (
  zone_id INTEGER PRIMARY KEY REFERENCES zones(id), space_id INTEGER NOT NULL REFERENCES study_spaces(id)
);
CREATE TABLE IF NOT EXISTS seats (
  id TEXT PRIMARY KEY, zone_id INTEGER NOT NULL REFERENCES zones(id),
  x INTEGER NOT NULL CHECK(x BETWEEN 0 AND 11),
  y INTEGER NOT NULL CHECK(y BETWEEN 0 AND 11),
  outlet INTEGER NOT NULL, window INTEGER NOT NULL, accessible INTEGER NOT NULL,
  photo TEXT, published INTEGER NOT NULL DEFAULT 0,
  UNIQUE(zone_id,x,y)
);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY, mime TEXT NOT NULL, content BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY CHECK(id=1), advance_days INTEGER NOT NULL,
  min_minutes INTEGER NOT NULL, max_minutes INTEGER NOT NULL,
  step_minutes INTEGER NOT NULL, grace_minutes INTEGER NOT NULL,
  guests INTEGER NOT NULL
);
INSERT OR IGNORE INTO rules VALUES (1,7,30,240,30,15,1);
CREATE TABLE IF NOT EXISTS hours (
  day INTEGER PRIMARY KEY CHECK(day BETWEEN 0 AND 6),
  opens INTEGER NOT NULL CHECK(opens BETWEEN 0 AND 1439),
  closes INTEGER NOT NULL CHECK(closes BETWEEN 1 AND 1440 AND closes > opens)
);
INSERT OR IGNORE INTO hours VALUES
  (0,480,1080),(1,480,1260),(2,480,1260),(3,480,1260),
  (4,480,1260),(5,480,1260),(6,480,1080);
CREATE TABLE IF NOT EXISTS holidays (date TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  seat_id TEXT NOT NULL REFERENCES seats(id),
  user_id INTEGER REFERENCES users(id),
  guest TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('online','walkin','block')),
  status TEXT NOT NULL CHECK(status IN ('reserved','active','blocked','cancelled','released','expired','completed')),
  starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends > starts),
  created INTEGER NOT NULL, first_start INTEGER, checkin_deadline INTEGER,
  CHECK((kind='online' AND user_id IS NOT NULL) OR
        (kind='walkin' AND ((user_id IS NULL) <> (guest IS NULL))) OR
        (kind='block' AND user_id IS NULL AND guest IS NULL))
);
CREATE INDEX IF NOT EXISTS bookings_seat ON bookings(seat_id, starts, ends)
  WHERE status IN ('reserved','active','blocked');
CREATE INDEX IF NOT EXISTS bookings_user ON bookings(user_id, starts, ends)
  WHERE status IN ('reserved','active','blocked');
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id),
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  action TEXT NOT NULL, at INTEGER NOT NULL, before_state TEXT, after_state TEXT
);
CREATE TABLE IF NOT EXISTS revision (id INTEGER PRIMARY KEY CHECK(id=1), value INTEGER NOT NULL);
INSERT OR IGNORE INTO revision VALUES(1,0);
CREATE TRIGGER IF NOT EXISTS guard_booking_insert BEFORE INSERT ON bookings
WHEN NEW.status IN ('reserved','active','blocked')
BEGIN
  SELECT RAISE(ABORT,'seat_overlap') WHERE EXISTS (
    SELECT 1 FROM bookings WHERE seat_id=NEW.seat_id AND status IN ('reserved','active','blocked')
    AND starts<NEW.ends AND ends>NEW.starts
  );
  SELECT RAISE(ABORT,'student_overlap') WHERE EXISTS (
    SELECT 1 FROM bookings WHERE user_id=NEW.user_id AND status IN ('reserved','active')
    AND starts<NEW.ends AND ends>NEW.starts
  );
END;
CREATE TRIGGER IF NOT EXISTS guard_booking_update BEFORE UPDATE ON bookings
WHEN NEW.status IN ('reserved','active','blocked')
BEGIN
  SELECT RAISE(ABORT,'seat_overlap') WHERE EXISTS (
    SELECT 1 FROM bookings WHERE id<>OLD.id AND seat_id=NEW.seat_id AND status IN ('reserved','active','blocked')
    AND starts<NEW.ends AND ends>NEW.starts
  );
  SELECT RAISE(ABORT,'student_overlap') WHERE EXISTS (
    SELECT 1 FROM bookings WHERE id<>OLD.id AND user_id=NEW.user_id AND status IN ('reserved','active')
    AND starts<NEW.ends AND ends>NEW.starts
  );
END;
CREATE TRIGGER IF NOT EXISTS track_booking_insert AFTER INSERT ON bookings
BEGIN UPDATE revision SET value=value+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS track_booking_update AFTER UPDATE ON bookings
BEGIN UPDATE revision SET value=value+1 WHERE id=1; END;
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id), seat_id TEXT NOT NULL REFERENCES seats(id),
  PRIMARY KEY(user_id,seat_id)
);
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  seat_id TEXT NOT NULL REFERENCES seats(id),
  category TEXT NOT NULL CHECK(category IN ('seat','outlet','photo')),
  detail TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER
);
CREATE TABLE IF NOT EXISTS rooms (
  seat_id TEXT PRIMARY KEY REFERENCES seats(id),
  capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 50),
  board INTEGER NOT NULL, screen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS room_groups (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id), members INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS room_maintenance (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id), reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS visits (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id), entered INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS booking_approvals (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id), approved_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS seat_qr (
  seat_id TEXT PRIMARY KEY REFERENCES seats(id), token TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), zone_id INTEGER NOT NULL REFERENCES zones(id),
  starts INTEGER NOT NULL, ends INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('waiting','offered','accepted','cancelled','expired')),
  booking_id INTEGER REFERENCES bookings(id), hold_until INTEGER,
  room_id TEXT REFERENCES seats(id), members INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_one ON waitlist(user_id,zone_id,starts,ends)
  WHERE state IN ('waiting','offered');
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  event_key TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL,
  created INTEGER NOT NULL, seen INTEGER, emailed INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id,event_key)
);

CREATE TABLE IF NOT EXISTS equipment_settings (
  id INTEGER PRIMARY KEY CHECK(id=1), allow_standalone INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO equipment_settings VALUES(1,0);
CREATE TABLE IF NOT EXISTS equipment_types (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, fixed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS equipment_items (
  id TEXT PRIMARY KEY, type_id INTEGER NOT NULL REFERENCES equipment_types(id),
  location TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', photo TEXT,
  state TEXT NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','maintenance','retired'))
);
CREATE TABLE IF NOT EXISTS equipment_loans (
  id INTEGER PRIMARY KEY, item_id TEXT NOT NULL REFERENCES equipment_items(id),
  user_id INTEGER NOT NULL REFERENCES users(id), booking_id INTEGER REFERENCES bookings(id),
  starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts),
  state TEXT NOT NULL CHECK(state IN ('requested','approved','handed','returned','cancelled')),
  created INTEGER NOT NULL, handed_at INTEGER, returned_at INTEGER, return_note TEXT
);
DROP TRIGGER IF EXISTS equipment_no_overlap_insert;
CREATE TRIGGER equipment_no_overlap_insert BEFORE INSERT ON equipment_loans
WHEN NEW.state IN ('requested','approved','handed')
BEGIN
  SELECT RAISE(ABORT,'equipment_overlap') WHERE EXISTS (
    SELECT 1 FROM equipment_loans WHERE item_id=NEW.item_id
    AND (state='handed' OR (state IN ('requested','approved') AND starts<NEW.ends AND ends>NEW.starts)));
END;
DROP TRIGGER IF EXISTS equipment_no_overlap_update;
CREATE TRIGGER equipment_no_overlap_update BEFORE UPDATE ON equipment_loans
WHEN NEW.state IN ('requested','approved','handed')
BEGIN
  SELECT RAISE(ABORT,'equipment_overlap') WHERE EXISTS (
    SELECT 1 FROM equipment_loans WHERE id<>OLD.id AND item_id=NEW.item_id
    AND (state='handed' OR (state IN ('requested','approved') AND starts<NEW.ends AND ends>NEW.starts)));
END;
CREATE TABLE IF NOT EXISTS equipment_audit (
  id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id),
  loan_id INTEGER NOT NULL REFERENCES equipment_loans(id), action TEXT NOT NULL,
  at INTEGER NOT NULL, before_state TEXT, after_state TEXT
);
