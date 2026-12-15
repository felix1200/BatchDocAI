import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return <main className="auth-wrap"><section className="auth-card">
    <div className="eyebrow">BatchDoc AI workspace</div>
    <h1>Sign in to BatchDoc AI</h1>
    <p>Use a secure email link to access your document batches and extraction history.</p>
    <LoginForm />
    <p className="notice">New accounts start with zero processing credits. No documents are processed until pricing and billing are enabled.</p>
  </section></main>;
}
