"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./workspace.module.css";
import own from "./owner-login.module.css";

async function send(path: string, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Sign-in could not be completed.");
  return result as { secondStep?: boolean; message?: string };
}

export default function OwnerSignIn() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "code" | "forgot">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const show = (next: typeof step) => { setStep(next); setError(""); setNotice(""); setCode(""); };
  return <div className={styles.loginWrap}>
    <Link className={styles.back} href="/">← Back to showroom</Link>
    <div className={styles.loginPanel}>
      <p className={styles.eyebrow}>HOME IMPROVEMENT DEPOT</p>
      <h1>{step === "code" ? "Enter your code." : step === "forgot" ? "Forgot password." : "Owner workspace."}</h1>
      <p className={styles.muted}>{step === "code" ? "Open the authenticator app on your phone and type the 6-digit code." : step === "forgot" ? "We will email you a link to choose a new password." : "A quieter place to keep every project moving."}</p>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true); setError(""); setNotice("");
        try {
          if (step === "forgot") setNotice((await send("/api/admin/password-reset", { email })).message || "");
          else if ((await send("/api/admin/login", { email, password, ...(step === "code" ? { code } : {}) })).secondStep) show("code");
          else router.refresh();
        } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); }
        finally { setPending(false); }
      }}>
        {step !== "code" && <label>Email address<input autoComplete="username" type="email" name="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
        {step === "password" && <label>Password<input autoComplete="current-password" type="password" name="password" required maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} /></label>}
        {step === "code" && <label>Code<input key="code" autoFocus autoComplete="one-time-code" name="code" required maxLength={40} value={code} onChange={(event) => setCode(event.target.value)} /></label>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status" className={styles.success}>{notice}</p>}
        <button className={styles.primary} disabled={pending}>{pending ? "One moment…" : step === "forgot" ? "Email me a link" : "Sign in →"}</button>
      </form>
      {step === "code" && <p className={styles.small}>No phone? Type one of your backup codes instead.</p>}
      <button type="button" className={own.link} onClick={() => show(step === "password" ? "forgot" : "password")}>{step === "password" ? "Forgot password?" : "← Back to sign in"}</button>
    </div>
  </div>;
}
