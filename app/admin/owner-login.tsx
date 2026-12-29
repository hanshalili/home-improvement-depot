"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import workspace from "./workspace.module.css";
import styles from "./owner-login.module.css";

export default function OwnerLogin({ email, askCode }: { email: string; askCode: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  return <details className={`${workspace.panel} ${styles.card}`}>
    <summary>Change sign-in email or password</summary>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (pending) return;
      const element = event.currentTarget;
      const form = new FormData(element);
      setError(""); setNotice("");
      if (form.get("newPassword") !== form.get("repeatPassword")) { setError("The new passwords do not match."); return; }
      setPending(true);
      try {
        const response = await fetch("/api/admin/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email"), currentPassword: form.get("currentPassword"), newPassword: form.get("newPassword"), ...(askCode ? { code: form.get("code") } : {}) }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Your sign-in could not be changed.");
        for (const name of ["currentPassword", "newPassword", "repeatPassword", ...(askCode ? ["code"] : [])]) (element.elements.namedItem(name) as HTMLInputElement).value = "";
        setNotice(result.message);
        router.refresh();
      } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); }
      finally { setPending(false); }
    }}>
      <p className={workspace.small}>Check the email carefully. The &quot;Forgot password&quot; link is sent there, so it must be an inbox you can open. If you change it, the new address first has to be confirmed in Cloudflare before it can receive the link.</p>
      <label>Sign-in email<input type="email" name="email" autoComplete="username" defaultValue={email} required maxLength={254} /></label>
      <label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={256} /></label>
      {askCode && <label>Code from your phone, or a backup code<input name="code" autoComplete="one-time-code" required maxLength={40} /></label>}
      <label>New password (at least 14 characters)<input type="password" name="newPassword" autoComplete="new-password" required minLength={14} maxLength={256} /></label>
      <label>Repeat new password<input type="password" name="repeatPassword" autoComplete="new-password" required minLength={14} maxLength={256} /></label>
      {error && <p role="alert" className={workspace.error}>{error}</p>}
      {notice && <p role="status" className={workspace.success}>{notice}</p>}
      <button className={workspace.primary} disabled={pending}>{pending ? "Saving…" : "Save new sign-in"}</button>
    </form>
  </details>;
}
