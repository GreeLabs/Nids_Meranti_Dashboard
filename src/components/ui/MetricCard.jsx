import GlassCard from './GlassCard';

export default function MetricCard({
  icon,
  iconColors,
  badgeText,
  badgeColors,
  title,
  value,
  progressValue,
  progressColor,
  delay = 0,
}) {
  return (
    <GlassCard className="p-6 rounded-lg bouncy-enter" style={{ animationDelay: `${delay}s` }}>
      <div className="flex justify-between items-start mb-4">
        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${iconColors}`}>
          <span className="material-symbols-outlined">{icon}</span>
        </div>
        <span className={`text-xs font-bold px-2 py-1 rounded-full ${badgeColors}`}>
          {badgeText}
        </span>
      </div>
      <h3 className="text-on-surface-variant text-sm font-label-md">{title}</h3>
      <p className="text-2xl font-bold text-on-surface mt-1">{value}</p>
      <div className="mt-4 w-full bg-surface-container-high h-1 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-[1.5s] ease-out ${progressColor}`}
          style={{ width: `${progressValue}%` }}
        ></div>
      </div>
    </GlassCard>
  );
}
