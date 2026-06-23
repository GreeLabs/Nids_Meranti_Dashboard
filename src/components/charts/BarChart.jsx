export default function BarChart({ data }) {
  // Use provided data or fallback to empty state
  const chartData = data && data.length > 0 ? data : Array(12).fill({ height: 10, value: 0 });

  return (
    <div className="relative h-64 w-full flex items-end gap-1">
      {chartData.map((item, index) => (
        <div
          key={index}
          className={`flex-1 rounded-t-lg transition-all group relative ${
            item.active
              ? 'bg-primary/40 hover:bg-primary/60'
              : 'bg-lavender/30 hover:bg-lavender/50'
          }`}
          style={{ height: `${item.height}%` }}
        >
          <div
            className={`absolute -top-8 left-1/2 -translate-x-1/2 bg-primary text-white text-[10px] px-2 py-1 rounded transition-opacity ${
              item.active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}
