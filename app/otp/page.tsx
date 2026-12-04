import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { OtpForm } from "../../components/auth/otp-form";

export const metadata: Metadata = {
  title: "Verify email — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function OtpPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return (
    <OtpForm
      flow={queryValue(params, "flow")}
      role={queryValue(params, "role")}
      sent={queryValue(params, "sent")}
    />
  );
}
