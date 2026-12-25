import React from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from './AuthContext';
import HabitTracker from './components/HabitTracker';
import ThemeToggle from './components/ThemeToggle';
import UserAvatar from './components/UserAvatar';

/** TaskFlow Personal: the portal for people who signed up for personal use. For now it is the habit tracker. */
export default function PersonalDashboard() {
  const { profile, signOut } = useAuth();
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
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => signOut()}>
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </header>
      <main className="tf-personal-main">
        <HabitTracker />
      </main>
    </div>
  );
}
