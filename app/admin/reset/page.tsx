import type { Metadata } from "next";
import styles from "../workspace.module.css";
import ResetForm from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password | Home Improvement Depot", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";
export default function ResetPage() {
  return <main id="main-content" className={styles.workspace}><ResetForm /></main>;
}
