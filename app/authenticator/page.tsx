import { redirect } from "next/navigation";

// Two-step authenticator verification has been removed; sign-in is email + password (or Google).
export default function AuthenticatorPage() {
  redirect("/login");
}
