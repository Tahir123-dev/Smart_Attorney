"use client";

import { AuthShell } from "../common/auth-shell";
import { LockIcon } from "../common/icons";
import { Chips, CheckboxLine, NextButton, PrevButton, RadioGroup, SelectField, SubmitButton, TextAreaField, TextField } from "./onboarding-fields";
import { StepWizard } from "./step-wizard";

const CITIES = ["Lahore", "Karachi", "Islamabad", "Faisalabad", "Rawalpindi", "Other"];
const LANGUAGES = ["English", "Urdu", "Punjabi", "Sindhi", "Pashto"];
const URGENCY = ["Just exploring", "Within a few weeks", "Urgent — within days", "Emergency — today"];
const PRACTICE_AREAS = ["Family", "Criminal", "Corporate", "Property", "Immigration", "Labour", "Tax", "Banking", "Cyber & IP"];

export function OnboardingClientForm() {
  return (
    <AuthShell flow quotes={[]} backHref="/" backLabel="Skip for now">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">Client setup</span>
          <h1>Tell us about you</h1>
          <p className="lead">A few details so we can match you with the right lawyer.</p>
          <StepWizard
            steps={["About you", "Your matter", "Preferences"]}
            doneHref="/client-dashboard"
            panels={[
              <>
                <h2>About you</h2>
                <div className="two">
                  <TextField id="fullname" name="fullname" label="Full name" required />
                  <TextField id="ph" name="ph" label="Phone number" type="tel" required />
                </div>
                <div className="two">
                  <SelectField id="city" name="city" label="City" options={CITIES} required />
                  <SelectField id="lang" name="lang" label="Preferred language" options={LANGUAGES} required />
                </div>
                <div className="nav"><NextButton /></div>
              </>,
              <>
                <h2>Your legal matter</h2>
                <div className="lbl">What do you need help with?</div>
                <Chips options={PRACTICE_AREAS} />
                <SelectField id="urg" name="urg" label="How urgent is it?" options={URGENCY} required />
                <TextAreaField id="msg" name="msg" label="Briefly describe your issue" required />
                <div className="nav"><PrevButton /><NextButton /></div>
              </>,
              <>
                <h2>Preferences</h2>
                <div className="lbl">How should lawyers reach you?</div>
                <RadioGroup name="c" options={["Phone call", "WhatsApp", "Email", "In-person meeting"]} />
                <div className="lbl">Budget range</div>
                <RadioGroup name="b" options={["Under Rs 25,000", "Rs 25,000 – 100,000", "Rs 100,000+", "Not sure yet"]} />
                <CheckboxLine>Share my details only with lawyers I choose.</CheckboxLine>
                <div className="nav"><PrevButton /><SubmitButton label="Finish setup" /></div>
              </>,
            ]}
          />
          <p className="fine"><LockIcon width={14} height={14} />Encrypted &amp; confidential</p>
        </div>
      </div>
    </AuthShell>
  );
}
