# V15.1 - Attendance marking and history safety

## Why marking was blank
- The student-list endpoint ran a second query on the same database cursor, so it always returned an empty list.
- After a page reload the dashboard requested data before the login token was attached.

## Other fixes
- Marking screen: errors and empty states are shown; slow responses cannot cross between classes; the saved class stays selected; success messages stay visible; Cancel Edit restores the saved values; old classes with dropped students can be edited.
- Batch CR/LR can mark custom-day and extra labs for their own batch, and no longer see buttons they cannot use.
- Timetable edits and deletes, setup-wizard re-runs and server restarts no longer delete or duplicate recorded attendance.
- Re-saving a class keeps records of students who have since been dropped or moved batch.
- Cancel and holiday removals are written to the audit log; holidays ask before removing attendance.
- A subject with attendance cannot be deleted; the template cannot overwrite existing attendance.
- Editing a lateral-entry student no longer fails with a server error.
- Imports and wizard re-runs keep existing email and lateral joining dates.
- Undoing a cancellation cannot hit the wrong class; custom-day saves keep cancellations; duplicate extra classes are refused.
- Deleting the active semester keeps CR/LR roles; restore clears rows that are not in the backup.
- A temporary network or server error no longer logs staff out.
