"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CheckIcon } from "./icons";

type CustomSelectProps = {
  id?: string;
  label: string;
  options: string[];
  value?: string;
  onChange?: (value: string) => void;
  name?: string;
  className?: string;
};

export function CustomSelect({ id, label, options, value, onChange, name, className = "" }: CustomSelectProps) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const listId = `${selectId}-listbox`;
  const uniqueOptions = useMemo(() => [...new Set(options.filter(Boolean))], [options]);
  const fallback = uniqueOptions[0] || "";
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(value || fallback);
  const [syncedValue, setSyncedValue] = useState(value);
  const [syncedOptions, setSyncedOptions] = useState(options);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  if (value !== syncedValue || options !== syncedOptions) {
    setSyncedValue(value);
    setSyncedOptions(options);
    setSelected(value || fallback);
  }

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (index: number) => {
    const next = uniqueOptions[index];
    setSelected(next);
    setHighlighted(index);
    setOpen(false);
    onChange?.(next);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!uniqueOptions.length) return;
      if (!open) {
        setOpen(true);
        return;
      }
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setHighlighted((current) => (current + delta + uniqueOptions.length) % uniqueOptions.length);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && open) {
      event.preventDefault();
      pick(highlighted);
    }
  };

  return (
    <div ref={rootRef} id={selectId} className={`dd${open ? " open" : ""} ${className}`.trim()}>
      {name ? <input type="hidden" name={name} value={selected} /> : null}
      <button
        type="button"
        className="dd-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setHighlighted(Math.max(0, uniqueOptions.indexOf(selected)));
          setOpen((current) => !current);
        }}
        onKeyDown={onKeyDown}
      >
        <span className="dd-l">{label}</span>
        <span className="dd-v">{selected}</span>
        <svg className="dd-c" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" /></svg>
      </button>
      <ul className="dd-list" id={listId} role="listbox" style={{ display: open ? "block" : "none" }}>
        {uniqueOptions.map((option, index) => (
          <li
            key={`${option}-${index}`}
            role="option"
            aria-selected={option === selected}
            className={`${option === selected ? "sel " : ""}${index === highlighted ? "hi" : ""}`.trim()}
            onMouseEnter={() => setHighlighted(index)}
            onClick={() => pick(index)}
          >
            <span>{option}</span>
            <CheckIcon />
          </li>
        ))}
      </ul>
    </div>
  );
}
