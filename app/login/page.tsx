import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return <main className="auth-wrap"><section className="auth-card">
    <div className="eyebrow">BatchDoc AI workspace</div>
    <h1>Sign in to BatchDoc AI</h1>
    <p>Sign in securely to manage your PDF batches, extracted data, and processing history.</p>
    <LoginForm />
    <p className="notice">Every account currently gets its first 10 successfully AI-processed PDF pages free. No payment is required. Uploads, text extraction, review, and exports remain free. We will provide notice before introducing any paid plans or charges.</p>
  </section></main>;
}
