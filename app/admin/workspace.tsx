"use client";

import { newRequestKey } from "@/lib/request-key";
import { fileSize } from "@/lib/uploads";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import OwnerLogin from "./owner-login";
import OwnerPeople from "./owner-people";
import OwnerProblems from "./owner-problems";
import type { Problem } from "@/lib/server/problems";
import type { PeopleSummary } from "@/lib/server/people";
import OwnerSecondStep from "./owner-second-step";
import OwnerSignIn from "./owner-sign-in";
import type { Owner } from "@/lib/server/auth";
import type { InquiryDetails, InquiryPage, InquiryQuery, InquiryStatus } from "@/lib/server/inquiries";
import styles from "./workspace.module.css";
import OwnerPayments from "./owner-payments";
import OwnerCustomers from "./owner-customers";
import type { CustomerData } from "./owner-customers";
import OwnerOrder from "./owner-order";
import OwnerNewProduct from "./owner-new-product";
import OwnerProduct from "./owner-product";
import OwnerProductSheet from "./owner-product-sheet";
import type { SheetUndo } from "@/lib/server/products";
import OwnerPriceList from "./owner-price-list";
import OwnerReady from "./owner-ready";
import OwnerStore from "./owner-store";
import { readyDay } from "@/lib/ready";
import type { StoreSettings } from "@/lib/store-settings";
import OwnerStock from "./owner-stock";
import type { StockBoard } from "@/lib/server/stock";
import type { PriceListSummary } from "@/lib/server/price-list";

type ProductRow = { id: string; name: string; category: string; categorySlug: string; published: boolean };
type SecondStep = { active: boolean; backupCodesLeft: number };
type WorkspaceProps = { problems: Problem[] | null; people: PeopleSummary | null; secondStep: SecondStep; owner: Owner | null; inquiryPage: InquiryPage | null; products: ProductRow[]; emailConfigured: boolean; shop: { accounts: CustomerData | null; priceList: PriceListSummary; stock: StockBoard; settings: StoreSettings | null; collections: { slug: string; name: string }[]; sheetUndo: SheetUndo | null } | null };
const statuses: InquiryStatus[] = ["new", "contacted", "in-progress", "completed", "archived"];
const statusLabel = (value: string) => value.replaceAll("-", " ");

const dueDay = (time: number) => new Date(time).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" });
export default function OwnerWorkspace({ problems, people, secondStep, owner, inquiryPage, products, emailConfigured, shop }: WorkspaceProps) {
  return owner && inquiryPage
    ? <AuthenticatedWorkspace problems={problems} people={people} secondStep={secondStep} owner={owner} initialPage={inquiryPage} products={products} emailConfigured={emailConfigured} shop={shop} />
    : <OwnerSignIn />;
}

