import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { ForgotPasswordForm } from "../../components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot password — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return <ForgotPasswordForm role={queryValue(params, "role")} />;
}
