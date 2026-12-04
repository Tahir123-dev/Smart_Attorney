"use client";

import type { KeyboardEvent } from "react";
import { BuildingIcon, LawyerIcon, UserIcon } from "../common/icons";

type RoleSelectorProps = {
  value: string;
  onChange: (role: string) => void;
};

const roles = [
  { value: "client", label: "Client", hint: "I need a lawyer", Icon: UserIcon },
  { value: "lawyer", label: "Lawyer", hint: "I want to join", Icon: LawyerIcon },
  { value: "firm", label: "Law firm", hint: "Register my firm", Icon: BuildingIcon },
] as const;

export function RoleSelector({ value, onChange }: RoleSelectorProps) {
  const pick = (role: string) => onChange(role);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>, role: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(role);
    }
  };

  return (
    <div className="roles" role="radiogroup" aria-label="Account type">
      {roles.map(({ value: role, label, hint, Icon }) => (
        <div
          key={role}
          className={`role${value === role ? " on" : ""}`}
          data-r={role}
          role="radio"
          aria-checked={value === role}
          tabIndex={0}
          onClick={() => pick(role)}
          onKeyDown={(event) => onKeyDown(event, role)}
        >
          <Icon />
          <div>
            <b>{label}</b>
            {hint}
          </div>
        </div>
      ))}
    </div>
  );
}
