import LoginForm from "./LoginForm";
import { fetchConfiguredOAuthProviders } from "@/lib/supabase/auth-providers";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  const enabledProviders = await fetchConfiguredOAuthProviders();
  return <main className="auth-wrap"><section className="auth-card">
    <div className="eyebrow">BatchDoc AI workspace</div>
    <h1>Sign in to BatchDoc AI</h1>
    <p>Sign in securely to manage your PDF batches, extracted data, and processing history.</p>
    <LoginForm enabledProviders={enabledProviders} />
    {enabledProviders.length === 0 && <p className="muted">Social sign-in options will appear here once they are enabled in the authentication settings.</p>}
    <p className="notice">Every account gets its first 2 AI-processed PDF pages free. After that, add credits to continue. Uploads, text extraction, review, and exports remain free.</p>
  </section></main>;
}
