import { productSheetUndo } from "@/lib/server/products";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getSessionOwner, SESSION_COOKIE } from "@/lib/server/auth";
import { getVisibilityMap, readSourceCatalog } from "@/lib/server/catalog";
import { queryInquiries } from "@/lib/server/inquiries";
import { notificationsConfigured } from "@/lib/server/notification-transport";
import { listCustomers, listLevels } from "@/lib/server/customers";
import { getStoreSettings } from "@/lib/server/store-settings";
import { getStockBoard } from "@/lib/server/stock";
import { priceListSummary } from "@/lib/server/price-list";
import { accountsEnabled, shopEnabled } from "@/lib/server/shop";
import { listProblems } from "@/lib/server/problems";
import { peopleSummary } from "@/lib/server/people";
import { secondStepStatus } from "@/lib/server/second-step";
import OwnerWorkspace from "./workspace";
import styles from "./workspace.module.css";

export const metadata: Metadata = {title:"Owner workspace | Home Improvement Depot",robots:{index:false,follow:false}};
export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const owner = getSessionOwner((await cookies()).get(SESSION_COOKIE)?.value);
  const catalog = owner ? readSourceCatalog() : null;
  const visibility = owner ? getVisibilityMap() : {};
  return <main id="main-content" className={styles.workspace}>
    <OwnerWorkspace problems={owner?.role === "owner" ? listProblems() : null} people={owner?.role === "owner" ? peopleSummary() : null} secondStep={owner ? secondStepStatus(owner.id) : { active: false, backupCodesLeft: 0 }} owner={owner} shop={owner && shopEnabled() ? { accounts: accountsEnabled() && owner.role === "owner" ? { customers: listCustomers(), levels: listLevels() } : null, priceList: priceListSummary(), stock: getStockBoard(), settings: owner.role === "owner" ? getStoreSettings() : null, collections: catalog!.categories.map(({ slug, name }) => ({ slug, name })), sheetUndo: productSheetUndo() } : null} inquiryPage={owner ? queryInquiries() : null} products={catalog?.products.map((product) => ({id:product.id,name:product.name,category:product.categoryName,categorySlug:product.category,published:visibility[product.id] !== false})) || []} emailConfigured={notificationsConfigured()} />
  </main>;
}
