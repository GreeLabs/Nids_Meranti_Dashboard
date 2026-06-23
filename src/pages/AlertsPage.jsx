import { API_BASE } from '../config/api';
import { useState, useEffect, useRef, useCallback } from 'react';
import GlassCard from '../components/ui/GlassCard';
import { useSocket } from '../contexts/SocketContext';

export default function AlertsPage() {
  const [xgbConfidence, setXgbConfidence] = useState(85);
  const [notifyPriority, setNotifyPriority] = useState(2);
  const [telegramEnabled, setTelegramEnabled] = useState(true);
  const [alerts, setAlerts] = useState([]);
  const [activeFilter, setActiveFilter] = useState('all');
  const [summary, setSummary] = useState({
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    resolved: 0
  });
  
  const notifyLabels = ['Rendah', 'Sedang', 'Kritis Only'];
  const containerRef = useRef(null);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/alerts?limit=50`, { credentials: 'include' });
      if (res.ok) {
        const raw = await res.json();
        const list = Array.isArray(raw) ? raw : (raw.data || []);
        setAlerts(list);
        
        const counts = { critical: 0, high: 0, medium: 0, low: 0, resolved: 0 };
        list.forEach(a => {
          const sev = a.severity ? a.severity.toLowerCase() : '';
          if (a.status === 'resolved') counts.resolved++;
          else if (sev === 'critical') counts.critical++;
          else if (sev === 'high') counts.high++;
          else if (sev === 'medium') counts.medium++;
          else if (sev === 'low') counts.low++;
        });
        setSummary(counts);
      }
    } catch (error) {
      console.error("Failed to fetch alerts:", error);
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 20000); // reduced polling frequency
    return () => clearInterval(interval);
  }, [fetchAlerts]);

  const { socket } = useSocket();
  useEffect(() => {
    if (!socket) return;
    
    socket.on('new-alert', fetchAlerts);
    return () => socket.off('new-alert', fetchAlerts);
  }, [socket, fetchAlerts]);

  const handleResolve = async (id) => {
    try {
      // Optimistic update
      setAlerts(prev => prev.map(a => a.id === id ? { ...a, status: 'resolved' } : a));
      setSummary(prev => ({
        ...prev,
        resolved: prev.resolved + 1
      }));

      const res = await fetch(`http://localhost:3001/api/alerts/${id}/status`, {
        credentials: 'include',
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'resolved' })
      });
      
      if (!res.ok) {
        throw new Error('Failed to update');
      }
    } catch (error) {
      console.error("Failed to resolve alert:", error);
      // Optional: revert optimistic update on failure
    }
  };

  const handleBlockIp = async (ip) => {
    if(!confirm(`Apakah Anda yakin ingin memblokir IP ${ip}?`)) return;
    
    try {
      const res = await fetch(`${API_BASE}/api/ip-block`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ipAddress: ip, reason: 'Blocked from Alerts Page' })
      });
      
      if (res.ok) {
        window.alert(`IP ${ip} berhasil diblokir secara sistem.`);
      } else {
        const err = await res.json();
        window.alert(`Gagal memblokir IP: ${err.error || 'Unknown error'}`);
      }
    } catch (err) {
      console.error("Failed to block IP:", err);
      window.alert("Terjadi kesalahan jaringan.");
    }
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const cards = containerRef.current.querySelectorAll('.glass-card-animate');
    cards.forEach((card, index) => {
      card.style.opacity = '0';
      card.style.transform = 'translateY(20px)';
      setTimeout(() => {
        card.style.transition = 'all 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
        card.style.opacity = '1';
        card.style.transform = 'translateY(0)';
      }, 80 * index);
    });
  }, [alerts.length]); // Re-animate when alerts change

  return (
    <div ref={containerRef}>
      {/* Summary Stats */}
      <section className="grid grid-cols-1 md:grid-cols-5 gap-6 mb-10">
        <GlassCard className="glass-card-animate p-5 rounded-2xl border-l-4 border-error">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">Kritis</p>
          <div className="flex items-end justify-between">
            <h4 className="text-3xl font-headline-xl text-error">{summary.critical}</h4>
            <span className="text-xs text-error font-bold">Real-time</span>
          </div>
        </GlassCard>
        
        <GlassCard className="glass-card-animate p-5 rounded-2xl border-l-4 border-secondary">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">Tinggi</p>
          <div className="flex items-end justify-between">
            <h4 className="text-3xl font-headline-xl text-secondary">{summary.high}</h4>
            <span className="text-xs text-secondary font-bold">Real-time</span>
          </div>
        </GlassCard>
        
        <GlassCard className="glass-card-animate p-5 rounded-2xl border-l-4 border-primary">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">Sedang</p>
          <div className="flex items-end justify-between">
            <h4 className="text-3xl font-headline-xl text-primary">{summary.medium}</h4>
            <span className="text-xs text-primary font-bold">Real-time</span>
          </div>
        </GlassCard>
        
        <GlassCard className="glass-card-animate p-5 rounded-2xl border-l-4 border-mint">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">Informational</p>
          <div className="flex items-end justify-between">
            <h4 className="text-3xl font-headline-xl text-tertiary">{summary.low}</h4>
            <span className="text-xs text-tertiary font-bold">Real-time</span>
          </div>
        </GlassCard>
        
        <GlassCard className="glass-card-animate p-5 rounded-2xl border-l-4 border-mint">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">Terselesaikan</p>
          <div className="flex items-end justify-between">
            <h4 className="text-3xl font-headline-xl text-tertiary">{summary.resolved}</h4>
            <span className="text-xs text-tertiary font-bold">Total</span>
          </div>
        </GlassCard>
      </section>

      {/* Filter Tabs */}
      <section className="mb-10 overflow-x-auto pb-2 flex justify-between items-center gap-4">
        <div className="flex gap-3 min-w-max">
          {[
            { key: 'all', label: 'Semua' },
            { key: 'critical', label: 'Kritis' },
            { key: 'high', label: 'Tinggi' },
            { key: 'medium', label: 'Sedang' },
            { key: 'low', label: 'Informational' },
            { key: 'resolved', label: 'Terselesaikan' },
          ].map(tab => (
            <button 
              key={tab.key}
              onClick={() => setActiveFilter(tab.key)}
              className={`px-6 py-2.5 rounded-full font-label-md text-label-md spring-btn transition-all ${
                activeFilter === tab.key 
                  ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                  : 'bg-glass-surface hover:bg-white text-on-surface-variant'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => window.open(`${API_BASE}/api/alerts/export`, '_blank')}
          className="flex items-center gap-2 px-6 py-2.5 rounded-full font-label-md text-label-md bg-surface-container border border-outline-variant hover:bg-surface-variant hover:text-primary transition-all text-on-surface whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-sm">download</span>
          Export CSV
        </button>
      </section>

      {/* Alerts Grid */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-8 mb-12">
        {(() => {
          const filtered = activeFilter === 'all' ? alerts :
            activeFilter === 'resolved' ? alerts.filter(a => a.status === 'resolved') :
            alerts.filter(a => a.severity && a.severity.toLowerCase() === activeFilter && a.status !== 'resolved');
          
          return filtered.length === 0 ? (
            <div className="col-span-full p-8 text-center text-on-surface-variant">
              {activeFilter === 'all' ? 'Belum ada log ancaman dalam database.' : `Tidak ada alert dengan filter "${activeFilter}".`}
            </div>
          ) : (
          filtered.map(alert => (
            <GlassCard key={alert.id} className="glass-card-animate p-6 rounded-lg relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-4">
                <span className={`px-4 py-1.5 rounded-full font-label-md text-[12px] flex items-center gap-1.5 ${
                  alert.severity === 'critical' ? 'bg-error-container text-on-error-container' :
                  alert.severity === 'high' ? 'bg-secondary-container text-on-secondary-container' :
                  alert.severity === 'low' ? 'bg-mint/20 text-tertiary' :
                  'bg-primary-container text-on-primary-container'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${
                    alert.severity === 'critical' ? 'bg-error animate-pulse' :
                    alert.severity === 'high' ? 'bg-secondary' :
                    alert.severity === 'low' ? 'bg-mint' : 'bg-primary'
                  }`}></span>
                  {alert.severity === 'low' ? 'INFO' : alert.severity.toUpperCase()}
                </span>
              </div>
              <div className="flex flex-col h-full">
                <div className="flex items-start gap-4 mb-6">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    alert.severity?.toLowerCase() === 'critical' ? 'bg-error-container/50 text-error' :
                    alert.severity?.toLowerCase() === 'high' ? 'bg-secondary-container/50 text-secondary' :
                    alert.severity?.toLowerCase() === 'low' ? 'bg-mint/20 text-tertiary' :
                    'bg-primary-container/50 text-primary'
                  }`}>
                    <span className="material-symbols-outlined text-3xl">
                      {alert.severity?.toLowerCase() === 'critical' ? 'storm' : alert.severity?.toLowerCase() === 'high' ? 'key' : alert.severity?.toLowerCase() === 'low' ? 'network_ping' : 'info'}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-headline-md text-headline-md text-on-background">{alert.type || "Anomali Terdeteksi"}</h3>
                    <p className="text-on-surface-variant text-sm mt-1">{alert.description || "Analisis otomatis oleh model XGBoost."}</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4 mb-6">
                  <div className="bg-surface-container-lowest/50 p-3 rounded-xl border border-white/40">
                    <p className="text-[10px] text-outline-variant font-bold uppercase tracking-wider mb-1">Source IP</p>
                    <p className="font-mono text-primary font-bold">{alert.sourceIp}:{alert.sourcePort || '-'}</p>
                  </div>
                  <div className="bg-surface-container-lowest/50 p-3 rounded-xl border border-white/40">
                    <p className="text-[10px] text-outline-variant font-bold uppercase tracking-wider mb-1">Target IP</p>
                    <p className="font-mono text-primary font-bold">{alert.destIp}:{alert.destPort || '-'}</p>
                  </div>
                </div>
                
                <div className="flex items-center justify-between mb-8">
                  <div className="flex gap-6">
                    <div>
                      <p className="text-[10px] text-outline-variant font-bold uppercase mb-1">AI Confidence</p>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-headline-md text-on-background">
                          {alert.aiConfidence ? (alert.aiConfidence * 100).toFixed(1) : '0'}%
                        </span>
                        <span className="material-symbols-outlined text-mint text-sm">verified</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-outline-variant font-bold uppercase mb-1">Timestamp</p>
                    <p className="text-sm text-on-surface-variant">
                      {new Date(alert.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                
                <div className="mt-auto pt-6 border-t border-white/20 flex flex-wrap gap-2">
                  <button 
                    onClick={() => handleBlockIp(alert.sourceIp)}
                    className="px-4 py-2 rounded-full bg-error/10 text-error text-sm font-bold spring-btn hover:bg-error hover:text-white transition-colors flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-sm">block</span> Blokir IP
                  </button>
                  {alert.status !== 'resolved' && (
                    <button 
                      onClick={() => handleResolve(alert.id)}
                      className="px-4 py-2 rounded-full bg-mint/20 text-on-tertiary-container text-sm font-bold spring-btn hover:bg-mint transition-colors flex items-center gap-2"
                    >
                      <span className="material-symbols-outlined text-sm">check_circle</span> Selesaikan
                    </button>
                  )}
                  {alert.status === 'resolved' && (
                    <span className="px-4 py-2 flex items-center gap-2 text-tertiary font-bold text-sm">
                      <span className="material-symbols-outlined text-sm">done_all</span> Terselesaikan
                    </span>
                  )}
                </div>
              </div>
            </GlassCard>
          ))
        )})()}
      </section>

      {/* Threshold Settings */}
      <section className="glass-card-animate glass-card p-8 rounded-lg mb-12">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-full bg-lavender/20 flex items-center justify-center text-primary">
            <span className="material-symbols-outlined">tune</span>
          </div>
          <h2 className="font-headline-md text-headline-md text-on-background">Threshold Settings</h2>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
          {/* XGBoost Confidence Slider */}
          <div>
            <div className="flex justify-between items-center mb-4">
              <label className="font-bold text-on-surface-variant flex items-center gap-2">
                XGBoost Confidence Level
                <span className="material-symbols-outlined text-sm text-outline cursor-help">help_outline</span>
              </label>
              <span className="px-4 py-1 rounded-full bg-primary-fixed text-primary font-bold">
                {xgbConfidence}%
              </span>
            </div>
            <input 
              className="custom-slider" 
              max="100" 
              min="50" 
              type="range" 
              value={xgbConfidence}
              onChange={(e) => setXgbConfidence(parseInt(e.target.value))}
            />
            <div className="flex justify-between mt-3 text-[10px] font-bold text-outline uppercase tracking-widest">
              <span>Sensitif</span>
              <span>Konservatif</span>
            </div>
            <p className="text-sm text-outline-variant mt-4 leading-relaxed">
              Menentukan seberapa yakin model AI dalam mengklasifikasikan paket sebagai ancaman sebelum memicu peringatan.
            </p>
          </div>
          
          {/* Notification Frequency Slider */}
          <div>
            <div className="flex justify-between items-center mb-4">
              <label className="font-bold text-on-surface-variant flex items-center gap-2">
                Notification Priority Filter
                <span className="material-symbols-outlined text-sm text-outline cursor-help">help_outline</span>
              </label>
              <span className="px-4 py-1 rounded-full bg-secondary-fixed text-secondary font-bold">
                {notifyLabels[notifyPriority - 1]}
              </span>
            </div>
            <input 
              className="custom-slider" 
              max="3" 
              min="1" 
              type="range" 
              value={notifyPriority}
              onChange={(e) => setNotifyPriority(parseInt(e.target.value))}
            />
            <div className="flex justify-between mt-3 text-[10px] font-bold text-outline uppercase tracking-widest">
              <span>Semua</span>
              <span>Kritis</span>
            </div>
            
            <div className="mt-6 flex gap-4">
              <label className="flex items-center gap-3 cursor-pointer group">
                <input 
                  type="checkbox" 
                  className="hidden" 
                  checked={telegramEnabled} 
                  onChange={(e) => setTelegramEnabled(e.target.checked)} 
                />
                <div className={`relative w-12 h-6 rounded-full transition-colors ${telegramEnabled ? 'bg-mint/30' : 'bg-surface-container-highest'}`}>
                  <div className={`absolute left-1 top-1 w-4 h-4 bg-white rounded-full transition-transform ${telegramEnabled ? 'translate-x-6' : 'translate-x-0'}`}></div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">send</span>
                  <span className="text-sm font-bold text-on-surface-variant">Telegram</span>
                </div>
              </label>
            </div>
          </div>
        </div>
        
        <div className="mt-10 pt-8 border-t border-white/20 flex justify-end">
          <button 
            onClick={() => {
              window.alert('Konfigurasi berhasil disimpan. (Simulasi)');
            }}
            className="px-8 py-3 rounded-full bg-primary text-white font-bold shadow-xl shadow-primary/20 spring-btn flex items-center gap-3"
          >
            Simpan Konfigurasi <span className="material-symbols-outlined">save</span>
          </button>
        </div>
      </section>
    </div>
  );
}
