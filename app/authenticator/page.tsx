import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { AuthenticatorForm } from "../../components/auth/authenticator-form";

export const metadata: Metadata = {
  title: "Authenticator — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function AuthenticatorPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return <AuthenticatorForm role={queryValue(params, "role")} />;
}
