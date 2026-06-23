import { API_BASE } from '../config/api';
import React, { useState, useEffect, useRef } from 'react';

export default function ThreatMapPage() {
  const svgRef = useRef(null);
  const [geoStats, setGeoStats] = useState({
    topLocations: [],
    recentThreats: [],
    mapPoints: [],
    totalThreats: 0
  });

  useEffect(() => {
    const fetchGeoStats = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/threats/geo-stats`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          setGeoStats(data.data || { topLocations: [], recentThreats: [], mapPoints: [], totalThreats: 0 });
        }
      } catch (err) {
        console.error("Failed to fetch geo stats", err);
      }
    };
    
    fetchGeoStats();
    const interval = setInterval(fetchGeoStats, 30000); // refresh every 30s (geo data doesn't change fast)
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Add some random "pings" to the map every few seconds
    const interval = setInterval(() => {
      const svg = svgRef.current;
      if (!svg) return;
      
      const ping = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      const x = Math.random() * 500 + 100;
      const y = Math.random() * 300 + 100;
      
      ping.setAttribute("cx", x);
      ping.setAttribute("cy", y);
      ping.setAttribute("r", "2");
      ping.setAttribute("fill", "#674bb5");
      ping.innerHTML = `<animate attributeName="r" from="2" to="20" dur="1s" fill="freeze" /><animate attributeName="opacity" from="1" to="0" dur="1s" fill="freeze" />`;
      
      svg.appendChild(ping);
      setTimeout(() => {
        if (svg.contains(ping)) ping.remove();
      }, 1000);
    }, 2500);

    return () => clearInterval(interval);
  }, []);

  return (
    <>
      {/* Interactive Map Section */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-8">
        <div className="col-span-1 md:col-span-12 lg:col-span-9 h-[600px] glass-panel rounded-lg overflow-hidden relative">
          {/* Map Background */}
          <div className="absolute inset-0 opacity-40">
            <img 
              alt="Selatpanjang Map Background" 
              className="w-full h-full object-cover" 
              src="/selatpanjang_map.png" 
            />
          </div>
          
          {/* SVG Layer for Arcs & Markers */}
          <svg ref={svgRef} className="absolute inset-0 w-full h-full z-10 pointer-events-none" viewBox="0 0 1000 600">
            <defs>
              <linearGradient id="arcGradient" x1="0%" x2="100%" y1="0%" y2="0%">
                <stop offset="0%" stopColor="#a78bfa"></stop>
                <stop offset="100%" stopColor="#f9a8d4"></stop>
              </linearGradient>
            </defs>
            {/* Dynamic markers from real threat data */}
            {geoStats.mapPoints && geoStats.mapPoints.length > 0 ? (
              geoStats.mapPoints
                .filter(point => point.instansi || (point.kabupaten && (point.kabupaten.includes('Meranti') || point.kabupaten.includes('Selatpanjang'))))
                .map((point, index) => {
                
                // Randomize position near the center (Selatpanjang) since it's a localized map
                // Center is ~500, 300. We scatter points around it using a seeded approach
                const seed = point.ip ? point.ip.split('.').reduce((a, b) => parseInt(a) + parseInt(b), 0) : index;
                const radius = 50 + (seed % 150);
                const angle = seed * 0.5;
                const x = 500 + Math.cos(angle) * radius;
                const y = 300 + Math.sin(angle) * radius;
                
                const markerColor = point.attackCount > 100 ? '#ba1a1a' :
                                    point.attackCount > 50 ? '#6750A4' :
                                    point.attackCount > 10 ? '#a78bfa' :
                                    '#4ecdc4'; // low/info = mint
                const markerSize = point.attackCount > 100 ? 14 :
                                   point.attackCount > 50 ? 11 :
                                   point.attackCount > 10 ? 9 : 7;

                return (
                  <g key={point.ip || index}>
                    {/* Arc line to Meranti Center (Data Center) */}
                    <path
                      className="arc-line"
                      d={`M${x},${y} Q${(x + 500) / 2},${Math.min(y, 300) - 50} 500,300`}
                      fill="none"
                      opacity="0.4"
                      stroke="url(#arcGradient)"
                      strokeWidth="1.5"
                    />
                    {/* Threat marker */}
                    <circle
                      className="threat-marker shadow-lg"
                      cx={x}
                      cy={y}
                      fill={markerColor}
                      r={markerSize}
                      stroke="white"
                      strokeWidth="2"
                      opacity="0.85"
                      style={{ transformOrigin: `${x}px ${y}px` }}
                    />
                  </g>
                );
              })
            ) : (
              <>
                {/* Fallback hardcoded markers when no data */}
                <path className="arc-line" d="M200,300 Q500,50 820,380" fill="none" opacity="0.6" stroke="url(#arcGradient)" strokeWidth="2"></path>
                <path className="arc-line" d="M450,220 Q650,100 820,380" fill="none" opacity="0.4" stroke="url(#arcGradient)" strokeWidth="2"></path>
                <path className="arc-line" d="M120,400 Q450,150 820,380" fill="none" opacity="0.5" stroke="url(#arcGradient)" strokeWidth="2"></path>
                <circle className="threat-marker shadow-lg" cx="200" cy="300" fill="#f9a8d4" r="12" stroke="white" strokeWidth="2" style={{ transformOrigin: '200px 300px' }}></circle>
                <circle className="threat-marker shadow-lg" cx="450" cy="220" fill="#a78bfa" r="8" stroke="white" strokeWidth="2" style={{ transformOrigin: '450px 220px' }}></circle>
                <circle className="threat-marker shadow-lg" cx="120" cy="400" fill="#ba1a1a" opacity="0.8" r="15" stroke="white" strokeWidth="2" style={{ transformOrigin: '120px 400px' }}></circle>
              </>
            )}

            {/* Destination: Data Center */}
            <g transform="translate(500, 300)">
              <circle className="animate-ping" fill="#674bb5" r="6"></circle>
              <circle fill="#674bb5" r="8" stroke="white" strokeWidth="2"></circle>
              <text className="font-headline-md text-xs fill-primary font-bold" textAnchor="middle" y="-15">DATA CENTER</text>
            </g>
          </svg>
          
          {/* Floating Legend */}
          <div className="absolute bottom-6 left-6 flex flex-col gap-3 p-4 glass-panel rounded-xl z-20">
            <p className="text-label-md font-bold mb-1">Threat Level</p>
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-error"></span>
              <span className="text-label-md text-on-surface-variant">Critical (DDoS)</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-lavender"></span>
              <span className="text-label-md text-on-surface-variant">Medium (Brute Force)</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-mint"></span>
              <span className="text-label-md text-on-surface-variant">Informational (Ping)</span>
            </div>
          </div>
          
          {/* Stats Overlay */}
          <div className="absolute top-6 right-6 flex gap-4 z-20">
            <div className="glass-panel px-6 py-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 bg-error/10 rounded-full flex items-center justify-center">
                <span className="material-symbols-outlined text-error">dangerous</span>
              </div>
              <div>
                <p className="text-label-md text-on-surface-variant">Total Threats All Time</p>
                <p className="text-headline-md text-primary">{geoStats.totalThreats.toLocaleString()}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Top Attacking Locations */}
        <div className="col-span-1 md:col-span-12 lg:col-span-3 flex flex-col gap-6">
          <div className="glass-panel p-6 rounded-lg flex-1">
            <h3 className="text-headline-md mb-6 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">domain</span>
              Top Instansi
            </h3>
            <div className="space-y-5">
              {geoStats.topLocations.length === 0 ? (
                <p className="text-on-surface-variant text-sm">Belum ada data instansi terdampak.</p>
              ) : (
                geoStats.topLocations.map((loc) => (
                  <div key={loc.name} className="flex items-center justify-between group cursor-pointer hover:translate-x-1 transition-transform">
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-primary">domain</span>
                      <div>
                        <p className="text-label-md font-bold">{loc.name === 'Unknown' ? 'Instansi Tidak Diketahui' : loc.name}</p>
                        <p className="text-[10px] text-on-surface-variant">{loc.count.toLocaleString()} Attacks</p>
                      </div>
                    </div>
                    <span className="bg-primary-container/20 text-on-primary-container px-2 py-1 rounded text-[10px] font-bold">
                      {Math.round((loc.count / geoStats.totalThreats) * 100)}%
                    </span>
                  </div>
                ))
              )}
            </div>
            <button className="w-full mt-8 py-3 bg-primary text-white rounded-full font-label-md hover:bg-on-primary-fixed-variant transition-colors spring-hover shadow-lg shadow-primary/20">
              View Detailed Report
            </button>
          </div>
        </div>
      </div>

      {/* Real-time Attack Origin Table */}
      <div className="glass-panel rounded-lg overflow-hidden">
        <div className="p-6 border-b border-white/20 flex justify-between items-center">
          <h3 className="text-headline-md">Real-time Attack Origin</h3>
          <div className="flex gap-2">
            <span className="px-3 py-1 bg-mint/20 text-tertiary rounded-full text-xs font-bold flex items-center gap-1 border border-mint/30">
              <span className="w-2 h-2 rounded-full bg-mint animate-pulse"></span>
              Live Update
            </span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-low/50">
              <tr>
                <th className="px-6 py-4 text-label-md font-bold text-on-surface-variant uppercase tracking-wider">IP Address</th>
                <th className="px-6 py-4 text-label-md font-bold text-on-surface-variant uppercase tracking-wider">Instansi</th>
                <th className="px-6 py-4 text-label-md font-bold text-on-surface-variant uppercase tracking-wider">Perangkat</th>
                <th className="px-6 py-4 text-label-md font-bold text-on-surface-variant uppercase tracking-wider">Threat Type</th>
                <th className="px-6 py-4 text-label-md font-bold text-on-surface-variant uppercase tracking-wider">Count</th>
                <th className="px-6 py-4 text-label-md font-bold text-on-surface-variant uppercase tracking-wider">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {geoStats.recentThreats.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-8 text-center text-on-surface-variant">Belum ada ancaman terbaru.</td>
                </tr>
              ) : (
                geoStats.recentThreats.map(threat => (
                  <tr key={threat.id} className="hover:bg-white/30 transition-colors group">
                    <td className="px-6 py-4 font-mono text-sm text-primary">{threat.ipAddress}</td>
                    <td className="px-6 py-4 flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm">domain</span>
                      {threat.instansi || 'Unknown'}
                    </td>
                    <td className="px-6 py-4 text-sm">{threat.perangkat || 'Unknown'}</td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${
                        threat.severity === 'critical' ? 'bg-error-container text-on-error-container' : 
                        threat.severity === 'high' ? 'bg-secondary-container text-on-secondary-container' : 
                        threat.severity === 'medium' ? 'bg-primary-container text-on-primary-container' :
                        threat.severity === 'low' ? 'bg-mint/20 text-tertiary' :
                        'bg-surface-container-highest text-primary'
                      }`}>
                        {threat.attackType}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-bold">{threat.attackCount}</td>
                    <td className="px-6 py-4 text-xs text-on-surface-variant">
                      {new Date(threat.lastSeenAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
