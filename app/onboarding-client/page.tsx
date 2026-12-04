import type { Metadata } from "next";
import { OnboardingClientForm } from "../../components/auth/onboarding-client-form";

export const metadata: Metadata = {
  title: "Client onboarding — Smart Attorney",
};

export default function OnboardingClientPage() {
  return <OnboardingClientForm />;
}
