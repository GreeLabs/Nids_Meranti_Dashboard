import { API_BASE } from '../../config/api';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
const initialNavItems = [
  { path: '/', label: 'Dashboard', icon: 'dashboard' },
  { path: '/live-monitor', label: 'Live Monitor', icon: 'monitor_heart' },
  { path: '/threat-map', label: 'Threat Map', icon: 'map' },
  { path: '/alerts', label: 'Alerts', icon: 'notifications_active', hasAlert: false },
  { path: '/incident-log', label: 'Incident Log', icon: 'description' },
  { path: '/reports', label: 'Reports', icon: 'assessment' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
];

import { useState, useEffect } from 'react';

export default function Sidebar() {
  const { user, logout } = useAuth();
  const [navItems, setNavItems] = useState(initialNavItems);

  useEffect(() => {
    const fetchUnread = async () => {
      try {
        // Just mock unread count logic for now if API not ready, or call the real one
        // const res = await fetch(`${API_BASE}/api/alerts/unread-count`, { credentials: 'include' });
        // const data = res.ok ? await res.json() : { count: 0 };
        // setNavItems(items => items.map(item => item.path === '/alerts' ? { ...item, hasAlert: data.count > 0 } : item));
      } catch (err) {
        console.error(err);
      }
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <aside className="fixed left-0 top-0 h-full w-[260px] bg-glass-surface dark:bg-deep-plum/80 flex flex-col py-6 px-4 backdrop-blur-xl border-r border-white/20 shadow-[20px_40px_60px_-15px_rgba(59,46,90,0.12)] z-50">
      <div className="flex items-center gap-3 px-2 mb-10">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-primary to-lavender flex items-center justify-center text-white shadow-lg shadow-primary/20">
          <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>
            security
          </span>
        </div>
        <div>
          <h1 className="font-headline-xl text-[1.2rem] leading-none text-primary dark:text-inverse-primary tracking-tight">
            NIDS Meranti
          </h1>
          <p className="font-label-md text-[0.7rem] text-on-surface-variant uppercase tracking-widest mt-1">
            Diskominfotik
          </p>
        </div>
      </div>

      <nav className="flex-1 flex flex-col gap-2 overflow-y-auto custom-scrollbar">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex items-center gap-4 py-3 px-4 rounded-xl transition-all duration-300 relative ${
                isActive
                  ? 'text-primary dark:text-inverse-primary font-bold border-r-4 border-primary bg-surface-variant/30'
                  : 'text-on-surface-variant dark:text-outline-variant hover:text-primary hover:bg-surface-variant/30'
              }`
            }
          >
            <span className="material-symbols-outlined">{item.icon}</span>
            <span className="font-label-md">{item.label}</span>
            {item.hasAlert && (
              <span className="absolute right-4 top-1/2 -translate-y-1/2 w-2 h-2 bg-error rounded-full"></span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-2 border-t border-white/20 pt-6">
        <div className="flex items-center gap-3 px-4 py-2 hover:bg-surface-variant/30 transition-all cursor-pointer rounded-xl group">
          <div className="w-10 h-10 rounded-full border-2 border-primary/20 group-hover:border-primary/40 transition-colors flex items-center justify-center bg-gradient-to-tr from-primary/80 to-lavender/80 text-white font-bold text-lg">
            {user?.name?.charAt(0)?.toUpperCase() || 'A'}
          </div>
          <div className="text-left overflow-hidden">
            <p className="text-sm font-bold text-on-surface leading-none truncate">{user?.name || 'Admin Meranti'}</p>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-tighter mt-1">{user?.role || 'CSO'}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center gap-4 py-3 px-4 rounded-xl text-error hover:bg-error-container/20 transition-all duration-300"
        >
          <span className="material-symbols-outlined">logout</span>
          <span className="font-label-md">Logout</span>
        </button>
      </div>
    </aside>
  );
}
