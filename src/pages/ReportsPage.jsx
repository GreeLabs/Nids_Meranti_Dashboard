import { API_BASE } from '../config/api';
import React, { useState, useEffect } from 'react';
import GlassCard from '../components/ui/GlassCard';
import { useAuth } from '../contexts/AuthContext';

export default function ReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [resolvedPercentage, setResolvedPercentage] = useState('0.0%');

  const fetchReports = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/api/reports`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setReports(data.data || []);
      }

      const alertsRes = await fetch(`${API_BASE}/api/alerts?limit=1000`, { credentials: 'include' });
      if (alertsRes.ok) {
        const alertsData = await alertsRes.json();
        const list = Array.isArray(alertsData) ? alertsData : (alertsData.data || []);
        if (list.length > 0) {
          const resolvedCount = list.filter(a => a.status === 'resolved').length;
          setResolvedPercentage(((resolvedCount / list.length) * 100).toFixed(1) + '%');
        } else {
          setResolvedPercentage('100%');
        }
      }
    } catch (error) {
      console.error("Failed to fetch reports:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
    // Refresh periodically in case reports finish generating
    const interval = setInterval(fetchReports, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleGenerate = async () => {
    try {
      setGenerating(true);
      // Generate a CSV by default for demo
      const res = await fetch(`${API_BASE}/api/reports/generate`, {
      credentials: 'include',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `NIDS Report ${new Date().toLocaleDateString()}`,
          type: 'security_summary',
          format: 'pdf' // Default format is now PDF
        })
      });
      if (res.ok) {
        alert('Laporan berhasil dibuat!');
        fetchReports();
      } else {
        const err = await res.json();
        alert('Gagal: ' + (err.error || 'Unknown error'));
      }
    } catch (error) {
      console.error("Failed to generate report:", error);
      alert('Gagal membuat laporan');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = (id) => {
    window.open(`${API_BASE}/api/reports/download/${id}`, '_blank');
  };

  return (
    <>
      {/* Welcome & Action Row */}
      <div className="flex justify-between items-end mb-10">
        <div>
          <p className="text-primary font-bold uppercase tracking-wider text-xs mb-2">Analytics Overview</p>
          <h3 className="font-headline-lg text-headline-lg text-on-surface">Compliance & Security Audit</h3>
        </div>
        <button 
          onClick={handleGenerate}
          disabled={generating}
          className={`flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-primary to-lavender text-white rounded-full font-label-md text-label-md shadow-lg hover:shadow-lavender/30 hover:scale-105 active:scale-95 transition-all duration-300 ${generating ? 'opacity-70 cursor-not-allowed' : ''}`}
        >
          <span className="material-symbols-outlined">{generating ? 'hourglass_empty' : 'add_circle'}</span>
          {generating ? 'Generating...' : 'Generate New Report'}
        </button>
      </div>

      {/* Key Metrics Bento */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-10">
        <GlassCard className="p-8 rounded-lg relative overflow-hidden group active:scale-[0.98] transition-transform cursor-pointer">
          <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <span className="material-symbols-outlined text-9xl">analytics</span>
          </div>
          <div className="flex flex-col gap-1 relative z-10">
            <span className="text-on-surface-variant font-label-md text-label-md">Total Reports Generated</span>
            <span className="text-headline-xl font-headline-xl text-primary">{reports.length}</span>
            <div className="flex items-center gap-1 text-tertiary mt-4">
              <span className="material-symbols-outlined text-sm">trending_up</span>
              <span className="text-xs font-bold">Real-time sync</span>
            </div>
          </div>
        </GlassCard>

        <GlassCard className="p-8 rounded-lg relative overflow-hidden group active:scale-[0.98] transition-transform cursor-pointer">
          <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <span className="material-symbols-outlined text-9xl">task_alt</span>
          </div>
          <div className="flex flex-col gap-1 relative z-10">
            <span className="text-on-surface-variant font-label-md text-label-md">Resolved Threats in Reports</span>
            <span className="text-headline-xl font-headline-xl text-tertiary">{resolvedPercentage}</span>
            <div className="flex items-center gap-1 text-primary mt-4">
              <span className="material-symbols-outlined text-sm">shield_with_heart</span>
              <span className="text-xs font-bold">System Health: Optimal</span>
            </div>
          </div>
        </GlassCard>

        <GlassCard className="p-8 rounded-lg relative overflow-hidden group active:scale-[0.98] transition-transform cursor-pointer">
          <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
            <span className="material-symbols-outlined text-9xl">calendar_today</span>
          </div>
          <div className="flex flex-col gap-1 relative z-10">
            <span className="text-on-surface-variant font-label-md text-label-md">Scheduled Reports</span>
            <span className="text-headline-xl font-headline-xl text-secondary">0</span>
            <div className="flex items-center gap-1 text-on-surface-variant mt-4 opacity-60">
              <span className="material-symbols-outlined text-sm">schedule</span>
              <span className="text-xs font-bold">Coming Soon</span>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Reports Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        {loading && reports.length === 0 ? (
          <div className="col-span-full p-8 text-center text-on-surface-variant">Memuat laporan...</div>
        ) : reports.length === 0 ? (
          <div className="col-span-full p-8 text-center text-on-surface-variant">Belum ada laporan. Klik "Generate New Report".</div>
        ) : reports.map((report) => (
          <GlassCard key={report.id} className="p-6 rounded-lg flex gap-6 group active:scale-[0.98] transition-transform cursor-pointer hover:-translate-y-1">
            <div className="w-32 h-44 rounded-md overflow-hidden shadow-inner bg-surface-variant/40 flex-shrink-0 relative flex items-center justify-center">
              {/* Fallback image if no real thumbnail */}
              <span className="material-symbols-outlined text-6xl text-primary/30">description</span>
            </div>
            
            <div className="flex-1 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <h4 className="font-headline-md text-on-surface leading-tight pr-4">{report.name}</h4>
                  <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest ${
                    report.status === 'completed' ? 'bg-tertiary/20 text-tertiary' :
                    report.status === 'generating' ? 'bg-secondary/20 text-secondary' :
                    'bg-error/20 text-error'
                  }`}>
                    {report.status}
                  </span>
                </div>
                <p className="text-on-surface-variant text-body-md opacity-70 mb-4">Tipe Laporan: {report.type}</p>
                <div className="flex gap-4 text-xs font-bold text-outline uppercase tracking-wider">
                  <span className="flex items-center gap-1"><span className="material-symbols-outlined text-sm">person</span> {report.generatedBy === 'mock-admin-id-123' ? (user?.name || 'Admin') : report.generatedBy}</span>
                  <span className="flex items-center gap-1"><span className="material-symbols-outlined text-sm">calendar_month</span> {new Date(report.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
              
              <div className="flex gap-3 mt-6">
                <button 
                  disabled={report.status !== 'completed'}
                  className="flex-1 py-2.5 rounded-full border border-primary/20 text-primary font-label-md hover:bg-primary hover:text-white transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={(e) => { e.stopPropagation(); handleDownload(report.id); }}
                >
                  <span className="material-symbols-outlined text-sm">picture_as_pdf</span> Download PDF
                </button>
              </div>
            </div>
          </GlassCard>
        ))}
      </div>
    </>
  );
}
