import type { Metadata } from "next";
import { queryValue } from "../../lib/client";
import { PendingForm } from "../../components/auth/pending-form";

export const metadata: Metadata = {
  title: "Pending verification — Smart Attorney",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function PendingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return (
    <PendingForm
      type={queryValue(params, "type")}
      rejected={queryValue(params, "rejected")}
    />
  );
}
