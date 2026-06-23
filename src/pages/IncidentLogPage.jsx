import { API_BASE } from '../config/api';
import React, { useState, useEffect } from 'react';
import GlassCard from '../components/ui/GlassCard';

export default function IncidentLogPage() {
  const [openRowId, setOpenRowId] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters state
  const [dateFilter, setDateFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('All Types');
  const [severityFilter, setSeverityFilter] = useState('All');
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  useEffect(() => {
    const fetchIncidents = async () => {
      try {
        setLoading(true);
        const res = await fetch(`${API_BASE}/api/incidents`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          setIncidents(data.data || []);
        }
      } catch (error) {
        console.error("Failed to fetch incidents:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchIncidents();
    const interval = setInterval(fetchIncidents, 15000);
    return () => clearInterval(interval);
  }, []);

  const toggleRow = (id) => {
    setOpenRowId((prev) => (prev === id ? null : id));
  };

  const handleResolve = async (id) => {
    try {
      // Optimistic UI update
      setIncidents(prev => prev.map(inc => inc.id === id ? { ...inc, status: 'resolved' } : inc));
      
      const res = await fetch(`http://localhost:3001/api/incidents/${id}`, {
      credentials: 'include',
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'resolved' })
      });
      
      if (!res.ok) {
        throw new Error('Gagal memperbarui status');
      }
    } catch (err) {
      console.error(err);
      alert('Gagal menyelesaikan insiden.');
    }
  };

  // Apply filters
  const filteredIncidents = incidents.filter(inc => {
    let pass = true;
    if (typeFilter !== 'All Types' && inc.type !== typeFilter && inc.title !== typeFilter) pass = false;
    if (severityFilter !== 'All' && inc.severity !== severityFilter.toLowerCase()) pass = false;
    // Simple date filter check (Y-m-d)
    if (dateFilter && !new Date(inc.createdAt).toISOString().startsWith(dateFilter)) pass = false;
    return pass;
  });

  const uniqueTypes = [...new Set(incidents.map(inc => inc.type || inc.title).filter(Boolean))];

  // Pagination logic
  const totalPages = Math.ceil(filteredIncidents.length / itemsPerPage);
  const paginatedIncidents = filteredIncidents.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [dateFilter, typeFilter, severityFilter]);

  return (
    <>
      {/* Info Banner */}
      <div className="mb-6 bg-primary/10 border border-primary/20 rounded-xl p-4 flex items-start gap-4">
        <span className="material-symbols-outlined text-primary mt-0.5">info</span>
        <div>
          <h4 className="font-bold text-primary mb-1">Bagaimana Incident Log Tercatat?</h4>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            Incident log tercatat secara otomatis ketika file PCAP dianalisis oleh skrip AI (XGBoost & Heuristic Engine). Jika probabilitas serangan melebihi ambang batas tertentu atau sesuai dengan pola <i>rule-based</i> (seperti Brute Force atau Reconnaissance), insiden akan langsung tersimpan di database dan masuk ke tabel ini untuk ditindaklanjuti.
          </p>
        </div>
      </div>

      {/* Filters Section */}
      <GlassCard className="p-6 rounded-lg mb-8 flex flex-wrap gap-4 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-label-md font-label-md text-on-surface-variant mb-2 ml-1">Date Range</label>
          <div className="relative">
            <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline-variant text-sm">calendar_month</span>
            <input 
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-white/50 border border-lavender/20 focus:ring-primary focus:border-primary outline-none transition-all" 
              type="date"
              value={dateFilter}
              onChange={e => setDateFilter(e.target.value)}
            />
          </div>
        </div>
        
        <div className="flex-1 min-w-[200px]">
          <label className="block text-label-md font-label-md text-on-surface-variant mb-2 ml-1">Threat Type</label>
          <select 
            className="w-full px-4 py-2 rounded-xl bg-white/50 border border-lavender/20 focus:ring-primary focus:border-primary appearance-none outline-none transition-all"
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
          >
            <option>All Types</option>
            {uniqueTypes.map(type => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </div>
        
        <div className="flex-1 min-w-[200px]">
          <label className="block text-label-md font-label-md text-on-surface-variant mb-2 ml-1">Severity</label>
          <div className="flex gap-2">
            <button 
              onClick={() => setSeverityFilter(severityFilter === 'Low' ? 'All' : 'Low')}
              className={`px-3 py-1.5 rounded-full border border-lavender/20 transition-colors text-label-md font-label-md ${severityFilter === 'Low' ? 'bg-primary text-white' : 'bg-white/40 hover:bg-primary/5'}`}>Low</button>
            <button 
              onClick={() => setSeverityFilter(severityFilter === 'Info' ? 'All' : 'Info')}
              className={`px-3 py-1.5 rounded-full border border-lavender/20 transition-colors text-label-md font-label-md ${severityFilter === 'Info' ? 'bg-secondary text-white' : 'bg-white/40 hover:bg-primary/5'}`}>Info</button>
            <button 
              onClick={() => setSeverityFilter(severityFilter === 'Critical' ? 'All' : 'Critical')}
              className={`px-3 py-1.5 rounded-full border transition-colors text-label-md font-label-md ${severityFilter === 'Critical' ? 'bg-error text-white border-error' : 'border-pink-200 bg-pink-50 text-error'}`}>Critical</button>
          </div>
        </div>
        <div className="flex-1 min-w-[150px] flex items-end justify-end">
          <button
            onClick={() => window.open(`${API_BASE}/api/incidents/export`, '_blank')}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm bg-surface-container border border-outline-variant hover:bg-surface-variant hover:text-primary transition-all text-on-surface whitespace-nowrap h-[42px]"
          >
            <span className="material-symbols-outlined text-sm">download</span>
            Export CSV
          </button>
        </div>
      </GlassCard>

      {/* Incident Table */}
      <GlassCard className="rounded-lg overflow-hidden flex flex-col min-h-[500px]">
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-primary/5 border-b border-lavender/10">
                <th className="px-6 py-4 font-label-md text-label-md text-primary">ID</th>
                <th className="px-6 py-4 font-label-md text-label-md text-primary">Waktu</th>
                <th className="px-6 py-4 font-label-md text-label-md text-primary">Tipe</th>
                <th className="px-6 py-4 font-label-md text-label-md text-primary">Source IP</th>
                <th className="px-6 py-4 font-label-md text-label-md text-primary">Severity</th>
                <th className="px-6 py-4 font-label-md text-label-md text-primary">Status</th>
                <th className="px-6 py-4 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lavender/5">
              
              {loading && incidents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-on-surface-variant">Memuat data...</td>
                </tr>
              ) : filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-on-surface-variant">Belum ada insiden yang tercatat.</td>
                </tr>
              ) : (
                paginatedIncidents.map((inc) => (
                  <React.Fragment key={inc.id}>
                    <tr 
                      className={`group cursor-pointer hover:bg-white/40 transition-colors accordion-row ${openRowId === inc.id ? 'accordion-active' : ''}`}
                      onClick={() => toggleRow(inc.id)}
                    >
                      <td className="px-6 py-4 text-on-surface font-bold text-xs uppercase" title={inc.id}>#{inc.id.split('-')[0]}</td>
                      <td className="px-6 py-4 text-on-surface-variant text-sm">{new Date(inc.createdAt).toLocaleString()}</td>
                      <td className="px-6 py-4 text-on-surface">{inc.title || inc.type}</td>
                      <td className="px-6 py-4 text-on-surface-variant font-mono text-sm">{inc.sourceIp || 'N/A'}</td>
                      <td className="px-6 py-4">
                        <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                          inc.severity === 'critical' ? 'bg-pink-100 text-secondary' :
                          inc.severity === 'high' ? 'bg-orange-100 text-orange-700' :
                          inc.severity === 'medium' ? 'bg-yellow-100 text-yellow-700' :
                          inc.severity === 'low' ? 'bg-mint/20 text-on-tertiary-container' :
                          'bg-soft-blue/20 text-on-primary-fixed-variant'
                        }`}>
                          {inc.severity}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`flex items-center gap-1.5 font-semibold ${
                          inc.status === 'open' ? 'text-error' :
                          inc.status === 'resolved' || inc.status === 'closed' ? 'text-tertiary' : 'text-secondary'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${
                            inc.status === 'open' ? 'bg-error animate-pulse' :
                            inc.status === 'resolved' || inc.status === 'closed' ? 'bg-tertiary' : 'bg-secondary'
                          }`}></span>
                          {inc.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="material-symbols-outlined chevron-icon transition-transform text-outline">expand_more</span>
                      </td>
                    </tr>
                    <tr className={`accordion-content-row ${openRowId === inc.id ? '' : 'hidden'}`}>
                      <td className="px-8 bg-surface-container-low/30 overflow-hidden" colSpan="7">
                        <div className="accordion-content py-6">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div>
                              <h4 className="font-bold text-primary mb-3 flex items-center gap-2">
                                <span className="material-symbols-outlined text-sm">description</span> Detail Insiden
                              </h4>
                              <p className="text-sm text-on-surface-variant leading-relaxed">
                                {inc.description || "Tidak ada deskripsi rinci untuk insiden ini."}
                              </p>
                              {inc.affectedSystems?.length > 0 && (
                                <div className="mt-4">
                                  <p className="text-xs font-bold text-outline-variant uppercase tracking-widest mb-2">Affected Systems</p>
                                  <div className="flex gap-2 flex-wrap">
                                    {inc.affectedSystems.map(sys => (
                                      <span key={sys} className="px-2 py-1 bg-white/50 border border-lavender/30 rounded text-xs font-mono">{sys}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                            <div>
                              <h4 className="font-bold text-tertiary mb-3 flex items-center gap-2">
                                <span className="material-symbols-outlined text-sm">lightbulb</span> Tindakan Selanjutnya
                              </h4>
                              <div className="bg-white/60 p-4 rounded-xl border border-mint/20 space-y-2">
                                {inc.status === 'open' ? (
                                  <>
                                    <p className="text-sm text-on-surface">1. Blokir sementara IP <span className="font-mono bg-mint/10 px-1 rounded">{inc.sourceIp || "Terkait"}</span> pada firewall.</p>
                                    <p className="text-sm text-on-surface mb-4">2. Evaluasi log jaringan terkait insiden ini.</p>
                                    <button 
                                      onClick={() => handleResolve(inc.id)}
                                      className="px-4 py-2 mt-2 rounded-full bg-mint/20 text-on-tertiary-container text-sm font-bold spring-btn hover:bg-mint transition-colors flex items-center gap-2"
                                    >
                                      <span className="material-symbols-outlined text-sm">check_circle</span> Selesaikan Insiden
                                    </button>
                                  </>
                                ) : (
                                  <p className="text-sm text-on-surface">Insiden telah ditangani atau ditutup.</p>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
        
        {/* Pagination */}
        <div className="px-6 py-4 bg-white/20 flex items-center justify-between border-t border-lavender/10 mt-auto">
          <p className="text-label-md text-on-surface-variant">Showing {paginatedIncidents.length} of {filteredIncidents.length} incidents</p>
          {totalPages > 1 && (
            <div className="flex gap-2">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="w-10 h-10 flex items-center justify-center rounded-xl border border-lavender/20 bg-primary/5 transition-colors disabled:opacity-50 hover:bg-primary/20"
              >
                <span className="material-symbols-outlined">chevron_left</span>
              </button>
              <button className="w-10 h-10 flex items-center justify-center rounded-xl bg-primary text-white font-bold">{currentPage}</button>
              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="w-10 h-10 flex items-center justify-center rounded-xl border border-lavender/20 bg-primary/5 transition-colors disabled:opacity-50 hover:bg-primary/20"
              >
                <span className="material-symbols-outlined">chevron_right</span>
              </button>
            </div>
          )}
        </div>
      </GlassCard>

      {/* Footer / System Health */}
      <footer className="mt-12 flex justify-between items-center opacity-60">
        <p className="text-xs">© {new Date().getFullYear()} Diskominfotik NIDS Meranti System. All rights reserved.</p>
        <div className="flex gap-6 items-center">
          <span className="flex items-center gap-2 text-xs">
            <span className="w-2 h-2 bg-mint rounded-full animate-pulse"></span> 
            Database Sync: Live
          </span>
          <span className="flex items-center gap-2 text-xs">
            <span className="w-2 h-2 bg-primary rounded-full"></span> 
            Engine Version: 2.5.0-stable
          </span>
        </div>
      </footer>
    </>
  );
}
