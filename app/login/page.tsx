import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in or create an account" };

export default function LoginPage() {
  return <main className="auth-wrap"><section className="auth-card auth-card-wide">
    <div className="eyebrow">BatchDoc AI workspace</div>
    <h1>Welcome to BatchDoc AI</h1>
    <p>Sign in or create an account to securely manage your PDF batches, extracted data, and processing history.</p>
    <LoginForm />
    <p className="notice auth-free-note">Every account currently gets up to 10 successfully AI-processed PDF pages free per day, resetting at 00:00 UTC. No payment is required. We’ll provide notice before introducing any paid plans or charges.</p>
  </section></main>;
}
