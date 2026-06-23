import { API_BASE } from '../config/api';
import React, { useState, useEffect } from 'react';
import MetricCard from '../components/ui/MetricCard';
import AlertItem from '../components/ui/AlertItem';
import QuickActionButton from '../components/ui/QuickActionButton';
import GlassCard from '../components/ui/GlassCard';
import BarChart from '../components/charts/BarChart';
import PcapAnalysisModal from '../components/modals/PcapAnalysisModal';
import { useSocket } from '../contexts/SocketContext';

export default function DashboardPage() {
  const [isPcapModalOpen, setIsPcapModalOpen] = useState(false);
  const [stats, setStats] = useState({
    totalAlerts: 0,
    activeThreats: 0,
    systemHealth: '100%',
    networkLoad: '0 Gbps'
  });
  const [recentAlerts, setRecentAlerts] = useState([]);
  const [threatTrends, setThreatTrends] = useState([]);
  const [timeRange, setTimeRange] = useState('today');

  const handleQuickAction = async (endpoint, actionName) => {
    try {
      const res = await fetch(`http://localhost:3001/api/${endpoint}`, {
      credentials: 'include', method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        alert(`${actionName} berhasil: ${data.data?.message || 'Selesai'}`);
      } else {
        alert(`Gagal ${actionName}: ${data.message}`);
      }
    } catch (err) {
      alert(`Terjadi kesalahan saat memanggil ${actionName}`);
    }
  };


  const fetchData = async () => {
    try {
      // Panggil endpoint yang sudah dibuat oleh subagent backend
      const statsRes = await fetch(`${API_BASE}/api/dashboard/stats`, { credentials: 'include' });
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats({
          totalAlerts: statsData.data?.totalAlerts || 0,
          activeThreats: statsData.data?.activeThreats || 0,
          systemHealth: statsData.data?.systemHealth || '100%',
          networkLoad: statsData.data?.networkLoad || '0 Gbps'
        });
      }

      // Panggil endpoint threat trends
      const trendsRes = await fetch(`http://localhost:3001/api/dashboard/threat-trends?range=${timeRange}`, { credentials: 'include' });
      if (trendsRes.ok) {
        const trendsData = await trendsRes.json();
        setThreatTrends(trendsData.data || []);
      }

      // Panggil endpoint alerts
      const alertsRes = await fetch(`${API_BASE}/api/alerts?limit=5`, { credentials: 'include' });
      if (alertsRes.ok) {
        const alertsRaw = await alertsRes.json();
        const alertsList = Array.isArray(alertsRaw) ? alertsRaw : (alertsRaw.data || []);
        setRecentAlerts(alertsList);
      }
    } catch (error) {
      console.error("Gagal mengambil data dari backend:", error);
    }
  };

  useEffect(() => {
    fetchData();
    // Bisa tambahkan polling setiap 10 detik
    const interval = setInterval(fetchData, 20000);
    return () => clearInterval(interval);
  }, [timeRange]);

  const { socket } = useSocket();
  useEffect(() => {
    if (!socket) return;
    
    const handleNewAlert = () => {
      fetchData();
    };

    socket.on('new-alert', handleNewAlert);
    return () => socket.off('new-alert', handleNewAlert);
  }, [socket, timeRange]);

  return (
    <>
      {/* Key Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <MetricCard
          icon="warning"
          iconColors="bg-error/10 text-error"
          badgeText="Real-time"
          badgeColors="bg-error/10 text-error"
          title="Total Alerts"
          value={stats.totalAlerts.toString()}
          progressValue={Math.min(100, (stats.totalAlerts / 1000) * 100)}
          progressColor="bg-error"
          delay={0}
        />
        <MetricCard
          icon="gpp_maybe"
          iconColors="bg-primary/10 text-primary"
          badgeText="Real-time"
          badgeColors="bg-mint/20 text-tertiary"
          title="Active Threats"
          value={stats.activeThreats.toString()}
          progressValue={Math.min(100, (stats.activeThreats / 100) * 100)}
          progressColor="bg-primary"
          delay={0.1}
        />
        <MetricCard
          icon="health_metrics"
          iconColors="bg-mint/20 text-tertiary"
          badgeText="Optimal"
          badgeColors="bg-mint/20 text-tertiary"
          title="System Health"
          value={stats.systemHealth}
          progressValue={98}
          progressColor="bg-mint"
          delay={0.2}
        />
        <MetricCard
          icon="network_ping"
          iconColors="bg-soft-blue/10 text-secondary"
          badgeText="Normal"
          badgeColors="bg-surface-container-high text-on-surface-variant"
          title="Network Load"
          value={stats.networkLoad}
          progressValue={45}
          progressColor="bg-soft-blue"
          delay={0.3}
        />
      </div>

      {/* Threat Trends Chart Area */}
      <GlassCard className="p-8 rounded-lg mb-8 bouncy-enter" style={{ animationDelay: '0.4s' }}>
        <div className="flex justify-between items-center mb-10">
          <div>
            <h3 className="text-xl font-headline-md text-on-surface">Threat Trends</h3>
            <p className="text-on-surface-variant text-sm">Visualisasi aktivitas ancaman</p>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setTimeRange('today')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${timeRange === 'today' ? 'bg-surface-variant/50 text-primary hover:bg-primary hover:text-white' : 'bg-transparent text-on-surface-variant hover:bg-surface-variant/50'}`}
            >
              Today
            </button>
            <button 
              onClick={() => setTimeRange('weekly')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${timeRange === 'weekly' ? 'bg-surface-variant/50 text-primary hover:bg-primary hover:text-white' : 'bg-transparent text-on-surface-variant hover:bg-surface-variant/50'}`}
            >
              Weekly
            </button>
          </div>
        </div>
        
        <BarChart data={threatTrends} />
        
        <div className="flex justify-between mt-4 text-[10px] text-on-surface-variant font-bold uppercase tracking-widest px-2">
          <span>00:00</span><span>04:00</span><span>08:00</span><span>12:00</span><span>16:00</span><span>20:00</span><span>NOW</span>
        </div>
      </GlassCard>

      {/* Alert List and Quick Actions Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Recent Alerts */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex justify-between items-center px-2">
            <h3 className="font-headline-md text-lg text-on-surface">Recent Alerts</h3>
            <a className="text-primary text-sm font-bold hover:underline" href="/alerts">View All</a>
          </div>
          <div className="space-y-3">
            {recentAlerts.length === 0 ? (
              <p className="text-sm text-on-surface-variant py-4">Belum ada alert dari database.</p>
            ) : (
              recentAlerts.map(alert => {
                const severityConfig = {
                  critical: { icon: 'security_update_warning', colors: 'bg-error/10 text-error' },
                  high: { icon: 'gpp_bad', colors: 'bg-secondary/10 text-secondary' },
                  medium: { icon: 'sync_problem', colors: 'bg-lavender/20 text-primary' },
                  low: { icon: 'info', colors: 'bg-mint/20 text-tertiary' },
                };
                const config = severityConfig[alert.severity] || severityConfig.medium;
                return (
                  <AlertItem
                    key={alert.id}
                    icon={config.icon}
                    iconColors={config.colors}
                    title={alert.type || alert.description}
                    description={`Source: ${alert.sourceIp} • Target: ${alert.destIp}`}
                    severity={alert.severity === 'low' && (alert.type || '').toLowerCase().includes('ping') ? 'INFO' : alert.severity.toUpperCase()}
                  />
                );
              }))
            }
          </div>
        </div>

        {/* Quick Actions */}
        <div className="space-y-4">
          <h3 className="font-headline-md text-lg text-on-surface px-2">Quick Actions</h3>
          <div className="grid grid-cols-2 gap-4">
            <QuickActionButton
              icon="scan"
              label="Run Full Scan"
              baseColors="text-primary border-primary/10"
              hoverColors="hover:bg-primary hover:text-white"
              onClick={() => handleQuickAction('dashboard/scan', 'Run Full Scan')}
            />
            <QuickActionButton
              icon="block"
              label="Isolate IP"
              baseColors="text-error border-error/10"
              hoverColors="hover:bg-error hover:text-white"
              onClick={() => {
                const ip = prompt("Masukkan IP yang akan diisolasi:");
                if(ip) handleQuickAction('dashboard/isolate', `Isolate IP ${ip}`);
              }}
            />
            <QuickActionButton
              icon="file_download"
              label="Export Log"
              baseColors="text-tertiary border-mint/10"
              hoverColors="hover:bg-mint hover:text-white"
              onClick={() => setIsPcapModalOpen(true)}
            />
            <QuickActionButton
              icon="mail"
              label="Send Report"
              baseColors="text-secondary border-secondary/10"
              hoverColors="hover:bg-secondary hover:text-white"
              onClick={() => handleQuickAction('reports/send-telegram', 'Send Report')}
            />
          </div>
          <GlassCard className="p-6 rounded-xl bg-gradient-to-br from-primary/10 to-lavender/10 border-dashed border-primary/30 mt-6">
            <p className="text-xs font-bold text-primary mb-2 uppercase tracking-tighter">System Tip</p>
            <p className="text-sm text-on-surface-variant leading-relaxed italic">
              "Gunakan tombol Export Log untuk menganalisis file PCAP secara langsung dan memasukkan hasilnya ke database."
            </p>
          </GlassCard>
        </div>
      </div>

      {/* Modals */}
      <PcapAnalysisModal 
        isOpen={isPcapModalOpen} 
        onClose={() => {
          setIsPcapModalOpen(false);
          fetchData(); // Refresh data setelah modal ditutup
        }} 
      />
    </>
  );
}
