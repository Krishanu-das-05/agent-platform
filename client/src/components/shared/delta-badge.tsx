interface DeltaBadgeProps {
  value: number;
  unit?: string;
  className?: string;
}

export function DeltaBadge({ value, unit = '', className }: DeltaBadgeProps) {
  const isPositive = value > 0;
  const isNegative = value < 0;
  const sign = isPositive ? '+' : '';
  const tier = isPositive ? 'positive' : isNegative ? 'negative' : 'neutral';
  
  return (
    <span 
      className={`delta-${tier} font-medium ${className || ''}`}
      data-testid={`delta-badge-${tier}`}
    >
      {sign}{value}{unit}
    </span>
  );
}
