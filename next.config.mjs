const legacyRoutes = {
  "/Home.html": "/",
  "/index.html": "/",
  "/login.html": "/login",
  "/register.html": "/register",
  "/otp.html": "/otp",
  "/authenticator.html": "/authenticator",
  "/setup-password.html": "/setup-password",
  "/forgot-password.html": "/forgot-password",
  "/pending.html": "/pending",
  "/onboarding-client.html": "/onboarding-client",
  "/onboarding-lawyer.html": "/onboarding-lawyer",
  "/onboarding-firm.html": "/onboarding-firm",
  "/client-dashboard.html": "/client-dashboard",
  "/lawyer-dashboard.html": "/lawyer-dashboard",
  "/admin-panel.html": "/admin-panel",
  "/blog.html": "/blog",
  "/blog-post.html": "/blog-post",
  "/sitemap.html": "/sitemap",
  "/sitemap-full.html": "/sitemap-full",
};

const nextConfig = {
  serverExternalPackages: ["@redis/client"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  redirects() {
    return Object.entries(legacyRoutes).map(([source, destination]) => ({ source, destination, permanent: true }));
  },
};

export default nextConfig;
