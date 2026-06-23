import { API_BASE } from '../config/api';
import React, { useState, useEffect } from 'react';
import GlassCard from '../components/ui/GlassCard';

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('general');
  const [sensitivityValue, setSensitivityValue] = useState(74);
  const [notifications, setNotifications] = useState({ email: false, telegram: true, sms: false });
  const [saving, setSaving] = useState(false);
  const [systemName, setSystemName] = useState('NIDS Meranti Cluster-01');
  const [originalConfig, setOriginalConfig] = useState(null);
  const [users, setUsers] = useState([]);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'viewer', password: '' });

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const [xgbRes, notifRes] = await Promise.all([
          fetch(`${API_BASE}/api/settings/xgb_threshold`, { credentials: 'include' }),
          fetch(`${API_BASE}/api/settings/notifications`, { credentials: 'include' })
        ]);
        
        if (xgbRes.ok) {
          const json = await xgbRes.json();
          if (json.data && typeof json.data.threshold === 'number') {
            setSensitivityValue(Math.round(json.data.threshold * 100));
          }
        }
        if (notifRes.ok) {
          const json = await notifRes.json();
          if (json.data) {
            setNotifications(json.data);
          }
        }
        
        // Save original for discard
        setOriginalConfig({
          sensitivityValue: Math.round((await xgbRes.clone().json()).data?.threshold * 100 || 74),
          notifications: (await notifRes.clone().json()).data || { email: false, telegram: true, sms: false },
          systemName: 'NIDS Meranti Cluster-01'
        });
      } catch (err) {
        console.error("Failed to fetch settings", err);
      }
    };
    const fetchUsersList = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/users`, { credentials: 'include' });
        if (res.ok) {
          const json = await res.json();
          setUsers(json.data || []);
        }
      } catch(err) {
        console.error("Failed to fetch users", err);
      }
    };
    fetchConfig();
    fetchUsersList();
  }, []);

  const handleInviteUser = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/api/users/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(inviteForm)
      });
      if (res.ok) {
        const json = await res.json();
        setUsers([...users, json.data]);
        setIsInviteModalOpen(false);
        setInviteForm({ name: '', email: '', role: 'viewer', password: '' });
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to invite user');
      }
    } catch (err) {
      console.error(err);
      alert('Network error');
    }
  };

  const handleDeleteUser = async (id) => {
    if(!confirm("Yakin ingin menghapus user ini?")) return;
    try {
      const res = await fetch(`${API_BASE}/api/users/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) {
        setUsers(users.filter(u => u.id !== id));
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to delete user');
      }
    } catch(err) {
      console.error(err);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const [xgbRes, notifRes] = await Promise.all([
        fetch(`${API_BASE}/api/settings/xgb_threshold`, {
      credentials: 'include',
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ threshold: sensitivityValue / 100.0 })
        }),
        fetch(`${API_BASE}/api/settings/notifications`, {
      credentials: 'include',
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(notifications)
        })
      ]);
      
      if (xgbRes.ok && notifRes.ok) {
        alert("Konfigurasi berhasil disimpan!");
      } else {
        alert("Gagal menyimpan konfigurasi.");
      }
    } catch (err) {
      console.error("Failed to save settings", err);
      alert("Terjadi kesalahan saat menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  // Helper to determine badge properties based on slider value
  const getSensitivityBadge = () => {
    if (sensitivityValue < 33) {
      return {
        text: `Relaxed (${sensitivityValue}%)`,
        className: 'px-3 py-1 bg-mint/20 text-tertiary rounded-full text-xs font-bold'
      };
    } else if (sensitivityValue < 66) {
      return {
        text: `Balanced (${sensitivityValue}%)`,
        className: 'px-3 py-1 bg-primary/10 text-primary rounded-full text-xs font-bold'
      };
    } else {
      return {
        text: `High (${sensitivityValue}%)`,
        className: 'px-3 py-1 bg-error-container text-on-error-container rounded-full text-xs font-bold'
      };
    }
  };

  const sensitivityBadge = getSensitivityBadge();

  return (
    <>
      {/* Tabs Navigation */}
      <div className="flex gap-4 mb-8">
        <button 
          onClick={() => setActiveTab('general')}
          className={`px-6 py-3 rounded-full font-label-md transition-all duration-300 ${activeTab === 'general' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:bg-white/60'}`}
        >
          General
        </button>
        <button 
          onClick={() => setActiveTab('security')}
          className={`px-6 py-3 rounded-full font-label-md transition-all duration-300 ${activeTab === 'security' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:bg-white/60'}`}
        >
          Security
        </button>
        <button 
          onClick={() => setActiveTab('users')}
          className={`px-6 py-3 rounded-full font-label-md transition-all duration-300 ${activeTab === 'users' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:bg-white/60'}`}
        >
          Users
        </button>
        <button 
          onClick={() => setActiveTab('notifications')}
          className={`px-6 py-3 rounded-full font-label-md transition-all duration-300 ${activeTab === 'notifications' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:bg-white/60'}`}
        >
          Notifications
        </button>
      </div>

      {/* Sections Container */}
      <div className="relative pb-24">
        
        {/* General Settings Section */}
        {activeTab === 'general' && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="col-span-1 md:col-span-12 lg:col-span-8 space-y-6">
              <GlassCard className="p-8 rounded-lg">
                <h3 className="font-headline-md text-on-surface mb-6">System Identity</h3>
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="font-label-md text-on-surface-variant">System Name</label>
                      <input 
                        value={systemName}
                        onChange={(e) => setSystemName(e.target.value)}
                        className="w-full bg-white/40 border border-outline-variant/30 rounded-full px-6 py-3 font-body-md focus:border-primary outline-none transition-all" 
                        type="text" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="font-label-md text-on-surface-variant">Environment</label>
                      <select className="w-full bg-white/40 border border-outline-variant/30 rounded-full px-6 py-3 font-body-md appearance-none outline-none focus:border-primary transition-all">
                        <option>Production</option>
                        <option>Staging</option>
                        <option>Development</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="font-label-md text-on-surface-variant">Timezone</label>
                      <select className="w-full bg-white/40 border border-outline-variant/30 rounded-full px-6 py-3 font-body-md appearance-none outline-none focus:border-primary transition-all">
                        <option>(GMT+07:00) Jakarta, Bangkok</option>
                        <option>(GMT+00:00) UTC</option>
                        <option>(GMT-05:00) Eastern Time</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="font-label-md text-on-surface-variant">Language</label>
                      <select className="w-full bg-white/40 border border-outline-variant/30 rounded-full px-6 py-3 font-body-md appearance-none outline-none focus:border-primary transition-all">
                        <option>English (US)</option>
                        <option>Bahasa Indonesia</option>
                        <option>Malay</option>
                      </select>
                    </div>
                  </div>
                </div>
              </GlassCard>

              <GlassCard className="p-8 rounded-lg">
                <h3 className="font-headline-md text-on-surface mb-6">Maintenance Window</h3>
                <div className="flex items-center justify-between p-4 bg-primary/5 rounded-2xl border border-primary/10">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-primary text-3xl">update</span>
                    <div>
                      <p className="font-label-md text-primary">Auto-Updates Enabled</p>
                      <p className="text-sm text-on-surface-variant">System will update during low traffic (02:00 - 04:00 AM)</p>
                    </div>
                  </div>
                  <input defaultChecked className="custom-toggle" type="checkbox" />
                </div>
              </GlassCard>
            </div>
            
            <div className="col-span-1 md:col-span-12 lg:col-span-4 space-y-6">
              <GlassCard className="p-8 rounded-lg text-center">
                <div className="w-24 h-24 bg-gradient-to-tr from-lavender to-primary rounded-full mx-auto mb-4 flex items-center justify-center text-white text-4xl shadow-xl shadow-primary/20">
                  <span className="material-symbols-outlined text-5xl">cloud_done</span>
                </div>
                <h4 className="font-headline-md text-on-surface">Cloud Sync Active</h4>
                <p className="text-on-surface-variant mb-6 text-sm">Last backup: 22 minutes ago</p>
                <button className="w-full py-3 bg-white border border-primary/20 text-primary font-label-md rounded-full hover:bg-primary/5 transition-colors">
                  Manual Backup Now
                </button>
              </GlassCard>
            </div>
          </section>
        )}

        {/* Security Configuration Section */}
        {activeTab === 'security' && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="col-span-1 md:col-span-12 lg:col-span-7 space-y-6">
              <GlassCard className="p-8 rounded-lg">
                <h3 className="font-headline-md text-on-surface mb-6">Detection Sensitivity</h3>
                <div className="space-y-8">
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <label className="font-label-md text-on-surface-variant">Anomaly Detection Threshold (XGBoost)</label>
                      <span className={sensitivityBadge.className}>{sensitivityBadge.text}</span>
                    </div>
                    <input 
                      className="w-full h-2 bg-surface-variant rounded-full appearance-none cursor-pointer accent-primary" 
                      max="100" min="0" type="range" 
                      value={sensitivityValue}
                      onChange={(e) => setSensitivityValue(parseInt(e.target.value))}
                    />
                    <div className="flex justify-between text-[10px] uppercase tracking-wider text-outline">
                      <span>Relaxed</span>
                      <span>Balanced</span>
                      <span>Paranoid</span>
                    </div>
                  </div>
                  
                  <hr className="border-outline-variant/20" />
                  
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-label-md text-on-surface">Deep Packet Inspection</p>
                        <p className="text-xs text-on-surface-variant">Inspect full payload for obfuscated threats</p>
                      </div>
                      <input defaultChecked className="custom-toggle" type="checkbox" />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-label-md text-on-surface">Brute-force Protection</p>
                        <p className="text-xs text-on-surface-variant">Lock accounts after 5 failed attempts</p>
                      </div>
                      <input defaultChecked className="custom-toggle" type="checkbox" />
                    </div>
                  </div>
                </div>
              </GlassCard>
              
              <GlassCard className="p-8 rounded-lg">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="font-headline-md text-on-surface">Firewall Rules</h3>
                  <button className="flex items-center gap-2 text-primary font-label-md hover:opacity-80 transition-opacity">
                    <span className="material-symbols-outlined text-lg">add_circle</span> Add Rule
                  </button>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-4 bg-white/40 rounded-2xl border border-white/20 spring-hover cursor-pointer">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-mint/20 flex items-center justify-center text-tertiary">
                        <span className="material-symbols-outlined">verified_user</span>
                      </div>
                      <div>
                        <p className="font-label-md text-on-surface">Allow Internal Traffic</p>
                        <p className="text-xs text-on-surface-variant">192.168.1.0/24 → Any</p>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-mint/20 text-tertiary rounded-full text-xs font-bold">Active</span>
                  </div>
                  
                  <div className="flex items-center justify-between p-4 bg-white/40 rounded-2xl border border-white/20 spring-hover cursor-pointer">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-error-container/40 flex items-center justify-center text-error">
                        <span className="material-symbols-outlined">block</span>
                      </div>
                      <div>
                        <p className="font-label-md text-on-surface">Block Known Botnets</p>
                        <p className="text-xs text-on-surface-variant">Global Blacklist → Port 80, 443</p>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-error-container text-on-error-container rounded-full text-xs font-bold">Blocking</span>
                  </div>
                </div>
              </GlassCard>
            </div>
            
            <div className="col-span-1 md:col-span-12 lg:col-span-5 space-y-6">
              <GlassCard className="p-8 rounded-lg">
                <h3 className="font-headline-md text-on-surface mb-6">API Access</h3>
                <div className="space-y-4">
                  <div className="p-4 bg-deep-plum text-white rounded-2xl overflow-hidden relative">
                    <p className="text-[10px] uppercase opacity-60 mb-2">Primary API Key</p>
                    <div className="flex items-center justify-between relative z-10">
                      <code className="font-mono text-sm tracking-widest">sk_meranti_••••••••88d2</code>
                      <button className="material-symbols-outlined text-lg opacity-60 hover:opacity-100 transition-opacity">content_copy</button>
                    </div>
                    <div className="absolute -right-4 -bottom-4 w-20 h-20 bg-primary/20 blur-2xl rounded-full"></div>
                  </div>
                  <p className="text-xs text-on-surface-variant italic px-2">Managed integrations: 4 active tokens</p>
                  <button className="w-full py-3 bg-primary text-white rounded-full font-label-md shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all">
                    Rotate All Keys
                  </button>
                </div>
              </GlassCard>
            </div>
          </section>
        )}

        {/* User Management Section */}
        {activeTab === 'users' && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8">
            <GlassCard className="p-8 rounded-lg">
              <div className="flex justify-between items-center mb-8">
                <div>
                  <h3 className="font-headline-md text-on-surface">Team Management</h3>
                  <p className="text-on-surface-variant text-sm">Assign roles and monitor active sessions</p>
                </div>
                <button onClick={() => setIsInviteModalOpen(true)} className="px-6 py-3 bg-primary text-white rounded-full font-label-md flex items-center gap-2 hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-primary/20">
                  <span className="material-symbols-outlined">person_add</span> Invite User
                </button>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-outline-variant/30 text-on-surface-variant font-label-md">
                      <th className="pb-4 px-4">User</th>
                      <th className="pb-4 px-4">Role</th>
                      <th className="pb-4 px-4">Joined At</th>
                      <th className="pb-4 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/20">
                    {users.map(u => (
                      <tr key={u.id} className="group hover:bg-white/40 transition-colors">
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-secondary-container flex items-center justify-center text-on-secondary-container font-bold">
                              {u.name.substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-label-md text-on-surface">{u.name}</p>
                              <p className="text-xs text-on-surface-variant">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <span className="px-3 py-1 bg-primary/10 text-primary rounded-full text-xs font-bold capitalize">{u.role}</span>
                        </td>
                        <td className="py-4 px-4 text-on-surface-variant text-sm">{new Date(u.createdAt).toLocaleDateString()}</td>
                        <td className="py-4 px-4 text-right">
                          <button onClick={() => handleDeleteUser(u.id)} className="material-symbols-outlined text-outline hover:text-error transition-colors">delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              
              {isInviteModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
                  <GlassCard className="p-8 w-full max-w-md rounded-2xl">
                    <h3 className="font-headline-md text-on-surface mb-6">Invite New User</h3>
                    <form onSubmit={handleInviteUser} className="space-y-4">
                      <div>
                        <label className="text-sm font-bold text-on-surface-variant">Name</label>
                        <input required type="text" value={inviteForm.name} onChange={e => setInviteForm({...inviteForm, name: e.target.value})} className="w-full bg-white/40 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none" />
                      </div>
                      <div>
                        <label className="text-sm font-bold text-on-surface-variant">Email</label>
                        <input required type="email" value={inviteForm.email} onChange={e => setInviteForm({...inviteForm, email: e.target.value})} className="w-full bg-white/40 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none" />
                      </div>
                      <div>
                        <label className="text-sm font-bold text-on-surface-variant">Role</label>
                        <select value={inviteForm.role} onChange={e => setInviteForm({...inviteForm, role: e.target.value})} className="w-full bg-white/40 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none">
                          <option value="viewer">Viewer</option>
                          <option value="analyst">Analyst</option>
                          <option value="admin">Admin</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-sm font-bold text-on-surface-variant">Password</label>
                        <input required type="password" placeholder="At least 8 chars" value={inviteForm.password} onChange={e => setInviteForm({...inviteForm, password: e.target.value})} className="w-full bg-white/40 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none" />
                      </div>
                      <div className="flex gap-4 pt-4">
                        <button type="button" onClick={() => setIsInviteModalOpen(false)} className="flex-1 py-2 rounded-full border border-outline bg-transparent text-on-surface-variant hover:bg-black/5 font-bold">Cancel</button>
                        <button type="submit" className="flex-1 py-2 rounded-full bg-primary text-white font-bold">Invite</button>
                      </div>
                    </form>
                  </GlassCard>
                </div>
              )}
            </GlassCard>
          </section>
        )}

        {/* Notifications Section */}
        {activeTab === 'notifications' && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="col-span-1 md:col-span-12 lg:col-span-6 space-y-6">
              <GlassCard className="p-8 rounded-lg">
                <h3 className="font-headline-md text-on-surface mb-6">Alert Delivery</h3>
                <div className="space-y-6">
                  <div className="flex items-start justify-between p-4 bg-white/40 rounded-2xl border border-white/20">
                    <div className="flex gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                        <span className="material-symbols-outlined">mail</span>
                      </div>
                      <div>
                        <p className="font-label-md text-on-surface">Email Notifications</p>
                        <p className="text-sm text-on-surface-variant">Daily digest and critical alerts</p>
                      </div>
                    </div>
                    <input 
                      checked={notifications.email} 
                      onChange={(e) => setNotifications(prev => ({...prev, email: e.target.checked}))}
                      className="custom-toggle mt-1" 
                      type="checkbox" 
                    />
                  </div>
                  
                  <div className="flex items-start justify-between p-4 bg-white/40 rounded-2xl border border-white/20">
                    <div className="flex gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-soft-blue/20 flex items-center justify-center text-soft-blue">
                        <span className="material-symbols-outlined">send</span>
                      </div>
                      <div>
                        <p className="font-label-md text-on-surface">Telegram Integration</p>
                        <p className="text-sm text-on-surface-variant">Real-time bot alerts for NIDS-Bot</p>
                        <button className="mt-2 text-primary text-xs font-bold hover:underline transition-all">Configure Webhook →</button>
                      </div>
                    </div>
                    <input 
                      checked={notifications.telegram}
                      onChange={(e) => setNotifications(prev => ({...prev, telegram: e.target.checked}))}
                      className="custom-toggle mt-1" 
                      type="checkbox" 
                    />
                  </div>
                  
                  <div className="flex items-start justify-between p-4 bg-white/40 rounded-2xl border border-white/20">
                    <div className="flex gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-baby-pink/20 flex items-center justify-center text-secondary">
                        <span className="material-symbols-outlined">sms</span>
                      </div>
                      <div>
                        <p className="font-label-md text-on-surface">SMS (Emergency Only)</p>
                        <p className="text-sm text-on-surface-variant">Tier-1 critical intrusion alerts</p>
                      </div>
                    </div>
                    <input 
                      checked={notifications.sms}
                      onChange={(e) => setNotifications(prev => ({...prev, sms: e.target.checked}))}
                      className="custom-toggle mt-1" 
                      type="checkbox" 
                    />
                  </div>
                </div>
              </GlassCard>
            </div>
            
            <div className="col-span-1 md:col-span-12 lg:col-span-6 space-y-6">
              <GlassCard className="p-8 rounded-lg">
                <h3 className="font-headline-md text-on-surface mb-6">Notification Logic</h3>
                <div className="space-y-4">
                  <label className="font-label-md text-on-surface-variant">Minimum Severity to Notify</label>
                  <div className="flex gap-3">
                    <button className="flex-1 py-2 rounded-full border border-mint/40 bg-mint/5 text-tertiary text-xs font-bold hover:bg-mint/10 transition-colors">Info</button>
                    <button className="flex-1 py-2 rounded-full border border-soft-blue/40 bg-soft-blue/5 text-soft-blue text-xs font-bold hover:bg-soft-blue/10 transition-colors">Medium</button>
                    <button className="flex-1 py-2 rounded-full border-2 border-primary bg-primary text-white text-xs font-bold">High</button>
                    <button className="flex-1 py-2 rounded-full border border-error/40 bg-error/5 text-error text-xs font-bold hover:bg-error/10 transition-colors">Critical</button>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-4 leading-relaxed">
                    You will only receive alerts for High and Critical threats across all enabled channels. Low-level logs will remain accessible in the Dashboard.
                  </p>
                </div>
              </GlassCard>
            </div>
          </section>
        )}

      </div>

      {/* Footer Actions */}
      <div className="fixed bottom-8 right-12 flex gap-4 z-50">
        <button 
          onClick={() => {
            if (originalConfig) {
              setSensitivityValue(originalConfig.sensitivityValue);
              setNotifications(originalConfig.notifications);
              setSystemName(originalConfig.systemName);
            }
          }}
          className="px-8 py-3 bg-white/80 backdrop-blur-md border border-outline-variant/30 text-on-surface-variant rounded-full font-label-md hover:bg-white transition-colors"
        >
          Discard Changes
        </button>
        <button 
          onClick={handleSave}
          disabled={saving}
          className="px-10 py-3 bg-primary text-white rounded-full font-label-md shadow-xl shadow-primary/30 hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-70"
        >
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>
    </>
  );
}
