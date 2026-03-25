interface CoveragePillProps {
  value: number;
  showValue?: boolean;
  className?: string;
}

export function CoveragePill({ value, showValue = true, className }: CoveragePillProps) {
  const tier = value >= 80 ? 'good' : value >= 60 ? 'caution' : 'weak';
  const label = tier === 'good' ? 'Good' : tier === 'caution' ? 'Caution' : 'Weak';
  
  return (
    <span 
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium coverage-${tier} ${className || ''}`}
      data-testid={`coverage-pill-${tier}`}
    >
      {showValue ? `${value}%` : label}
    </span>
  );
}
