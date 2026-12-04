import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { LoginForm } from "../../components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign in — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return <LoginForm role={queryValue(params, "role")} />;
}
