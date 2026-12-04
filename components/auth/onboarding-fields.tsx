"use client";

import { useState, type ChangeEvent, type ReactNode } from "react";
import { ArrowRightIcon } from "../common/icons";

type TextFieldProps = {
  id: string;
  name?: string;
  label: string;
  type?: "text" | "tel" | "url" | "number" | "email";
  required?: boolean;
  pattern?: string;
  title?: string;
  min?: number | string;
};

export function TextField({ id, name, label, type = "text", required = false, pattern, title, min }: TextFieldProps) {
  return (
    <div className="fld">
      <input id={id} name={name ?? id} type={type} placeholder=" " required={required} pattern={pattern} title={title} min={min} />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

type SelectFieldProps = {
  id: string;
  name?: string;
  label: string;
  options: string[];
  required?: boolean;
};

export function SelectField({ id, name, label, options, required = false }: SelectFieldProps) {
  return (
    <div className="fld">
      <select id={id} name={name ?? id} required={required} defaultValue="">
        <option value="" disabled></option>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

type TextAreaFieldProps = {
  id: string;
  name?: string;
  label: string;
  required?: boolean;
};

export function TextAreaField({ id, name, label, required = false }: TextAreaFieldProps) {
  return (
    <div className="fld">
      <textarea id={id} name={name ?? id} placeholder=" " required={required} defaultValue="" />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

type ChipsProps = {
  options: string[];
};

export function Chips({ options }: ChipsProps) {
  const [pressed, setPressed] = useState<string[]>([]);
  return (
    <div className="chips" data-need="">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={pressed.includes(option)}
          onClick={() => setPressed((current) => current.includes(option) ? current.filter((item) => item !== option) : [...current, option])}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

type FileDropProps = {
  name: string;
  label: string;
  hint: string;
  accept: string;
  required?: boolean;
  kind: "image" | "upload";
};

export function FileDrop({ name, label, hint, accept, required = false, kind }: FileDropProps) {
  const [fileName, setFileName] = useState("");
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setFileName(file ? file.name : "");
  };

  return (
    <label className={`drop${fileName ? " has" : ""}`}>
      <div className="ico">
        {kind === "image" ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5h16v14H4zM8 11a3 3 0 100-6 3 3 0 000 6zM4 17l5-5 4 4 3-3 4 4" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />
          </svg>
        )}
      </div>
      <div>
        <b>{fileName || label}</b>
        <small>{hint}</small>
      </div>
      <input type="file" name={name} accept={accept} required={required} onChange={onChange} />
    </label>
  );
}

type RadioGroupProps = {
  name: string;
  options: string[];
};

export function RadioGroup({ name, options }: RadioGroupProps) {
  return (
    <div className="opt">
      {options.map((option, index) => (
        <label key={option}>
          <input type="radio" name={name} defaultChecked={index === 0} />
          {option}
        </label>
      ))}
    </div>
  );
}

export function CheckboxLine({ children }: { children: ReactNode }) {
  return (
    <label className="chk">
      <input type="checkbox" required />
      <span>{children}</span>
    </label>
  );
}

export function NextButton({ label = "Continue" }: { label?: string }) {
  return (
    <button className="go" type="button" data-next="">
      <span>{label}</span>
      <ArrowRightIcon />
    </button>
  );
}

export function PrevButton() {
  return <button className="ghost" type="button" data-prev="">Back</button>;
}

export function SubmitButton({ label }: { label: string }) {
  return (
    <button className="go" type="submit">
      <span>{label}</span>
      <ArrowRightIcon />
    </button>
  );
}
