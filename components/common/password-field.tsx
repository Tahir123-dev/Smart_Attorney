"use client";

import { useState, type InputHTMLAttributes } from "react";
import { EyeIcon, EyeOffIcon } from "./icons";

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  id: string;
  label: string;
  showStrength?: boolean;
};

export function PasswordField({ id, label, showStrength = false, ...props }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;

  return (
    <>
      <div className="fld" data-strength={showStrength ? "" : undefined}>
        <input
          {...props}
          id={id}
          type={visible ? "text" : "password"}
          placeholder=" "
          value={props.value === undefined ? value : props.value}
          onChange={(event) => {
            setValue(event.target.value);
            props.onChange?.(event);
          }}
        />
        <label htmlFor={id}>{label}</label>
        <button className={`eye${visible ? " show" : ""}`} type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible((current) => !current)}>
          <EyeIcon className="on" />
          <EyeOffIcon className="off" />
        </button>
      </div>
      {showStrength ? (
        <div className="strength">
          {[0, 1, 2].map((index) => <i key={index} className={index < score ? `on${score}` : ""} />)}
        </div>
      ) : null}
    </>
  );
}
