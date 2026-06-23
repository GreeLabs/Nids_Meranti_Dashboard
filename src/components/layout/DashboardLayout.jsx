import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import RuleModal from '../modals/RuleModal';

const routeTitles = {
  '/': 'Overview Sistem',
  '/live-monitor': 'Live Monitor',
  '/threat-map': 'Threat Map',
  '/alerts': 'Alerts Management',
  '/incident-log': 'Incident Log',
  '/reports': 'System Reports',
  '/settings': 'Settings',
};

export default function DashboardLayout() {
  const location = useLocation();
  const pageTitle = routeTitles[location.pathname] || 'Overview Sistem';
  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);

  return (
    <div className="bg-surface selection:bg-primary-container selection:text-on-primary-container min-h-screen text-on-surface">
      {/* Background Atmospheric Effect */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-lavender/20 blur-[120px] rounded-full"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-mint/20 blur-[150px] rounded-full"></div>
      </div>

      <Sidebar />
      <Header pageTitle={pageTitle} />

      {/* Main Canvas */}
      <main className="ml-[260px] flex-1 flex flex-col h-screen overflow-hidden">
        <div className="flex-1 p-8 space-y-6 overflow-y-auto pb-12 pt-24 custom-scrollbar">
          <Outlet />
        </div>
      </main>

      {/* Floating Action Button: Contextual */}
      <button onClick={() => setIsRuleModalOpen(true)} className="fixed bottom-8 right-8 w-16 h-16 bg-gradient-to-br from-primary to-lavender text-white rounded-2xl shadow-xl shadow-primary/40 flex items-center justify-center group hover:scale-110 active:scale-95 transition-all duration-300 z-50">
        <span className="material-symbols-outlined text-3xl group-hover:rotate-12 transition-transform">
          add_moderator
        </span>
        <div className="absolute right-full mr-4 bg-white px-4 py-2 rounded-xl shadow-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity border border-primary/10">
          <p className="text-primary font-bold text-sm whitespace-nowrap">Tambah Rule Baru</p>
        </div>
      </button>
      
      <RuleModal isOpen={isRuleModalOpen} onClose={() => setIsRuleModalOpen(false)} />
    </div>
  );
}
