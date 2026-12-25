interface Props {
  on: boolean;
  /** Read out by screen readers, for example "Sell Rusk". */
  label: string;
  title: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}

/** An on/off switch that acts at once, without a Save button. */
export function Switch({ on, label, title, disabled = false, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={on}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!on)}
    />
  );
}
