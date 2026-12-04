import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { RegisterForm } from "../../components/auth/register-form";

export const metadata: Metadata = {
  title: "Create account — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function RegisterPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return <RegisterForm role={queryValue(params, "role")} />;
}
