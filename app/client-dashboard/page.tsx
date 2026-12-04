import type { Metadata } from "next";
import { ClientDashboard } from "../../components/dashboard/client-dashboard";
import { requireDashboardSession } from "../../lib/dashboard-guard";

export const metadata: Metadata = {
  title: "Smart Attorney — Client Portal",
};

export default async function ClientDashboardPage() {
  await requireDashboardSession("client");
  return <ClientDashboard />;
}
