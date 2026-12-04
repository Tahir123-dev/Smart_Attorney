import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { SetupPasswordForm } from "../../components/auth/setup-password-form";

export const metadata: Metadata = {
  title: "Complete your account — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function SetupPasswordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return (
    <SetupPasswordForm
      role={queryValue(params, "role")}
      dest={queryValue(params, "dest")}
      source={queryValue(params, "source")}
      flow={queryValue(params, "flow")}
      force={queryValue(params, "force")}
    />
  );
}
