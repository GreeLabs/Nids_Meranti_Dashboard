import { useState, useEffect } from 'react';
import { API_BASE } from '../../config/api';
import GlassCard from '../ui/GlassCard';

export default function RuleModal({ isOpen, onClose }) {
  const [rules, setRules] = useState([]);
  const [isCreating, setIsCreating] = useState(false);
  const [formData, setFormData] = useState({ name: '', description: '', condition: '{}', severity: 'high' });

  useEffect(() => {
    if (isOpen) fetchRules();
  }, [isOpen]);

  const fetchRules = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/rules`, { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        setRules(json.data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      let parsedCondition = {};
      try {
        parsedCondition = JSON.parse(formData.condition);
      } catch (e) {
        alert("Condition must be valid JSON");
        return;
      }

      const res = await fetch(`${API_BASE}/api/rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ...formData, condition: parsedCondition })
      });

      if (res.ok) {
        setIsCreating(false);
        fetchRules();
        setFormData({ name: '', description: '', condition: '{}', severity: 'high' });
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleToggle = async (id, currentEnabled) => {
    try {
      const res = await fetch(`${API_BASE}/api/rules/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ enabled: !currentEnabled })
      });
      if (res.ok) fetchRules();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = async (id) => {
    if(!confirm("Hapus rule ini?")) return;
    try {
      const res = await fetch(`${API_BASE}/api/rules/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) fetchRules();
    } catch (e) {
      console.error(e);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <GlassCard className="p-8 w-full max-w-2xl max-h-[80vh] overflow-y-auto rounded-2xl relative">
        <button onClick={onClose} className="absolute top-4 right-4 material-symbols-outlined text-outline hover:text-white">close</button>
        
        <h2 className="text-2xl font-headline-md text-on-surface mb-6">Alert Rules Engine</h2>
        
        {isCreating ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm font-bold text-on-surface-variant">Rule Name</label>
              <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full bg-white/10 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none" />
            </div>
            <div>
              <label className="text-sm font-bold text-on-surface-variant">Description</label>
              <input type="text" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} className="w-full bg-white/10 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none" />
            </div>
            <div>
              <label className="text-sm font-bold text-on-surface-variant">Condition (JSON Logic)</label>
              <textarea required value={formData.condition} onChange={e => setFormData({...formData, condition: e.target.value})} rows="4" className="w-full font-mono bg-black/40 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none text-sm text-mint"></textarea>
              <p className="text-xs text-outline-variant mt-1">Example: {`{"field": "destPort", "operator": "eq", "value": 22}`}</p>
            </div>
            <div>
              <label className="text-sm font-bold text-on-surface-variant">Severity</label>
              <select value={formData.severity} onChange={e => setFormData({...formData, severity: e.target.value})} className="w-full bg-white/10 border border-outline-variant/30 rounded-lg px-4 py-2 mt-1 focus:border-primary outline-none">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div className="flex gap-4 pt-4">
              <button type="button" onClick={() => setIsCreating(false)} className="px-6 py-2 rounded-full border border-outline hover:bg-white/5">Cancel</button>
              <button type="submit" className="px-6 py-2 rounded-full bg-primary text-white">Save Rule</button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex justify-end mb-4">
              <button onClick={() => setIsCreating(true)} className="px-4 py-2 bg-primary/20 text-primary rounded-full text-sm font-bold flex items-center gap-2 hover:bg-primary hover:text-white transition-colors">
                <span className="material-symbols-outlined text-sm">add</span> New Rule
              </button>
            </div>
            <div className="space-y-3">
              {rules.length === 0 ? (
                <p className="text-center text-on-surface-variant py-4">No custom rules defined yet.</p>
              ) : (
                rules.map(rule => (
                  <div key={rule.id} className="p-4 bg-white/5 border border-white/10 rounded-xl flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-on-surface flex items-center gap-2">
                        {rule.name}
                        <span className={`px-2 py-0.5 rounded text-[10px] uppercase ${rule.severity === 'critical' ? 'bg-error/20 text-error' : 'bg-primary/20 text-primary'}`}>{rule.severity}</span>
                      </h4>
                      <p className="text-xs text-on-surface-variant">{rule.description}</p>
                    </div>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center cursor-pointer">
                        <input type="checkbox" className="hidden" checked={rule.enabled} onChange={() => handleToggle(rule.id, rule.enabled)} />
                        <div className={`w-10 h-5 rounded-full transition-colors relative ${rule.enabled ? 'bg-mint/40' : 'bg-surface-variant'}`}>
                          <div className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-transform ${rule.enabled ? 'left-6' : 'left-1'}`}></div>
                        </div>
                      </label>
                      <button onClick={() => handleDelete(rule.id)} className="material-symbols-outlined text-outline hover:text-error text-sm">delete</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
