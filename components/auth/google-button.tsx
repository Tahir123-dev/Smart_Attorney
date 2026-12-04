"use client";

import { GoogleIcon } from "../common/icons";

type GoogleButtonProps = {
  id?: string;
  onClick: () => void;
};

export function GoogleButton({ id, onClick }: GoogleButtonProps) {
  return (
    <button className="ghost gbtn" id={id} type="button" onClick={onClick}>
      <GoogleIcon />
      Continue with Google
    </button>
  );
}
