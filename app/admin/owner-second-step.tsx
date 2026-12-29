"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import workspace from "./workspace.module.css";
import styles from "./owner-login.module.css";

type Setup = { image: string; key: string; backupCodes: string[] };

function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = `Home Improvement Depot dashboard backup codes\nEach code works once, in place of the code from your phone.\n\n${codes.join("\n")}\n`;
  return <div>
    <ul className={styles.codes} aria-label="Backup codes">{codes.map((code) => <li key={code}>{code}</li>)}</ul>
    <div className={styles.actions}>
      <a className={workspace.visibility} download="dashboard-backup-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>Download</a>
      <button type="button" className={workspace.visibility} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy"}</button>
    </div>
  </div>;
}

export default function OwnerSecondStep({ status }: { status: { active: boolean; backupCodesLeft: number } }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  async function send(body: Record<string, unknown>, form: HTMLFormElement) {
    if (pending) return null;
    setPending(true); setError(""); setNotice(""); setCodes(null);
    try {
      const response = await fetch("/api/admin/second-step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "That did not work.");
      form.reset();
      setNotice(result.message || "");
      return result;
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); return null; }
    finally { setPending(false); }
  }

  const messages = <>
    {error && <p role="alert" className={workspace.error}>{error}</p>}
    {notice && <p role="status" className={workspace.success}>{notice}</p>}
  </>;

  return <details className={`${workspace.panel} ${styles.card}`}>
    <summary>Second sign-in step: {status.active ? "on" : "off"}</summary>
    {status.active ? <form onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const action = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value || "new-codes";
      const result = await send({ action, password: data.get("password"), code: data.get("code") }, form);
      if (result?.backupCodes) setCodes(result.backupCodes);
      if (result) router.refresh();
    }}>
      <p>Signing in asks for a code from your phone after the password. You have {status.backupCodesLeft} unused backup {status.backupCodesLeft === 1 ? "code" : "codes"}.</p>
      <p className={workspace.small}>New phone? Turn this off, then set it up again on the new one.</p>
      <label>Password<input type="password" name="password" autoComplete="current-password" required maxLength={256} /></label>
      <label>Code from your phone, or a backup code<input name="code" autoComplete="one-time-code" required maxLength={40} /></label>
      {messages}
      {codes && <BackupCodes codes={codes} />}
      <div className={styles.actions}>
        <button className={workspace.primary} value="new-codes" disabled={pending}>Make new backup codes</button>
        <button className={workspace.visibility} value="turn-off" disabled={pending}>Turn off</button>
      </div>
    </form> : setup ? <form onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (await send({ action: "confirm", code: new FormData(form).get("code") }, form)) { setSetup(null); router.refresh(); }
    }}>
      <h3>1. Scan this with your phone</h3>
      <p>Use an authenticator app, such as Google Authenticator or Apple Passwords. To use two phones, scan it with both now.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- The code is made for this owner and must not pass through image caching. */}
      <img className={styles.qr} src={setup.image} alt="QR code for your authenticator app" width={200} height={200} />
      <p className={workspace.small}>Can&apos;t scan? Type this key into the app: <span className={styles.key}>{setup.key}</span></p>
      <h3>2. Save your backup codes</h3>
      <p>If you lose your phone, one of these gets you in. Each works once. Print them or keep them in a password manager.</p>
      <BackupCodes codes={setup.backupCodes} />
      <label className={styles.check}><input type="checkbox" required /> I saved my backup codes</label>
      <h3>3. Check that it works</h3>
      <label>6-digit code from your phone<input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={10} /></label>
      {messages}
      <div className={styles.actions}>
        <button className={workspace.primary} disabled={pending}>Turn on</button>
        <button type="button" className={workspace.visibility} onClick={() => { setSetup(null); setError(""); }}>Cancel</button>
      </div>
    </form> : <form onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const result = await send({ action: "start", password: new FormData(form).get("password") }, form);
      if (result) setSetup(result);
    }}>
      <p>Add a code from your phone after the password, so a stolen password alone is not enough to see customer requests. It takes about two minutes, and nothing changes until the last step.</p>
      <label>Password<input type="password" name="password" autoComplete="current-password" required maxLength={256} /></label>
      {messages}
      <button className={workspace.primary} disabled={pending}>Set it up</button>
    </form>}
  </details>;
}
