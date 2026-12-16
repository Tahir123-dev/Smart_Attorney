import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { queryValue } from "../../lib/client";
import { OtpForm } from "../../components/auth/otp-form";

export const metadata: Metadata = {
  title: "Verify email — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function OtpPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const flow = queryValue(params, "flow");
  // Email codes are only used for password recovery now.
  if (flow !== "reset") redirect("/login");
  return (
    <OtpForm
      flow={flow}
      role={queryValue(params, "role")}
      sent={queryValue(params, "sent")}
    />
  );
}
