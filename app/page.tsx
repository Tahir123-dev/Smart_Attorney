import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import HomePage from "@/components/home/home-page";

export const metadata: Metadata = {
  title: "Smart Attorney — Find the Right Lawyer, Guided by AI",
  icons: { icon: "/assets/home-favicon.png" },
};

export default function Home() {
  return (
    <SiteChrome mode="home" className="page-home">
      <HomePage />
    </SiteChrome>
  );
}
