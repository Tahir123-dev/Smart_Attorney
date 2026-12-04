import type { Metadata } from "next";
import { LawyerDashboard } from "../../components/dashboard/lawyer-dashboard";
import { requireDashboardSession } from "../../lib/dashboard-guard";

export const metadata: Metadata = {
  title: "Smart Attorney — Lawyer Dashboard",
};

export default async function LawyerDashboardPage() {
  await requireDashboardSession("lawyer");
  return <LawyerDashboard />;
}
