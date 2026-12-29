"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PeopleSummary } from "@/lib/server/people";
import workspace from "./workspace.module.css";
import styles from "./owner-login.module.css";

const when = (time: number) => new Date(time).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" });

export default function OwnerPeople({ summary, askCode }: { summary: PeopleSummary; askCode: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState("");

  async function send(method: "POST" | "DELETE", body: object) {
    if (pending) return null;
    setPending(true); setError(""); setNotice(""); setLink(""); setCopied(false);
    try {
      const response = await fetch("/api/admin/people", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "That did not work.");
      setNotice(result.message); setLink(result.link || ""); setRemoving("");
      router.refresh();
      return result;
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); return null; }
    finally { setPending(false); }
  }
  const remove = (id: string, name: string) => removing === id
    ? <span className={styles.actions}><button type="button" className={workspace.visibility} disabled={pending} onClick={() => void send("DELETE", { id })}>Yes, remove {name}</button><button type="button" className={workspace.visibility} onClick={() => setRemoving("")}>Keep</button></span>
    : <button type="button" className={workspace.visibility} onClick={() => setRemoving(id)} aria-label={`Remove ${name}`}>Remove</button>;

  return <details className={`${workspace.panel} ${styles.card}`}>
    <summary>People with access ({summary.people.length})</summary>
    <div className={styles.section}>
      <ul className={styles.people} aria-label="People with access">
        {summary.people.map((person) => <li key={person.id}><div><strong>{person.name}</strong><p>{person.email}</p><p className={workspace.small}>{person.owner ? "Owner" : "Products and requests"} · Second step {person.secondStep ? "on" : "off"}</p></div>{!person.owner && remove(person.id, person.name)}</li>)}
        {summary.waiting.map((invite) => <li key={invite.id}><div><strong>{invite.name}</strong><p>{invite.email}</p><p className={workspace.small}>Invited, not joined yet. The link works until {when(invite.expiresAt)}.</p></div>{remove(invite.id, invite.name)}</li>)}
      </ul>
      {error && <p role="alert" className={workspace.error}>{error}</p>}
      {notice && <p role="status" className={workspace.success}>{notice}</p>}
      {link && <div className={styles.actions}><input readOnly aria-label="Invitation link" className={styles.key} value={link} onFocus={(event) => event.target.select()} /><button type="button" className={workspace.visibility} onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy link"}</button></div>}
    </div>
    <form onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      if (await send("POST", { name: data.get("name"), email: data.get("email"), password: data.get("password"), ...(askCode ? { code: data.get("code") } : {}) })) form.reset();
    }}>
      <h3>Invite someone</h3>
      <p>They can manage products, prices and customer requests. They cannot change discounts, your sign-in or who has access. If someone forgets their password or loses their phone, invite the same email again.</p>
      <label>Their name<input name="name" autoComplete="off" required minLength={2} maxLength={80} /></label>
      <label>Their email<input type="email" name="email" autoComplete="off" required maxLength={254} /></label>
      <label>Your password<input type="password" name="password" autoComplete="current-password" required maxLength={256} /></label>
      {askCode && <label>Code from your phone, or a backup code<input name="code" autoComplete="one-time-code" required maxLength={40} /></label>}
      <button className={workspace.primary} disabled={pending}>Make an invitation link</button>
    </form>
    <div className={styles.section}>
      <h3>Recent changes</h3>
      {summary.changes.length ? <ul tabIndex={0} className={styles.changes} aria-label="Recent changes">{summary.changes.map((change) => <li key={change.id}><span><strong>{change.who}</strong> {change.what}</span> <time dateTime={new Date(change.at).toISOString()}>{when(change.at)}</time></li>)}</ul> : <p>No changes yet.</p>}
    </div>
  </details>;
}
