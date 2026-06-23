import GlassCard from './GlassCard';

export default function AlertItem({
  icon,
  iconColors,
  title,
  description,
  severity,
}) {
  const severityColors = {
    CRITICAL: 'bg-error-container text-on-error-container',
    HIGH: 'bg-secondary-container text-on-secondary-container',
    MEDIUM: 'bg-primary-container text-on-primary-container',
    LOW: 'bg-mint/20 text-tertiary',
    INFO: 'bg-surface-container-high text-on-surface-variant',
  };

  return (
    <GlassCard className="p-4 rounded-xl flex items-center gap-4 hover:border-primary/40">
      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${iconColors}`}>
        <span className="material-symbols-outlined">{icon}</span>
      </div>
      <div className="flex-1 overflow-hidden">
        <h4 className="font-bold text-on-surface text-sm truncate">{title}</h4>
        <p className="text-xs text-on-surface-variant truncate">{description}</p>
      </div>
      <div className={`px-3 py-1 text-[10px] font-bold rounded-full ${severityColors[severity] || severityColors.INFO}`}>
        {severity}
      </div>
    </GlassCard>
  );
}
