import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

export default function Header({ pageTitle = "Overview Sistem" }) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleSearch = (e) => {
    if (e.key === 'Enter' && e.target.value) {
      navigate(`/incident-log?search=${encodeURIComponent(e.target.value)}`);
    }
  };

  return (
    <header className="fixed top-0 right-0 w-[calc(100%-260px)] h-16 bg-glass-surface/60 dark:bg-deep-plum/40 backdrop-blur-md border-b border-white/10 flex justify-between items-center px-8 z-40">
      <div className="flex items-center gap-4">
        <h2 className="font-headline-md text-headline-md text-primary">{pageTitle}</h2>
        <div className="h-6 w-[1px] bg-outline-variant/30"></div>
        <div className="px-3 py-1 bg-mint/20 text-tertiary text-[11px] font-bold rounded-full border border-mint/30 flex items-center gap-1.5 shadow-sm">
          <span className="w-2 h-2 bg-mint rounded-full animate-pulse"></span>
          LIVE STATUS
        </div>
      </div>
      <div className="flex items-center gap-6">
        <div className="relative group">
          <input
            className="bg-surface-container-low/50 border-none rounded-full px-6 py-2 w-64 text-sm focus:ring-2 focus:ring-primary/30 transition-all outline-none"
            placeholder="Search traffic (Press Enter)..."
            type="text"
            onKeyDown={handleSearch}
          />
          <span className="material-symbols-outlined absolute right-4 top-1/2 -translate-y-1/2 text-on-surface-variant text-sm">
            search
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => alert("Notifikasi belum diintegrasikan")} className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high/50 text-on-surface-variant transition-colors">
            <span className="material-symbols-outlined">notifications</span>
          </button>
          <button onClick={() => navigate('/settings')} className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high/50 text-on-surface-variant transition-colors">
            <span className="material-symbols-outlined">settings</span>
          </button>
          <button onClick={logout} className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high/50 text-error transition-colors">
            <span className="material-symbols-outlined">power_settings_new</span>
          </button>
        </div>
      </div>
    </header>
  );
}