function AuthenticatedWorkspace({ problems, people, secondStep, owner, initialPage, products, emailConfigured, shop }: { problems: Problem[] | null; people: PeopleSummary | null; secondStep: SecondStep; owner: Owner; initialPage: InquiryPage; products: ProductRow[]; emailConfigured: boolean; shop: WorkspaceProps["shop"] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState<"inquiries" | "products" | "customers" | "stock" | "price-list" | "store" | "account">("inquiries");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [adding, setAdding] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [delivery, setDelivery] = useState<"all" | "needs-attention">("all");
  const [pageNumber, setPageNumber] = useState(initialPage.pagination.page);
  const [pageSize, setPageSize] = useState(initialPage.pagination.pageSize);
  const [result, setResult] = useState(initialPage);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [detail, setDetail] = useState<InquiryDetails | null>(null);
  const [notice, setNotice] = useState("");
  const retryKeys = useRef(new Map<string, string>());
  const currentQuery = useRef<InquiryQuery>({ page: initialPage.pagination.page, pageSize: initialPage.pagination.pageSize, status: "all", delivery: "all", q: "" });
  const requestGeneration = useRef(0);

  function changeQuery(patch: Partial<InquiryQuery>) {
    const next = { ...currentQuery.current, ...patch };
    if (JSON.stringify(next) === JSON.stringify(currentQuery.current)) return;
    currentQuery.current = next;
    requestGeneration.current++;
    setPageNumber(next.page); setPageSize(next.pageSize); setFilter(next.status);
    setDelivery(next.delivery); setSearch(next.q); setLoading(true);
  }
  const matchingProducts = useMemo(() => products.filter((item) => `${item.name} ${item.category}`.toLowerCase().includes(productSearch.toLowerCase())), [products, productSearch]);

  const refreshInquiries = useCallback(async (signal?: AbortSignal) => {
    const query = { ...currentQuery.current };
    const generation = ++requestGeneration.current;
    const isCurrent = () => !signal?.aborted && generation === requestGeneration.current && JSON.stringify(query) === JSON.stringify(currentQuery.current);
    setLoading(true); setListError("");
    try {
      // Search is a protected POST: private contact terms never enter URLs or browser history.
      const response = await fetch("/api/admin/inquiries", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal,
        body: JSON.stringify(query),
      });
      const next = await response.json();
      if (!isCurrent()) return;
      if (!response.ok) {
        if (response.status === 401) router.refresh();
        throw new Error(next.error || "Requests could not be loaded.");
      }
      const page = next as InquiryPage;
      setResult(page);
      currentQuery.current = { ...query, page: page.pagination.page };
      setPageNumber(page.pagination.page);
      setDetail((current) => current ? page.inquiries.find((item) => item.id === current.id) || current : null);
    } catch (problem) {
      if (isCurrent()) setListError(problem instanceof Error ? problem.message : "Please try again.");
    } finally { if (!signal?.aborted && generation === requestGeneration.current) setLoading(false); }
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => { void refreshInquiries(controller.signal); }, search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [refreshInquiries, pageNumber, pageSize, filter, delivery, search]);

  async function refreshDetail(id: string) {
    const response = await fetch(`/api/admin/inquiries/${id}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "The request details could not be loaded.");
    setDetail((current) => current?.id === id ? body.inquiry as InquiryDetails : current);
  }

  /** Adds the product, then opens it so its photos and sizes can be filled in. */
  async function createProduct(body: unknown) {
    if (busy) return false;
    setError(""); setNotice(""); setBusy("/api/admin/products");
    try {
      const response = await fetch("/api/admin/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The product could not be added.");
      setNotice(payload.message);
      router.refresh();
      setAdding(false); setEditing(payload.id);
      return true;
    } catch (problem) { setError(problem instanceof Error ? problem.message : "The product could not be added."); return false; }
    finally { setBusy(""); }
  }
  async function action(url: string, method: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    if (busy) return false;
    setError(""); setNotice(""); setBusy(url);
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json", ...extraHeaders }, body: body === undefined ? undefined : JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The request could not be completed.");
      setNotice(payload.message || "Saved.");
      if (url === "/api/admin/logout") { router.refresh(); return true; }
      await refreshInquiries();
      if (detail) await refreshDetail(detail.id);
      router.refresh();
      return true;
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); return false; }
    finally { setBusy(""); }
  }

  const page = result.pagination;
  const queue = result.notifications;
  const needsAttention = queue.deadLetter + queue.stalled;
  const notification = detail?.notification;
  const deliveryLabel = !notification ? "No alert queued" : notification.state === "sent" ? "Accepted by email provider" : notification.exhausted ? "Needs attention · retries exhausted" : notification.stalled ? "Interrupted · ready for retry" : notification.state === "sending" ? "Processing staff email alert" : !emailConfigured ? "Queued · email service not configured" : notification.state === "failed" ? "Retry scheduled" : "Queued for delivery";

  return <div className={styles.dashboard}>
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>HOME IMPROVEMENT DEPOT / OWNER</p><h1>Good projects start here.</h1><p className={styles.muted}>Your showroom, inquiries, and next conversations.</p></div>
      <div className={styles.account}><span>{owner.email}</span><Link href="/">{shop ? "Edit on the shop ↗" : "View showroom ↗"}</Link><button onClick={() => void action("/api/admin/logout", "POST")} disabled={Boolean(busy)}>Sign out</button></div>
    </header>
    <section className={styles.stats} aria-label="Workspace overview">
      <div><span>New inquiries</span><strong>{result.stats.new.toString().padStart(2, "0")}</strong></div>
      <div><span>Open conversations</span><strong>{result.stats.open.toString().padStart(2, "0")}</strong></div>
      <div><span>Published products</span><strong>{products.filter((item) => item.published).length}</strong></div>
      <div><span>Design requests</span><strong>{result.stats.designRequests.toString().padStart(2, "0")}</strong></div>
    </section>
    <aside className={styles.notice}>
      <strong>{emailConfigured ? "Email alerts are on." : "Email alerts are not set up yet."}</strong>{" "}
      {emailConfigured ? "Each new request is emailed to the team. Open a request to see whether its email went out." : "Customer requests are still saved here. The emails will go out once email is connected."}
      <p className={styles.queueSummary}>{queue.queued} waiting · {queue.inFlight} sending · {queue.accepted} sent</p>
    </aside>
    {needsAttention > 0 && <aside role="alert" className={styles.attention}>
      <strong>{needsAttention} email {needsAttention === 1 ? "alert" : "alerts"} did not go out.</strong>
      <span>{queue.deadLetter} failed after several tries · {queue.stalled} interrupted. The customer requests are safely saved.</span>
      <button type="button" onClick={() => { setTab("inquiries"); changeQuery({ delivery: "needs-attention", status: "all", q: "", page: 1 }); }}>Show these requests</button>
    </aside>}
    <div className={styles.toolbar}>
      <div className={styles.tabs} role="tablist" aria-label="Owner workspace sections">
        <button role="tab" aria-selected={tab === "inquiries"} onClick={() => setTab("inquiries")}>Inquiries <span>{result.stats.total}</span></button>
        <button role="tab" aria-selected={tab === "products"} onClick={() => setTab("products")}>Products <span>{products.length}</span></button>
        {shop?.accounts && <button role="tab" aria-selected={tab === "customers"} onClick={() => setTab("customers")}>Customers <span>{shop.accounts.customers.some(({ trade }) => trade?.status === "pending") ? `${shop.accounts.customers.filter(({ trade }) => trade?.status === "pending").length} waiting` : shop.accounts.customers.length}</span></button>}{shop && <><button role="tab" aria-selected={tab === "stock"} onClick={() => setTab("stock")}>Stock</button><button role="tab" aria-selected={tab === "price-list"} onClick={() => setTab("price-list")}>Price list</button>{shop.settings && <button role="tab" aria-selected={tab === "store"} onClick={() => setTab("store")}>Promises</button>}</>}
        <button role="tab" aria-selected={tab === "account"} onClick={() => setTab("account")}>Sign-in & people</button>
      </div>
      {(tab === "inquiries" || tab === "products") && <div className={styles.filters}>
        <label className={styles.search}>Search<input aria-label={tab === "products" ? "Search products" : "Search inquiries"} value={tab === "products" ? productSearch : search} maxLength={200} onChange={(event) => { if (tab === "products") setProductSearch(event.target.value); else { changeQuery({ q: event.target.value, page: 1 }); } }} placeholder={tab === "products" ? "Name or collection" : "Name, email, or reference"} /></label>
        {tab === "inquiries" && <label className={styles.search}>Status<select aria-label="Filter inquiries by status" value={filter} onChange={(event) => { changeQuery({ status: event.target.value as InquiryStatus | "all", page: 1 }); }}><option value="all">All statuses</option>{statuses.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>}
      </div>}
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.success}>{notice}</p>}
    {tab === "inquiries" ? <>
      {delivery === "needs-attention" && <div className={styles.activeFilter}><p>Showing requests whose email alert did not go out.</p><button type="button" onClick={() => { changeQuery({ delivery: "all", page: 1 }); }}>Show all requests</button></div>}
      {listError && <div role="alert" className={styles.error}>{listError} <button type="button" onClick={() => void refreshInquiries()}>Try loading again</button></div>}
      <div className={styles.inquiryLayout}>
        <section aria-label="Customer inquiries" aria-busy={loading} className={styles.panel}>
          {loading && <p className={styles.loading} aria-live="polite">Loading requests…</p>}
          {!result.inquiries.length ? <div className={styles.empty}><span>↗</span><h2>{result.stats.total ? "No matching requests." : "Your next project starts here."}</h2><p>{result.stats.total ? "Try a different search or status." : "Quote and design requests will appear here as customers send them."}</p><Link href="/quote">Preview the request form →</Link></div> : result.inquiries.map((item) => <button key={item.id} className={`${styles.inquiryRow} ${detail?.id === item.id ? styles.selected : ""}`} onClick={() => setDetail(item)}>
            <span className={styles.rowTop}><strong>{item.name}</strong><span className={styles.badge} data-status={item.status}>{statusLabel(item.status)}</span></span>
            <span className={styles.rowType}>{item.type === "appointment" ? "Design appointment" : item.type === "quote" ? "Quote request" : "General inquiry"} · {item.items.length} selected {item.items.length === 1 ? "product" : "products"}{item.notification?.exhausted || item.notification?.stalled ? " · Alert needs attention" : ""}{item.ready && ` · ${item.ready.kind === "pickup" ? "Pickup" : "Delivery"} ${readyDay(item.ready.day)}`}{item.promise && item.status === "new" && <span className={item.overdue ? styles.overdue : undefined}> · {item.overdue ? "Quote is late, it was promised by " : "Quote promised by "}{dueDay(item.promise.dueAt)}</span>}</span>
            <span className={styles.rowBottom}>{item.reference}<time dateTime={new Date(item.created_at).toISOString()}>{new Date(item.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</time></span>
          </button>)}
          <nav className={styles.pagination} aria-label="Inquiry pages">
            <p aria-live="polite">Showing {page.totalItems ? (page.page - 1) * page.pageSize + 1 : 0}–{Math.min(page.page * page.pageSize, page.totalItems)} of {page.totalItems}</p>
            <label>Requests per page<select aria-label="Requests per page" value={pageSize} disabled={loading} onChange={(event) => { changeQuery({ pageSize: Number(event.target.value), page: 1 }); }}><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
            <div><button type="button" aria-label="Previous inquiry page" disabled={!page.hasPrevious || loading} onClick={() => { changeQuery({ page: page.page - 1 }); }}>← Previous</button><span>Page {page.page} of {page.totalPages}</span><button type="button" aria-label="Next inquiry page" disabled={!page.hasNext || loading} onClick={() => { changeQuery({ page: page.page + 1 }); }}>Next →</button></div>
          </nav>
        </section>
        <section aria-label="Inquiry detail" className={styles.detail}>
          {!detail ? <div className={styles.empty}><span>↖</span><h2>A little attention goes a long way.</h2><p>Select an inquiry to see the project, selected products, and next steps.</p></div> : <>
            <p className={styles.eyebrow}>{detail.reference}</p><h2>{detail.name}</h2><p className={styles.muted}>{detail.type === "appointment" ? "Design appointment request" : detail.type === "quote" ? "Quote request" : "General inquiry"}</p>
            <div className={styles.contacts}><a href={`mailto:${detail.email}`}>{detail.email}</a>{detail.phone && <a href={`tel:${detail.phone.replace(/[^+\d]/g, "")}`}>{detail.phone}</a>}</div>
            <label className={styles.statusField}>Project status<select value={detail.status} disabled={Boolean(busy)} onChange={(event) => void action(`/api/admin/inquiries/${detail.id}`, "PATCH", { status: event.target.value })}>{statuses.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>
            {detail.promise && <p className={detail.overdue ? styles.overdue : undefined}><strong>Quote promised by {dueDay(detail.promise.dueAt)}</strong>{detail.promise.holdDays && `, with its prices held for ${detail.promise.holdDays} ${detail.promise.holdDays === 1 ? "day" : "days"}`}.{detail.overdue && " It is late. Change the status once you have answered."}</p>}
            <h3>About the project</h3><p className={styles.message}>{detail.message}</p>
            {detail.project && [["Space", detail.project.room], ["Approximate size", detail.project.size], ["Timeline", detail.project.timeline]].map(([label, value]) => value && <p key={label}><strong>{label}:</strong> {value}</p>)}
            {detail.preferredDate && <p><strong>Requested date:</strong> {detail.preferredDate}<br /><span className={styles.small}>This is a request; contact the customer to confirm availability.</span></p>}
            {/* A private file cannot go through the public image resizer. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {detail.files.length > 0 && <><h3>Files from the customer</h3><ul className={styles.files}>{detail.files.map((file) => <li key={file.id}><a href={`/api/admin/files/${file.id}`} target="_blank" rel="noopener">{file.type.startsWith("image/") && <img src={`/api/admin/files/${file.id}`} alt="" loading="lazy" />}<span>{file.name}<small>{fileSize(file.size)}</small></span></a></li>)}</ul></>}
            {detail.order ? <OwnerOrder order={detail.order} confirmation={detail.confirmationState} emailConfigured={emailConfigured} /> : <><h3>Selected products</h3>{detail.items.length ? <ul className={styles.itemList}>{detail.items.map((item) => <li key={item.id}>{item.name}{item.quantity > 1 && <strong> × {item.quantity}</strong>}</li>)}</ul> : <p className={styles.muted}>No products selected.</p>}</>}
            {detail.type === "quote" && <OwnerReady key={`${detail.id} ${JSON.stringify(detail.ready)}`} reference={detail.reference} email={detail.email} phone={detail.phone} saved={detail.ready} receive={detail.order?.receive} busy={Boolean(busy)} send={(method, body) => action(`/api/admin/inquiries/${detail.id}/ready`, method, body)} />}
            <div className={styles.delivery}>
              <span>Staff email alert</span><strong>{deliveryLabel}</strong>
              {notification && <>
                <span>{notification.attempts} of {notification.maxAttempts} attempts this cycle · {notification.totalAttempts} total attempts</span>
                {notification.lastError && <p>{notification.lastError}</p>}
                {notification.nextAttemptAt && emailConfigured && <span>Next eligible attempt: {new Date(notification.nextAttemptAt).toLocaleString("en-US")}</span>}
                {notification.retryable && <button className={styles.visibility} type="button" aria-label="Retry staff notification" disabled={Boolean(busy)} onClick={async () => {
                  let key = retryKeys.current.get(detail.id);
                  if (!key) { key = newRequestKey(); retryKeys.current.set(detail.id, key); }
                  if (await action(`/api/admin/inquiries/${detail.id}/notification`, "POST", {}, { "Idempotency-Key": key })) retryKeys.current.delete(detail.id);
                }}>Queue another delivery cycle</button>}
                {notification.retryable && !emailConfigured && <span>Retrying queues the alert; email delivery still requires a configured service.</span>}
              </>}
            </div>
            <OwnerPayments key={detail.id} inquiryId={detail.id} />
            <p className={styles.small}>Customer consent recorded {new Date(detail.consentAt).toLocaleString("en-US")}. Contact details are private to signed-in owners.</p>
          </>}
        </section>
      </div>
    </> : tab === "customers" && shop?.accounts ? <OwnerCustomers customers={shop.accounts.customers} levels={shop.accounts.levels} busy={Boolean(busy)} send={(path, method, body) => action(`/api/admin/${path}`, method, body)} /> : tab === "stock" && shop ? <OwnerStock board={shop.stock} busy={Boolean(busy)} send={(body) => action("/api/admin/stock", "PUT", body)} /> : tab === "store" && shop?.settings ? <OwnerStore settings={shop.settings} busy={Boolean(busy)} send={(body) => action("/api/admin/store", "PUT", body)} /> : tab === "price-list" && shop ? <OwnerPriceList key={shop.priceList.listId} summary={shop.priceList} busy={Boolean(busy)} send={(method, body) => action("/api/admin/price-list", method, body)} /> : tab === "account" ? null : <section className={styles.panel} aria-label="Catalog visibility">
      {shop && adding ? <OwnerNewProduct collections={shop.collections} products={products} busy={Boolean(busy)} close={() => setAdding(false)} create={createProduct}/> : shop && editing ? <OwnerProduct key={editing} id={editing} busy={Boolean(busy)} close={() => setEditing("")} save={(body) => action(`/api/admin/products/${encodeURIComponent(editing)}`, "PUT", body)} remove={() => action(`/api/admin/products/${encodeURIComponent(editing)}`, "DELETE")} /> : <>
      <div className={styles.productIntro}><h2>Keep the showroom current.</h2><p className={styles.muted}>Hide a product to remove it from public browsing and new quote requests. Existing inquiry details stay intact. Showing a product does not assert stock availability.</p>{shop && <><div className={styles.priceActions}><button type="button" className={styles.primary} onClick={() => { setError(""); setNotice(""); setAdding(true); }}>Add a product</button></div><OwnerProductSheet undo={shop.sheetUndo} busy={Boolean(busy)} send={(method, body) => action("/api/admin/products/sheet", method, body)}/></>}</div>
      {!matchingProducts.length ? <p className={styles.empty}>No products match your search.</p> : <div className={styles.productTable}><table><thead><tr><th scope="col">Product</th><th scope="col">Collection</th><th scope="col">Visibility</th><th scope="col">Action</th></tr></thead><tbody>{matchingProducts.map((product) => <tr key={product.id}><th scope="row">{product.name}</th><td>{product.category}</td><td><span className={styles.badge} data-status={product.published ? "new" : "archived"}>{product.published ? "Published" : "Hidden"}</span></td><td>{shop && <button className={styles.visibility} aria-label={`Edit ${product.name}`} onClick={() => { setError(""); setNotice(""); setEditing(product.id); }}>Edit</button>} <button className={styles.visibility} aria-label={`${product.published ? "Hide" : "Publish"} ${product.name}`} disabled={Boolean(busy)} onClick={() => void action(`/api/admin/products/${encodeURIComponent(product.id)}`, "PATCH", { published: !product.published })}>{busy.endsWith(product.id) ? "Saving…" : product.published ? "Hide product" : "Publish product"}</button></td></tr>)}</tbody></table></div>}</>}
    </section>}
    {tab === "account" && <>
    <h2 className="sr-only">Sign-in and people</h2>
    {people && <OwnerPeople summary={people} askCode={secondStep.active} />}
    <OwnerSecondStep status={secondStep} />
    {problems && <OwnerProblems problems={problems} busy={Boolean(busy)} clear={() => void action("/api/admin/problems", "DELETE")} />}
    <OwnerLogin email={owner.email} askCode={secondStep.active} />
    </>}
    <footer className={styles.footer}>Owner workspace · Appointments require confirmation · All saved requests remain searchable</footer>
  </div>;
}
