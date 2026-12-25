"""Regressions for the blank marking sheet and attendance-history loss."""
from fastapi.testclient import TestClient

from app.main import app
from app.database import get_db, reset_academic_data

DATE = "2026-09-04"  # a Friday


def _setup():
    with get_db() as conn:
        reset_academic_data(conn)
        cur = conn.cursor()
        cur.execute("INSERT INTO semesters (name, start_month, end_month, active_month, is_active) VALUES ('S', '2026-08', '2026-12', '2026-09', 1)")
        sem = cur.lastrowid
        cur.execute("INSERT INTO subjects (semester_id, code, name, type) VALUES (?, 'T1', 'Theory One', 'Theory')", (sem,))
        subject = cur.lastrowid
        cur.execute("INSERT INTO timetable_slots (semester_id, day_of_week, start_time, end_time, subject_id, slot_type, batch) VALUES (?, 'Friday', '09:00 AM', '10:40 AM', ?, 'Theory', 'All')", (sem, subject))
        slot = cur.lastrowid
        students = []
        for i in range(1, 4):
            cur.execute("INSERT INTO students (reg_no, name, batch, category, semester_id) VALUES (?, ?, 'Batch 1', 'Convener', ?)", (f"32510641000{i}", f"S{i}", sem))
            students.append(cur.lastrowid)
        admin = cur.execute("SELECT id, username FROM admin_accounts WHERE role = 'cr'").fetchone()
    from app.auth import create_access_token
    client = TestClient(app)
    token = create_access_token({"sub": admin["username"], "role": "cr", "name": "CR", "user_id": admin["id"]})
    client.headers.update({"Authorization": f"Bearer {token}"})
    return client, subject, slot, students


def _mark(client, subject, slot, absent):
    return client.post("/api/attendance/mark", json={
        "date": DATE, "day_of_week": "Friday", "subject_id": subject, "slot_id": slot,
        "slot_type": "Theory", "batch": "All", "month": "2026-09", "absent_student_ids": absent})


def _slots(client):
    return client.get(f"/api/attendance/slots-for-date?date={DATE}").json()["slots"]


def test_roster_is_not_empty():
    client, *_ = _setup()
    assert len(client.get("/api/attendance/eligible-students?batch=All").json()) == 3


def test_timetable_correction_keeps_one_marked_class():
    client, subject, slot, students = _setup()
    assert _mark(client, subject, slot, [students[0]]).status_code == 200
    assert client.put(f"/api/timetable/{slot}", json={"start_time": "09:10 AM"}).status_code == 200
    slots = _slots(client)
    assert len(slots) == 1 and slots[0]["is_marked"]
    assert slots[0]["start_time"] == "09:00 AM"
    assert slots[0]["absent_student_ids"] == [students[0]]


def test_deleting_a_period_keeps_history():
    client, subject, slot, _ = _setup()
    assert _mark(client, subject, slot, []).status_code == 200
    assert client.delete(f"/api/timetable/{slot}").status_code == 200
    slots = _slots(client)
    assert len(slots) == 1 and slots[0]["is_marked"] and slots[0]["start_time"] == "09:00 AM"


def test_editing_old_class_keeps_dropped_students_history():
    client, subject, slot, students = _setup()
    assert _mark(client, subject, slot, [students[2]]).status_code == 200
    assert client.put(f"/api/students/{students[2]}/drop", json={}).status_code == 200
    assert _mark(client, subject, slot, []).status_code == 200
    with get_db() as conn:
        row = conn.execute("SELECT status FROM attendance_records WHERE student_id = ?", (students[2],)).fetchone()
    assert row and row["status"] == "Absent"


def test_subject_with_attendance_cannot_be_deleted():
    client, subject, slot, _ = _setup()
    assert _mark(client, subject, slot, []).status_code == 200
    assert client.delete(f"/api/subjects/{subject}").status_code == 409


def test_cancelled_class_cannot_be_marked_until_restored():
    client, subject, slot, _ = _setup()
    assert client.post("/api/attendance/cancel-slot", json={
        "date": DATE, "day_of_week": "Friday", "subject_id": subject, "slot_id": slot,
        "slot_type": "Theory", "batch": "All", "month": "2026-09", "description": "Faculty away"}).status_code == 200
    assert _mark(client, subject, slot, []).status_code == 409
