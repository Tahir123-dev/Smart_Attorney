"use client";

import { AuthShell } from "../common/auth-shell";
import { LockIcon } from "../common/icons";
import { Chips, CheckboxLine, FileDrop, NextButton, PrevButton, SelectField, SubmitButton, TextField } from "./onboarding-fields";
import { StepWizard } from "./step-wizard";

const CITIES = ["Lahore", "Karachi", "Islamabad", "Faisalabad", "Rawalpindi", "Other"];
const YEARS = Array.from({ length: 77 }, (_, index) => String(2026 - index));
const FIRM_SIZES = ["2–5 lawyers", "6–15 lawyers", "16–50 lawyers", "50+ lawyers"];
const PRACTICE_AREAS = ["Family", "Criminal", "Corporate", "Property", "Immigration", "Labour", "Tax", "Banking", "Cyber & IP"];

export function OnboardingFirmForm() {
  return (
    <AuthShell flow quotes={[]} backHref="/" backLabel="Save & exit">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">Firm setup</span>
          <h1>Register your law firm</h1>
          <p className="lead">Tell us about the firm and its lead partner.</p>
          <StepWizard
            steps={["Firm", "Contact", "Credentials"]}
            doneHref="/pending?type=firm"
            panels={[
              <>
                <h2>Firm details</h2>
                <TextField id="firmname" name="firmname" label="Firm name" required />
                <FileDrop name="profileImage" label="Upload firm logo / profile image" hint="PNG, JPG or WebP · up to 5 MB · required" accept="image/png,image/jpeg,image/webp" required kind="image" />
                <div className="two">
                  <TextField id="reg" name="reg" label="Registration no." required />
                  <SelectField id="yr" name="yr" label="Year established" options={YEARS} required />
                </div>
                <SelectField id="size" name="size" label="Firm size" options={FIRM_SIZES} required />
                <div className="nav"><NextButton /></div>
              </>,
              <>
                <h2>Contact &amp; address</h2>
                <div className="two">
                  <SelectField id="city" name="city" label="City" options={CITIES} required />
                  <TextField id="ph" name="ph" label="Office phone" type="tel" required />
                </div>
                <TextField id="addr" name="addr" label="Office address" required />
                <TextField id="web" name="web" label="Website (optional)" type="url" />
                <div className="nav"><PrevButton /><NextButton /></div>
              </>,
              <>
                <h2>Lead partner &amp; credentials</h2>
                <div className="two">
                  <TextField id="partner" name="partner" label="Lead partner name" required />
                  <TextField id="barid" name="barid" label="Partner Bar ID" pattern="[A-Za-z0-9\-\/]{4,}" title="Enter the partner's bar council licence number" required />
                </div>
                <div className="lbl">Practice areas (pick at least one)</div>
                <Chips options={PRACTICE_AREAS} />
                <FileDrop name="docs" label="Upload firm registration document" hint="PDF, JPG or PNG · up to 5 MB" accept=".pdf,.jpg,.png" kind="upload" />
                <CheckboxLine>I&apos;m authorised to register this firm on Smart Attorney.</CheckboxLine>
                <div className="nav"><PrevButton /><SubmitButton label="Submit for verification" /></div>
              </>,
            ]}
          />
          <p className="fine"><LockIcon width={14} height={14} />Encrypted &amp; confidential</p>
        </div>
      </div>
    </AuthShell>
  );
}
