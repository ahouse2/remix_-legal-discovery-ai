import { useMemo } from 'react';

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  fillColor?: string;
  showMinMax?: boolean;
}

export function Sparkline({
  data,
  width = 200,
  height = 60,
  color = '#6366f1',
  fillColor = 'rgba(99, 102, 241, 0.1)',
  showMinMax = false
}: SparklineProps) {
  // Calculate min, max, and average
  const { min, max, avg } = useMemo(() => {
    if (data.length === 0) return { min: 0, max: 0, avg: 0 };
    const minVal = Math.min(...data);
    const maxVal = Math.max(...data);
    const avgVal = data.reduce((a, b) => a + b, 0) / data.length;
    return { min: minVal, max: maxVal, avg: avgVal };
  }, [data]);

  // Generate path points
  const points = useMemo(() => {
    if (data.length === 0) return '';
    
    const padding = 4;
    const graphHeight = height - padding * 2;
    const graphWidth = width - padding * 2;
    
    // Normalize data to fit in graph
    const range = max - min || 1;
    const xStep = graphWidth / (data.length - 1 || 1);
    
    return data.map((value, index) => {
      const x = padding + index * xStep;
      const normalizedY = (value - min) / range;
      const y = padding + graphHeight - (normalizedY * graphHeight);
      return `${x},${y}`;
    }).join(' ');
  }, [data, width, height, min, max]);

  // Generate fill area
  const fillPath = useMemo(() => {
    if (data.length === 0) return '';
    
    const padding = 4;
    const graphHeight = height - padding * 2;
    const graphWidth = width - padding * 2;
    const range = max - min || 1;
    const xStep = graphWidth / (data.length - 1 || 1);
    
    const linePoints = data.map((value, index) => {
      const x = padding + index * xStep;
      const normalizedY = (value - min) / range;
      const y = padding + graphHeight - (normalizedY * graphHeight);
      return `${x},${y}`;
    }).join(' ');
    
    const lastX = padding + (data.length - 1) * xStep;
    const firstX = padding;
    const baselineY = padding + graphHeight;
    
    return `${linePoints} ${lastX},${baselineY} ${firstX},${baselineY} Z`;
  }, [data, width, height, min, max]);

  if (data.length === 0) {
    return (
      <div 
        className="flex items-center justify-center text-zinc-500 text-xs"
        style={{ width, height }}
      >
        No data
      </div>
    );
  }

  return (
    <div className="relative">
      <svg width={width} height={height} className="overflow-visible">
        {/* Grid lines */}
        <line 
          x1="0" 
          y1={height / 2} 
          x2={width} 
          y2={height / 2} 
          stroke="rgba(255,255,255,0.05)" 
          strokeWidth="1" 
        />
        
        {/* Fill area */}
        <polygon 
          points={fillPath} 
          fill={fillColor} 
        />
        
        {/* Line */}
        <polyline 
          points={points} 
          fill="none" 
          stroke={color} 
          strokeWidth="2" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
        
        {/* Current value dot */}
        {data.length > 0 && (
          <circle 
            cx={width - 4} 
            cy={height / 2} 
            r="3" 
            fill={color}
            className="animate-pulse"
          />
        )}
      </svg>
      
      {/* Min/Max labels */}
      {showMinMax && (
        <div className="absolute top-0 right-0 text-xs font-mono text-zinc-400">
          Max: {max.toFixed(2)} MB/s
        </div>
      )}
    </div>
  );
}
