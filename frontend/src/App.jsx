import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import LoginView from './components/LoginView';
import StudentDashboard from './components/StudentDashboard';
import CrDashboard from './components/CrDashboard';
import { onSessionChange } from './utils/authFetch';

export default function App() {
  const [user, setUser] = useState(() => {
    // For CR/LR: session must be in sessionStorage so re-opening the browser requires password (Item 14)
    // For students: localStorage can be kept for convenience
    const sessionUser = sessionStorage.getItem('knowurattendance_user');
    if (sessionUser) {
      try { return JSON.parse(sessionUser); } catch (e) {}
    }
    const localUser = localStorage.getItem('knowurattendance_user');
    if (localUser) {
      try {
        const parsed = JSON.parse(localUser);
        if (['cr','main_lr','batch_cr','batch_lr','admin'].includes(parsed.role)) {
          localStorage.removeItem('knowurattendance_user');
          return null;
        }
        return parsed;
      } catch (e) {}
    }
    return null;
  });

  const [buildId, setBuildId] = useState('');
  useEffect(() => {
    // Shows which build the server is really running, so a stale server/bundle is obvious.
    fetch('/api/build-info')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) setBuildId(`${String(d.backend || '').slice(0, 7)}-${String(d.frontend || '').slice(0, 7)}`); })
      .catch(() => {});
  }, []);

  const [activeSemester, setActiveSemester] = useState(null);
  const [currentMonth, setCurrentMonth] = useState(() => {
    return localStorage.getItem('knowurattendance_month') || '2026-09';
  });

  const fetchActiveSemester = async ({ forceMonth = false } = {}) => {
    try {
      const res = await fetch('/api/semesters/active');
      if (res.ok) {
        const data = await res.json();
        const storedSemesterId = localStorage.getItem('knowurattendance_semester_id');
        const storedMonth = localStorage.getItem('knowurattendance_month');
        const semesterChanged = storedSemesterId && String(storedSemesterId) !== String(data.id);
        setActiveSemester(data);

        // The active month is a user selection, not a polling value. Polling/focus/visibility
        // refreshes may update semester metadata, but they must never overwrite the month the
        // user is currently viewing. Only first load, an explicit semester switch, or an
        // explicit caller asking to sync the new semester may move the month.
        if (data.active_month && (forceMonth || !storedMonth || semesterChanged)) {
          setCurrentMonth(data.active_month);
          localStorage.setItem('knowurattendance_month', data.active_month);
        }
        localStorage.setItem('knowurattendance_semester_id', String(data.id));
      }
    } catch (err) {
      console.error('Error loading active semester:', err);
    }
  };

  useEffect(() => {
    fetchActiveSemester({ forceMonth: false });
    const refresh = () => fetchActiveSemester({ forceMonth: false });
    const onSemesterChanged = () => fetchActiveSemester({ forceMonth: true });
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    window.addEventListener('semester-changed', onSemesterChanged);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('semester-changed', onSemesterChanged);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Token attach/renewal lives in utils/authFetch.js (installed before first render).
  useEffect(() => onSessionChange(setUser), []);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    if (['cr','main_lr','batch_cr','batch_lr','admin'].includes(userData.role)) {
      sessionStorage.setItem('knowurattendance_user', JSON.stringify(userData));
      localStorage.removeItem('knowurattendance_user');
      localStorage.setItem('attendance_token', userData.token || '');
    } else {
      localStorage.setItem('knowurattendance_user', JSON.stringify(userData));
      sessionStorage.removeItem('knowurattendance_user');
      localStorage.setItem('attendance_token', userData.token || '');
    }
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('knowurattendance_user');
    sessionStorage.removeItem('knowurattendance_user');
    localStorage.removeItem('attendance_token');
  };

  const handleMonthChange = async (newMonth) => {
    setCurrentMonth(newMonth);
    localStorage.setItem('knowurattendance_month', newMonth);
    // If CR/LR, persist the month in backend so it remains same until CR changes it
    if (user && ['cr','main_lr','batch_cr','batch_lr'].includes(user.role) && newMonth !== 'all') {
      try {
        await fetch('/api/semesters/active-month', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active_month: newMonth })
        });
      } catch (err) {
        console.error('Failed to persist active month:', err);
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col antialiased">
      {/* Small fixed buffer so nothing ever renders flush against the very top pixel of the
          page - keeps controls clickable even if a browser/OS toolbar nudges into that space. */}
      <div className="h-2 w-full shrink-0 bg-slate-50" aria-hidden="true" />
      {/* AUCE(A) Header */}
      <Header
        user={user}
        onLogout={handleLogout}
        activeSemester={activeSemester}
        currentMonth={currentMonth}
        onMonthChange={handleMonthChange}
        onSemesterUpdated={fetchActiveSemester}
      />

      {/* Main Content Area */}
      <main className="flex-1">
        {!user ? (
          <LoginView onLoginSuccess={handleLoginSuccess} />
        ) : (['cr','main_lr','batch_cr','batch_lr'].includes(user.role)) ? (
          <CrDashboard
            user={user}
            token={user.token}
            currentMonth={currentMonth}
            activeSemester={activeSemester}
          />
        ) : (
          <StudentDashboard
            user={user}
            token={user.token}
            currentMonth={currentMonth}
            activeSemester={activeSemester}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 space-y-1">
          <p className="font-bold text-slate-700">
            KnowUrAttendance Portal • Computer Science & Systems Engineering
          </p>
          <p className="text-slate-400 text-[11px]">
            Andhra University College of Engineering (Autonomous), Visakhapatnam, Andhra Pradesh
          </p>
          <p className="!mt-3 text-amber-800 font-semibold">
            Unofficial portal: this is not an official attendance portal made by the CSE Department.
            The Class CR is responsible for everything in this portal.
          </p>
          {buildId && <p className="text-slate-300 text-[10px] font-mono">build {buildId}</p>}
        </div>
      </footer>
    </div>
  );
}
