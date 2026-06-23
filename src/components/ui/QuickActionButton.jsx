import GlassCard from './GlassCard';

export default function QuickActionButton({ icon, label, baseColors, hoverColors, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`glass-card p-4 rounded-xl flex flex-col items-center justify-center gap-2 group transition-all ${baseColors} ${hoverColors}`}
    >
      <span className="material-symbols-outlined text-3xl group-hover:scale-110 transition-transform">
        {icon}
      </span>
      <span className="text-xs font-bold text-center">{label}</span>
    </button>
  );
}
