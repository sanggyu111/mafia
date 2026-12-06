type StepperProps = {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  disabled?: boolean;
  onChange: (value: number) => void;
};

function Stepper({ label, description, value, min, max, unit, disabled, onChange }: StepperProps) {
  return (
    <div className="setting-row">
      <div className="setting-text">
        <span>{label}</span>
        {description && <small>{description}</small>}
      </div>
      <div className="stepper">
        <button
          type="button"
          aria-label={`${label} 줄이기`}
          disabled={disabled || value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output>
          {value}
          {unit}
        </output>
        <button
          type="button"
          aria-label={`${label} 늘리기`}
          disabled={disabled || value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

export default Stepper;
