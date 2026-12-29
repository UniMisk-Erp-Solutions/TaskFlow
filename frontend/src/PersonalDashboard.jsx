import React, { useEffect } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from './AuthContext';
import { useAppTheme } from './ThemeContext';
import HabitTracker from './components/HabitTracker';
import ThemeToggle from './components/ThemeToggle';
import UserAvatar from './components/UserAvatar';
import './personal.css';

// The magazine headlines use Fraunces. It is loaded only when the personal portal opens, so other pages stay light;
// until it arrives (or if it can't load) the headlines fall back to the system serif.
const SERIF_HREF = 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&display=swap';

function useSerifFont() {
  useEffect(() => {
    if (document.querySelector(`link[href="${SERIF_HREF}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = SERIF_HREF;
    document.head.appendChild(link);
  }, []);
}

/** TaskFlow Personal: the portal for people who signed up for personal use. For now it is the habit tracker. */
export default function PersonalDashboard() {
  const { profile, signOut } = useAuth();
  useAppTheme(); // the saved light/dark choice applies here, as on the dashboards
  useSerifFont();
  const name = profile?.full_name || profile?.email || '';

  return (
    <div className="tf-personal">
      <header className="tf-personal-bar">
        <div className="tf-personal-brand">
          <img src="/logo-mark.png" alt="" width={28} height={28} />
          <span>TaskFlow</span>
          <span className="tf-personal-badge">Personal</span>
        </div>
        <div className="tf-personal-user">
          <ThemeToggle />
          <UserAvatar profile={profile} size={32} />
          <span className="tf-personal-name">{name}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => signOut()} aria-label="Sign out">
            <LogOut size={14} /> <span className="tf-personal-signout-label">Sign out</span>
          </button>
        </div>
      </header>
      <main className="tf-personal-main">
        <HabitTracker />
      </main>
    </div>
  );
}
