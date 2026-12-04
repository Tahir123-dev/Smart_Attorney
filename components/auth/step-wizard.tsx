"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { fetchJson, go, readString, storageSet } from "../../lib/client";

type StepWizardProps = {
  steps: string[];
  doneHref: string;
  panels: ReactNode[];
};

type OnboardingResult = {
  ok?: boolean;
  user?: { role?: string };
};

export function StepWizard({ steps, doneHref, panels }: StepWizardProps) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const barRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<Array<HTMLDivElement | null>>([]);
  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);

  const paint = useCallback((index: number) => {
    panelsRef.current.forEach((panel, position) => panel?.classList.toggle("on", position === index));
    stepRefs.current.forEach((item, position) => {
      item?.classList.toggle("on", position === index);
      item?.classList.toggle("done", position < index);
    });
    const bar = barRef.current;
    const parent = bar?.parentElement;
    if (bar && parent && stepRefs.current.length > 1) {
      bar.style.width = `${(index / (stepRefs.current.length - 1)) * (parent.clientWidth - 32)}px`;
    }
  }, []);

  useEffect(() => {
    paint(step);
  }, [step, paint]);

  useEffect(() => {
    const onResize = () => paint(step);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [step, paint]);

  const validate = (): boolean => {
    const panel = panelsRef.current[step];
    if (!panel) return false;
    const fields = panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea");
    for (const field of Array.from(fields)) {
      if (!field.checkValidity()) {
        field.reportValidity();
        return false;
      }
    }
    const image = panel.querySelector<HTMLInputElement>('[name="profileImage"]');
    if (image && image.required && !image.files?.length) {
      setError("Choose your profile photo");
      return false;
    }
    const chips = panel.querySelector<HTMLElement>(".chips[data-need]");
    if (chips && !chips.querySelector('button[aria-pressed="true"]')) {
      chips.style.outline = "1px solid #ff8b8b";
      chips.style.outlineOffset = "6px";
      chips.style.borderRadius = "12px";
      window.setTimeout(() => { chips.style.outline = ""; }, 1500);
      return false;
    }
    return true;
  };

  const move = (next: number) => {
    setError("");
    if (next >= 0 && next < steps.length) setStep(next);
  };

  const onClick = (event: MouseEvent<HTMLFormElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-prev]")) {
      move(step - 1);
      return;
    }
    if (target.closest("[data-next]") && validate()) move(step + 1);
  };

  const uploadProfileImage = async (file: File): Promise<string> => {
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await fetchJson<{ url?: string }>("/api/account/profile-image", { method: "POST", body });
      return readString(result.url);
    } catch (caught) {
      throw new Error(caught instanceof Error && caught.message !== "Request failed" ? caught.message : "Unable to upload image");
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!validate()) return;
    const form = event.currentTarget;
    try {
      const data: Record<string, string | string[]> = {};
      const image = form.querySelector<HTMLInputElement>('[name="profileImage"]');
      let imageUrl = "";
      if (image?.files?.[0]) imageUrl = await uploadProfileImage(image.files[0]);

      const barId = form.querySelector<HTMLInputElement>('[name="barid"]');
      if (barId) {
        data.barid = barId.value.trim();
        storageSet("barid", data.barid);
      }
      const nameField = form.querySelector<HTMLInputElement>('[name="fullname"]') ?? form.querySelector<HTMLInputElement>('[name="firmname"]');
      if (nameField) {
        const nameValue = nameField.value.trim();
        data[nameField.name] = nameValue;
        storageSet("pname", nameValue);
      }
      form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea").forEach((field) => {
        if (!field.name || field instanceof HTMLInputElement && field.type === "file") return;
        if (field instanceof HTMLInputElement && field.type === "radio") {
          if (field.checked) data[field.name] = (field.value || field.closest("label")?.textContent || "").trim();
        } else if (field.name !== "barid") {
          data[field.name] = String(field.value || "").trim();
        }
      });
      const needs = Array.from(form.querySelectorAll<HTMLButtonElement>('.chips[data-need] button[aria-pressed="true"]'))
        .map((button) => (button.textContent || "").trim());
      if (needs.length) data.needs = needs;
      if (imageUrl) {
        data.profileImage = imageUrl;
        data.image = imageUrl;
      }

      await fetchJson<OnboardingResult>("/api/account/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      go(doneHref);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save details");
    }
  };

  return (
    <form data-wizard="" data-done={doneHref} onClick={onClick} onSubmit={onSubmit}>
      <ul className="steps">
        <div className="bar" ref={barRef} />
        {steps.map((label, index) => (
          <li key={label} ref={(element) => { stepRefs.current[index] = element; }} className={index === 0 ? "on" : ""}>
            <i />
            <span>{label}</span>
          </li>
        ))}
      </ul>
      {panels.map((panel, index) => (
        <div key={index} className={`panel${index === 0 ? " on" : ""}`} ref={(element) => { panelsRef.current[index] = element; }}>
          {panel}
        </div>
      ))}
      <p data-wizard-error="" style={{ display: error ? "block" : "none", color: "#ffb4b4", fontSize: 13, margin: "10px 0" }}>{error}</p>
    </form>
  );
}
