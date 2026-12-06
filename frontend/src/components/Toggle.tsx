type ToggleProps = {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

function Toggle({ label, description, checked, disabled, onChange }: ToggleProps) {
  return (
    <div className="setting-row">
      <div className="setting-text">
        <span>{label}</span>
        {description && <small>{description}</small>}
      </div>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

export default Toggle;
