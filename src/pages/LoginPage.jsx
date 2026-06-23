import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    const result = await login(email, password);
    if (result.success) {
      navigate('/');
    } else {
      setError(result.error);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-surface selection:bg-primary-container selection:text-on-primary-container min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background Atmospheric Effect matching Dashboard */}
      <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-lavender/30 blur-[120px] rounded-full"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-mint/30 blur-[150px] rounded-full"></div>
      </div>

      <div className="glass-panel w-full max-w-md p-10 rounded-2xl bouncy-enter shadow-2xl relative z-10">
        <div className="text-center mb-10">
          <div className="w-20 h-20 bg-gradient-to-br from-primary to-lavender rounded-2xl mx-auto flex items-center justify-center mb-6 shadow-xl shadow-primary/30">
            <span className="material-symbols-outlined text-white text-4xl">shield_person</span>
          </div>
          <h1 className="text-3xl font-headline-xl text-on-surface mb-2 tracking-tight">NIDS Meranti</h1>
          <p className="text-on-surface-variant text-label-md">Masuk ke sistem pemantauan keamanan</p>
        </div>

        {error && (
          <div className="bg-error/10 border border-error/30 text-error p-4 rounded-xl text-sm mb-6 flex items-center gap-3">
            <span className="material-symbols-outlined">error</span>
            <span className="font-medium">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-on-surface-variant text-xs font-bold mb-2 uppercase tracking-wider">
              Email
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline-variant">
                mail
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white/50 border border-outline-variant/30 rounded-xl py-3 pl-12 pr-4 text-on-surface text-sm font-body-md focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-outline-variant"
                placeholder="admin@nids.local"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-on-surface-variant text-xs font-bold mb-2 uppercase tracking-wider">
              Password
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline-variant">
                lock
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-white/50 border border-outline-variant/30 rounded-xl py-3 pl-12 pr-4 text-on-surface text-sm font-body-md focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-outline-variant"
                placeholder="••••••••"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-gradient-to-r from-primary to-lavender hover:shadow-lg hover:shadow-primary/30 text-white font-bold py-3.5 rounded-xl transition-all active:scale-[0.98] mt-4 flex items-center justify-center gap-3 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <span className="material-symbols-outlined animate-spin">refresh</span>
            ) : (
              <>
                <span>Login</span>
                <span className="material-symbols-outlined text-[20px]">login</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default LoginPage;
