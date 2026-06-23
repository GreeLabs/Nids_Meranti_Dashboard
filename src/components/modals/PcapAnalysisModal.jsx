import { API_BASE } from '../../config/api';
import React, { useState } from 'react';
import GlassCard from '../ui/GlassCard';

export default function PcapAnalysisModal({ isOpen, onClose }) {
  const [formData, setFormData] = useState({
    kabupaten: '',
    perangkat: '',
    instansi: '',
    latitude: '',
    longitude: '',
  });
  const [file, setFile] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState(null);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file || !formData.kabupaten || !formData.perangkat) {
      setStatus({ type: 'error', message: 'Harap isi field wajib (Kabupaten, Perangkat, dan File PCAP)' });
      return;
    }

    setIsLoading(true);
    setStatus(null);

    const data = new FormData();
    data.append('kabupaten', formData.kabupaten);
    data.append('perangkat', formData.perangkat);
    data.append('instansi', formData.instansi);
    data.append('latitude', formData.latitude || 0);
    data.append('longitude', formData.longitude || 0);
    data.append('pcapFile', file);

    try {
      // Assuming you have an API endpoint at the same origin or via proxy setup in vite.config.js
      const response = await fetch(`${API_BASE}/api/pcap/analyze`, {
        method: 'POST',
        body: data,
        credentials: 'include', // Send session cookies
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || 'Gagal menganalisis file PCAP');
      }

      const result = await response.json();
      setStatus({ type: 'success', message: `Berhasil dianalisis! Alerts ditemukan: ${result.data.alerts}` });
      
      // Auto close after 3s on success
      setTimeout(() => {
        onClose();
        setStatus(null);
      }, 3000);
      
    } catch (error) {
      setStatus({ type: 'error', message: error.message });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm bouncy-enter">
      <GlassCard className="w-full max-w-lg p-6 overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-headline-md text-on-surface">Analisis Log PCAP</h2>
          <button 
            onClick={onClose}
            className="p-2 transition-colors rounded-full hover:bg-surface-variant text-on-surface-variant"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {status && (
          <div className={`p-4 mb-6 text-sm rounded-lg ${status.type === 'error' ? 'bg-error/10 text-error border border-error/20' : 'bg-mint/20 text-tertiary border border-mint/30'}`}>
            {status.message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Kabupaten *</label>
              <input 
                type="text" 
                name="kabupaten"
                value={formData.kabupaten}
                onChange={handleChange}
                placeholder="Contoh: Meranti"
                className="w-full p-3 text-sm transition-colors border rounded-lg bg-surface/50 border-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Perangkat *</label>
              <input 
                type="text" 
                name="perangkat"
                value={formData.perangkat}
                onChange={handleChange}
                placeholder="Contoh: Router_Lt2"
                className="w-full p-3 text-sm transition-colors border rounded-lg bg-surface/50 border-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Instansi</label>
            <input 
              type="text" 
              name="instansi"
              value={formData.instansi}
              onChange={handleChange}
              placeholder="Contoh: Diskominfo"
              className="w-full p-3 text-sm transition-colors border rounded-lg bg-surface/50 border-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Latitude</label>
              <input 
                type="number" 
                step="any"
                name="latitude"
                value={formData.latitude}
                onChange={handleChange}
                placeholder="1.0061"
                className="w-full p-3 text-sm transition-colors border rounded-lg bg-surface/50 border-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Longitude</label>
              <input 
                type="number" 
                step="any"
                name="longitude"
                value={formData.longitude}
                onChange={handleChange}
                placeholder="102.6982"
                className="w-full p-3 text-sm transition-colors border rounded-lg bg-surface/50 border-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface"
              />
            </div>
          </div>

          <div className="pt-2 space-y-1">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">File PCAP *</label>
            <div className="flex items-center justify-center w-full px-6 py-8 transition-colors border-2 border-dashed rounded-lg border-surface-variant bg-surface/30 hover:bg-surface/50 hover:border-primary/50 group cursor-pointer relative">
              <input 
                type="file" 
                accept=".pcap,.pcapng" 
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                required
              />
              <div className="text-center">
                <span className="mb-2 text-3xl material-symbols-outlined text-primary/70 group-hover:text-primary transition-colors">cloud_upload</span>
                <p className="text-sm font-bold text-on-surface">
                  {file ? file.name : "Klik atau drag file PCAP kesini"}
                </p>
                <p className="mt-1 text-xs text-on-surface-variant">Hanya mendukung .pcap dan .pcapng</p>
              </div>
            </div>
          </div>

          <div className="flex gap-3 pt-4 mt-6 border-t border-surface-variant/50">
            <button 
              type="button" 
              onClick={onClose}
              disabled={isLoading}
              className="px-6 py-3 text-sm font-bold transition-colors rounded-lg bg-surface-variant hover:bg-surface-variant/80 text-on-surface-variant disabled:opacity-50"
            >
              Batal
            </button>
            <button 
              type="submit" 
              disabled={isLoading || !file}
              className="flex items-center justify-center flex-1 gap-2 px-6 py-3 text-sm font-bold text-white transition-all rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-glow hover:shadow-glow-lg"
            >
              {isLoading ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
                  Menganalisis...
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[18px]">analytics</span>
                  Mulai Analisis
                </>
              )}
            </button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
