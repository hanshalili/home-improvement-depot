"use client";

import { useState } from "react";
import Link from "next/link";
import styles from "../workspace.module.css";

/** Used by the forgot-password link and by invitations. */
export default function ResetForm({ path = "/api/admin/password-reset", title = "New password." }: { path?: string; title?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  return <div className={styles.loginWrap}>
    <div className={styles.loginPanel}>
      <p className={styles.eyebrow}>HOME IMPROVEMENT DEPOT</p>
      <h1>{title}</h1>
      {done ? <><p role="status" className={styles.success}>{done}</p><Link className={styles.back} href="/admin">Go to sign in →</Link></> : <form onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        const form = new FormData(event.currentTarget);
        setError("");
        if (form.get("password") !== form.get("repeat")) { setError("The passwords do not match."); return; }
        setPending(true);
        try {
          const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: window.location.hash.slice(1), password: form.get("password") }) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "The password could not be saved.");
          window.history.replaceState(null, "", window.location.pathname);
          setDone(result.message);
        } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); }
        finally { setPending(false); }
      }}>
        <label>New password (at least 14 characters)<input type="password" name="password" autoComplete="new-password" required minLength={14} maxLength={256} /></label>
        <label>Repeat new password<input type="password" name="repeat" autoComplete="new-password" required minLength={14} maxLength={256} /></label>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className={styles.primary} disabled={pending}>{pending ? "Saving…" : "Save new password"}</button>
      </form>}
    </div>
  </div>;
}
