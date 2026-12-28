import { useId, useState, type InputHTMLAttributes } from "react";
import styles from "./PasswordField.module.css";

interface PasswordFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "id"
> {
  label: string;
  labelClassName?: string;
}

export function PasswordField({
  label,
  labelClassName,
  className,
  disabled,
  ...inputProps
}: PasswordFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className={labelClassName}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.row}>
        <input
          {...inputProps}
          id={id}
          className={`${className ?? ""} ${styles.input}`}
          type={visible ? "text" : "password"}
          disabled={disabled}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button
          type="button"
          className={styles.toggle}
          aria-controls={id}
          aria-pressed={visible}
          aria-label={visible ? "Hide password" : "Show password"}
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}
