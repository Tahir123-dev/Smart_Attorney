import type { Metadata } from "next";
import { OnboardingLawyerForm } from "../../components/auth/onboarding-lawyer-form";

export const metadata: Metadata = {
  title: "Lawyer onboarding — Smart Attorney",
};

export default function OnboardingLawyerPage() {
  return <OnboardingLawyerForm />;
}
