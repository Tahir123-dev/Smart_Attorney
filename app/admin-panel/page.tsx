import type { Metadata } from "next";
import { AdminDashboard } from "../../components/dashboard/admin-dashboard";
import { requireDashboardSession } from "../../lib/dashboard-guard";

export const metadata: Metadata = {
  title: "Smart Attorney — Admin Panel",
};

export default async function AdminPanelPage() {
  await requireDashboardSession("admin");
  return <AdminDashboard />;
}
