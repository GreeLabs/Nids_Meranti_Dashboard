import React from 'react';
import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative overflow-hidden">
      {/* Background Decor */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/20 rounded-full blur-[100px] opacity-50 z-0"></div>
      
      <div className="max-w-md w-full bg-surface-container/60 backdrop-blur-xl p-10 rounded-3xl border border-white/20 text-center relative z-10 shadow-2xl">
        <h1 className="text-8xl font-headline-xl text-transparent bg-clip-text bg-gradient-to-r from-primary to-lavender mb-2">404</h1>
        <h2 className="text-2xl font-headline-md text-on-surface mb-4">Page Not Found</h2>
        <p className="text-on-surface-variant mb-8 leading-relaxed">
          The page you are looking for might have been removed, had its name changed, or is temporarily unavailable.
        </p>
        <Link 
          to="/"
          className="inline-flex items-center gap-2 px-8 py-3 rounded-full bg-primary text-white font-bold shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all"
        >
          <span className="material-symbols-outlined">home</span>
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
