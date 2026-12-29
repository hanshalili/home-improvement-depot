"use client";

import type { Problem } from "@/lib/server/problems";
import workspace from "./workspace.module.css";
import styles from "./owner-login.module.css";

const when = (time: number) => new Date(time).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" });

export default function OwnerProblems({ problems, busy, clear }: { problems: Problem[]; busy: boolean; clear: () => void }) {
  return <details className={`${workspace.panel} ${styles.card}`} open={problems.length > 0}>
    <summary>Website problems ({problems.length})</summary>
    <div className={styles.section}>
      <p>{problems.length ? "These things did not work for someone in the last 30 days. Send this list to whoever looks after the website." : "Nothing has gone wrong in the last 30 days."} It never includes customer details.</p>
      {problems.length > 0 && <>
        <ul className={styles.people} aria-label="Website problems">{problems.map((problem) => <li key={problem.id}><div>
          <strong>{problem.title}</strong><p>{problem.what}</p>
          <p className={workspace.small}>{problem.count === 1 ? "Once" : `${problem.count} times`}, last on <time dateTime={new Date(problem.lastAt).toISOString()}>{when(problem.lastAt)}</time></p>
          <p className={workspace.small}>For the developer: {problem.detail}</p>
        </div></li>)}</ul>
        <div className={styles.actions}><button type="button" className={workspace.visibility} disabled={busy} onClick={clear}>Clear this list</button></div>
      </>}
    </div>
  </details>;
}
