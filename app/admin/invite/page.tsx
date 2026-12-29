import type { Metadata } from "next";
import styles from "../workspace.module.css";
import ResetForm from "../reset/reset-form";

export const metadata: Metadata = { title: "Join the dashboard | Home Improvement Depot", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";
export default function InvitePage() {
  return <main id="main-content" className={styles.workspace}><ResetForm path="/api/admin/invite" title="Choose your password." /></main>;
}
