import type { Metadata } from "next";
import "./globals.css";
import "./styles/auth.css";
import "./styles/blog.css";
import "./styles/blog-cards.css";
import "./styles/index.css";
import "./styles/home-sections.css";
import "./styles/home-final.css";
import "./styles/client-dashboard.css";
import "./styles/lawyer-dashboard.css";
import "./styles/inbox-mail.css";
import "./styles/admin-panel.css";
import "./styles/admin-extras.css";
import "./styles/sitemap.css";
import "./styles/sitemap-full.css";

export const metadata: Metadata = {
  title: "Smart Attorney",
  description: "Find the Right Lawyer, Guided by AI",
  icons: { icon: "/assets/home-favicon.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Baloo+Thambi+2:wght@400;500;600;700;800&family=Russo+One&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
