import type { Metadata } from "next";
import { OnboardingFirmForm } from "../../components/auth/onboarding-firm-form";

export const metadata: Metadata = {
  title: "Firm onboarding — Smart Attorney",
};

export default function OnboardingFirmPage() {
  return <OnboardingFirmForm />;
}
