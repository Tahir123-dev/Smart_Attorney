"use client";

import { AuthShell } from "../common/auth-shell";
import { LockIcon } from "../common/icons";
import { Chips, CheckboxLine, FileDrop, NextButton, PrevButton, SelectField, SubmitButton, TextAreaField, TextField } from "./onboarding-fields";
import { StepWizard } from "./step-wizard";

const CITIES = ["Lahore", "Karachi", "Islamabad", "Faisalabad", "Rawalpindi", "Other"];
const EXPERIENCE = ["0–2", "3–5", "6–10", "11–20", "20+"];
const LANGUAGES = ["English & Urdu", "Urdu", "English", "English, Urdu & Punjabi", "Other"];
const BAR_COUNCILS = ["Punjab Bar Council", "Sindh Bar Council", "KP Bar Council", "Balochistan Bar Council", "Islamabad Bar Council", "Pakistan Bar Council"];
const YEARS = Array.from({ length: 37 }, (_, index) => String(2026 - index));
const PRACTICE_AREAS = ["Family", "Criminal", "Corporate", "Property", "Immigration", "Labour", "Tax", "Banking", "Cyber & IP"];

export function OnboardingLawyerForm() {
  return (
    <AuthShell flow quotes={[]} backHref="/" backLabel="Save & exit">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">Lawyer setup</span>
          <h1>Build your lawyer profile</h1>
          <p className="lead">We verify every lawyer&apos;s bar enrolment before listing.</p>
          <StepWizard
            steps={["Profile", "Credentials", "Practice"]}
            doneHref="/pending?type=lawyer"
            panels={[
              <>
                <h2>Your profile</h2>
                <div className="two">
                  <TextField id="fullname" name="fullname" label="Full name" required />
                  <TextField id="ph" name="ph" label="Phone number" type="tel" required />
                </div>
                <FileDrop name="profileImage" label="Upload your profile photo" hint="PNG, JPG or WebP · up to 5 MB · required" accept="image/png,image/jpeg,image/webp" required kind="image" />
                <div className="two">
                  <SelectField id="city" name="city" label="City" options={CITIES} required />
                  <SelectField id="exp" name="exp" label="Years of experience" options={EXPERIENCE} required />
                </div>
                <SelectField id="lang" name="lang" label="Languages" options={LANGUAGES} required />
                <div className="nav"><NextButton /></div>
              </>,
              <>
                <h2>Bar credentials</h2>
                <div className="two">
                  <TextField id="barid" name="barid" label="Bar ID / licence no." pattern="[A-Za-z0-9\-\/]{4,}" title="Enter your bar council licence number" required />
                  <SelectField id="bar" name="bar" label="Bar council" options={BAR_COUNCILS} required />
                </div>
                <SelectField id="yr" name="yr" label="Year of enrolment" options={YEARS} required />
                <FileDrop name="lic" label="Upload licence / enrolment card" hint="PDF, JPG or PNG · up to 5 MB" accept=".pdf,.jpg,.png" kind="upload" />
                <p className="hint">Your Bar ID is checked against the bar council register — usually within 24–48 hours.</p>
                <div className="nav"><PrevButton /><NextButton /></div>
              </>,
              <>
                <h2>Practice &amp; fees</h2>
                <div className="lbl">Practice areas (pick at least one)</div>
                <Chips options={PRACTICE_AREAS} />
                <div className="two">
                  <TextField id="fee" name="fee" label="Consultation fee (Rs)" type="number" min={0} required />
                  <SelectField id="mode" name="mode" label="Consultation mode" options={["Phone / video", "In person", "Both"]} required />
                </div>
                <TextAreaField id="bio" name="bio" label="Short bio" required />
                <CheckboxLine>I confirm the details above are accurate and I&apos;m licensed to practise.</CheckboxLine>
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
