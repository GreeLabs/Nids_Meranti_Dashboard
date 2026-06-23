import { API_BASE } from '../config/api';
import { useEffect, useState, useCallback } from 'react';
import GlassCard from '../components/ui/GlassCard';
import { useSocket } from '../contexts/SocketContext';

export default function LiveMonitorPage() {
  const [packets, setPackets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, anomalies: 0, normal: 0 });
  const [modelData, setModelData] = useState({ features: [], confidence: 0 });

  useEffect(() => {
    const fetchModelData = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/settings/model/feature-importance`, { credentials: 'include' });
        if (res.ok) {
          const json = await res.json();
          setModelData(json.data);
        }
      } catch (err) {
        console.error("Failed to fetch model data:", err);
      }
    };
    fetchModelData();
  }, []);

  const fetchPackets = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/monitor/packets`, { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        const data = json.data || [];
        setPackets(data);
        
        // Calculate stats from real data
        const anomalies = data.filter(p => p.isAnomaly).length;
        setStats({
          total: data.length,
          anomalies,
          normal: data.length - anomalies
        });
      }
    } catch (err) {
      console.error("Failed to fetch packets:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPackets();
    const interval = setInterval(fetchPackets, 15000); // reduced polling frequency
    return () => clearInterval(interval);
  }, [fetchPackets]);

  const { socket } = useSocket();
  useEffect(() => {
    if (!socket) return;
    
    socket.on('new-packet', (newPackets) => {
      setPackets(prev => {
        const combined = [...newPackets, ...prev];
        return combined.slice(0, 100); // keep last 100
      });
      // Update stats based on incoming
      setStats(prev => {
        const newAnomalies = newPackets.filter(p => p.isAnomaly).length;
        return {
          total: prev.total + newPackets.length,
          anomalies: prev.anomalies + newAnomalies,
          normal: prev.normal + (newPackets.length - newAnomalies)
        };
      });
    });

    return () => socket.off('new-packet');
  }, [socket]);

  return (
    <>
      {/* Real-time Traffic Stream Panel */}
      <GlassCard className="p-6 flex flex-col gap-4">
        <div className="flex justify-between items-end">
          <div>
            <h2 className="font-headline-md text-headline-md text-on-surface">Traffic Stream (60s)</h2>
            <p className="font-body-md text-body-md text-on-surface-variant">Live throughput & anomaly visualization</p>
          </div>
          <div className="flex gap-4">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
              <span className="text-[11px] font-label-md text-on-surface-variant uppercase tracking-wider">Packets/s</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-soft-blue"></span>
              <span className="text-[11px] font-label-md text-on-surface-variant uppercase tracking-wider">Bytes/s</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-baby-pink"></span>
              <span className="text-[11px] font-label-md text-on-surface-variant uppercase tracking-wider">Anomalies</span>
            </div>
          </div>
        </div>
        <div className="h-64 w-full relative">
          <svg className="w-full h-full overflow-visible" viewBox="0 0 1000 200" style={{ transformStyle: 'preserve-3d' }}>
            <line stroke="rgba(0,0,0,0.04)" x1="0" x2="1000" y1="50" y2="50"></line>
            <line stroke="rgba(0,0,0,0.04)" x1="0" x2="1000" y1="100" y2="100"></line>
            <line stroke="rgba(0,0,0,0.04)" x1="0" x2="1000" y1="150" y2="150"></line>
            <path d="M0,150 Q100,140 200,160 T400,130 T600,145 T800,155 T1000,140 L1000,200 L0,200 Z" fill="rgba(125, 211, 252, 0.2)" stroke="#7dd3fc" strokeWidth="2"></path>
            <path d="M0,120 Q100,100 200,110 T400,90 T600,105 T800,95 T1000,110 L1000,200 L0,200 Z" fill="rgba(103, 75, 181, 0.12)" stroke="#674bb5" strokeWidth="3"></path>
            <circle className="animate-ping" cx="600" cy="105" fill="#f9a8d4" r="4"></circle>
            <circle cx="600" cy="105" fill="#f9a8d4" r="4"></circle>
            <path d="M580,105 L600,40 L620,105" fill="none" stroke="#f9a8d4" strokeDasharray="4" strokeWidth="2"></path>
          </svg>
        </div>
      </GlassCard>

      {/* Main Data Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Live Packet Table */}
        <div className="col-span-1 md:col-span-8">
          <GlassCard className="overflow-hidden flex flex-col h-[480px]">
            <div className="p-6 border-b border-white/20 flex justify-between items-center bg-white/20">
              <h3 className="font-headline-md text-headline-md">Live Data Stream</h3>
              <div className="flex gap-2">
                <span className="px-3 py-1 bg-primary/10 rounded-full text-[10px] font-bold text-primary uppercase tracking-widest border border-primary/20">
                  Real-time Feed
                </span>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-0 custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-white/80 backdrop-blur-md z-10">
                  <tr className="text-on-surface-variant text-[11px] font-label-md uppercase tracking-widest border-b border-white/30">
                    <th className="px-6 py-4">Time</th>
                    <th className="px-6 py-4">Src IP</th>
                    <th className="px-6 py-4">Dst IP</th>
                    <th className="px-6 py-4">Port</th>
                    <th className="px-6 py-4">Proto</th>
                    <th className="px-6 py-4">Status</th>
                  </tr>
                </thead>
                <tbody className="text-sm font-body-md" id="packet-tbody">
                  {loading ? (
                    <tr><td colSpan="6" className="text-center py-8 text-on-surface-variant">Memuat data paket...</td></tr>
                  ) : packets.length === 0 ? (
                    <tr><td colSpan="6" className="text-center py-8 text-on-surface-variant">Belum ada data paket di database.</td></tr>
                  ) : (
                  packets.map((packet) => (
                    <tr 
                      key={packet.id} 
                      className={`border-b border-white/10 hover:bg-white/40 transition-colors ${packet.isAnomaly ? 'anomaly-pulse' : ''}`}
                    >
                      <td className="px-6 py-4 text-on-surface-variant tabular-nums">{new Date(packet.timestamp).toLocaleTimeString()}</td>
                      <td className={`px-6 py-4 font-bold ${packet.isAnomaly ? 'text-error' : ''}`}>{packet.sourceIp}</td>
                      <td className="px-6 py-4">{packet.destIp}</td>
                      <td className="px-6 py-4">{packet.destPort}</td>
                      <td className="px-6 py-4 font-bold text-primary">{packet.protocol}</td>
                      <td className="px-6 py-4">
                        {packet.isAnomaly ? (
                          <span className="px-3 py-1 bg-baby-pink/30 text-error rounded-full text-[10px] font-bold border border-baby-pink/30">
                            ANOMALY
                          </span>
                        ) : (
                          <span className="px-3 py-1 bg-mint/20 text-tertiary rounded-full text-[10px] font-bold border border-mint/20">
                            NORMAL
                          </span>
                        )}
                      </td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </div>

        {/* Analysis Row */}
        <div className="col-span-1 md:col-span-4 flex flex-col gap-6">
          {/* XGBoost Feature Importance */}
          <GlassCard className="p-6 flex-1 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline-md text-headline-md">Faktor Penting</h3>
              <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-1 rounded-full border border-primary/20 uppercase tracking-widest">
                XGBOOST
              </span>
            </div>
            <div className="space-y-6 flex-1 flex flex-col justify-center">
              {modelData.features.slice(0, 4).map((feat, i) => {
                const colors = ['primary', 'soft-blue', 'lavender', 'mint'];
                const color = colors[i % colors.length];
                const pct = Math.round(feat.importance * 100);
                return (
                  <div key={feat.feature} className="space-y-2">
                    <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider">
                      <span className="text-on-surface-variant">{feat.feature}</span>
                      <span className={`text-${color}`}>{pct}%</span>
                    </div>
                    <div className="h-2.5 w-full bg-surface-container-highest rounded-full overflow-hidden shadow-inner">
                      <div className={`h-full bg-${color} rounded-full transition-all duration-1000`} style={{ width: `${pct}%` }}></div>
                    </div>
                  </div>
                );
              })}
              {modelData.features.length === 0 && (
                <div className="text-center text-on-surface-variant text-sm">Memuat model data...</div>
              )}
            </div>
          </GlassCard>

          {/* Detection Confidence Meter */}
          <GlassCard className="p-6 bg-primary/5">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-headline-md text-headline-md">Confidence</h3>
              <span className="text-[10px] font-bold text-primary px-2 py-1 bg-white/60 border border-primary/20 rounded-full">
                v2.1_ML
              </span>
            </div>
            <div className="flex items-center gap-6">
              <div className="relative w-24 h-24 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90">
                  <circle className="text-surface-container-highest" cx="48" cy="48" fill="transparent" r="40" stroke="currentColor" strokeWidth="8"></circle>
                  <circle 
                    className="text-primary transition-all duration-1000" 
                    cx="48" 
                    cy="48" 
                    fill="transparent" 
                    r="40" 
                    stroke="currentColor" 
                    strokeDasharray="251.2" 
                    strokeDashoffset="32" 
                    strokeLinecap="round" 
                    strokeWidth="8"
                  ></circle>
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="font-headline-md text-headline-md text-primary">{modelData.confidence ? modelData.confidence.toFixed(1) : '0.0'}</span>
                  <span className="text-[10px] text-primary font-bold mt-1">%</span>
                </div>
              </div>
              <div className="flex-1 space-y-3">
                <div className="h-5 w-full bg-surface-container-highest rounded-full overflow-hidden p-1 shadow-inner relative">
                  <div className="h-full bg-gradient-to-r from-lavender to-primary rounded-full relative" style={{ width: `${modelData.confidence || 0}%` }}>
                    <div className="absolute right-0 top-0 h-full w-4 bg-white/30 blur-sm"></div>
                  </div>
                </div>
                <p className="text-[9px] text-on-surface-variant font-bold uppercase tracking-[0.15em] text-center">
                  Model Reliability Level
                </p>
              </div>
            </div>
          </GlassCard>
        </div>
      </div>
    </>
  );
}
