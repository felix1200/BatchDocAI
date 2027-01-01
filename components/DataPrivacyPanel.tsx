"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type ActionMode = "documents" | "account";

export default function DataPrivacyPanel({ email, storageReady }: { email: string; storageReady: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<ActionMode | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState<ActionMode | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function openMode(nextMode: ActionMode) {
    setMode(nextMode);
    setConfirmText("");
    setError("");
    setSuccess("");
  }

  async function deleteDocuments() {
    if (busy) return;
    setBusy("documents");
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/account/documents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete all documents.");
      setMode(null);
      setSuccess("All documents and extracted data have been deleted.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete all documents.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAccount() {
    if (busy) return;
    if (confirmText.trim().toUpperCase() !== "DELETE") {
      setError("Type DELETE to confirm account deletion.");
      return;
    }
    setBusy("account");
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete your account.");
      window.location.assign("/login?deleted=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete your account.");
      setBusy(null);
    }
  }

  return <section className="panel danger-zone" id="data-privacy">
    <div className="eyebrow">Privacy controls</div>
    <h2>Your data &amp; account</h2>
    <p className="muted">Uploaded PDFs and derived data are automatically deleted after 30 days. You can also delete them sooner, or close your account entirely. These actions cannot be undone.</p>
    {!storageReady && <p className="notice">Server-side storage is not configured. Data deletion is temporarily unavailable.</p>}
    {success && <p className="notice" role="status">{success}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="danger-actions">
      <div className="danger-action">
        <div>
          <strong>Delete all documents</strong>
          <p className="muted">Permanently removes every batch, private PDF, temporary OCR file, extracted text, correction, and line item. Your account and daily free allowance stay active.</p>
        </div>
        {mode === "documents" ? <div className="confirm-row">
          <button className="danger-button" type="button" disabled={Boolean(busy) || !storageReady} onClick={deleteDocuments}>
            {busy === "documents" ? "Deleting documents…" : "Confirm delete all documents"}
          </button>
          <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => setMode(null)}>Cancel</button>
        </div> : <button className="secondary" type="button" disabled={Boolean(busy) || !storageReady} onClick={() => openMode("documents")}>Delete all documents</button>}
      </div>
      <div className="danger-action">
        <div>
          <strong>Delete account and all data</strong>
          <p className="muted">Permanently deletes your login ({email}), all documents, extracted data, and credit records. Limited billing or security records may be retained where required by law.</p>
        </div>
        {mode === "account" ? <div className="confirm-stack">
          <label className="muted" htmlFor="delete-account-confirm">Type DELETE to confirm</label>
          <input
            id="delete-account-confirm"
            className="input"
            value={confirmText}
            onChange={event => setConfirmText(event.target.value)}
            autoComplete="off"
            disabled={busy === "account"}
          />
          <div className="confirm-row">
            <button className="danger-button" type="button" disabled={Boolean(busy) || !storageReady} onClick={deleteAccount}>
              {busy === "account" ? "Deleting account…" : "Confirm delete account"}
            </button>
            <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div> : <button className="secondary" type="button" disabled={Boolean(busy) || !storageReady} onClick={() => openMode("account")}>Delete account and all data</button>}
      </div>
    </div>
  </section>;
}
