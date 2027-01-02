import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { configureOwner } from "../lib/server/setup";
import { saveInquiry } from "../lib/server/inquiries";
import { readSourceCatalog } from "../lib/server/catalog";
import { priceListCells, savePriceList, writePriceList } from "../lib/server/price-list";
import startingPriceList from "../data/starting-price-list";
import { closeDatabases, getDatabase } from "../lib/server/db";

function main() {
  configureOwner();
  const catalog = readSourceCatalog();
  const productIds = catalog.products.slice(0, 1).map((product) => product.id);
  const createdAt = Date.now() - 1_000_000;
  const oldest = saveInquiry({ name: "Oldest Pagination Regression", email: "oldest@example.test", message: "Synthetic unresolved project older than three hundred later requests.", type: "quote", productIds, consent: true }, randomUUID());
  const db = getDatabase();
  let mobileRecovery: { id: string; reference: string; name: string } | undefined;
  db.prepare("UPDATE inquiries SET created_at=? WHERE id=?").run(createdAt, oldest.id);
  for (let index = 0; index < 320; index++) {
    const name = index === 0 ? "Mobile Notification Recovery" : `Synthetic Pagination Project ${index + 1}`;
    const item = saveInquiry({ name, email: `project-${index + 1}@example.test`, message: "Synthetic isolated browser test fixture; no notification delivery is configured.", type: index % 10 === 0 ? "appointment" : "quote", productIds: [], consent: true }, randomUUID());
    db.prepare("UPDATE inquiries SET created_at=?,status=? WHERE id=?").run(createdAt + index + 1, index === 0 ? "new" : "completed", item.id);
    if (index === 0) mobileRecovery = { id: item.id, reference: item.reference, name };
  }
  const notification = db.prepare("SELECT id FROM notification_outbox WHERE inquiry_id=?").get(oldest.id) as { id: string };
  db.prepare("UPDATE notification_outbox SET state='failed',attempts=5,next_attempt_at=0,last_error='Synthetic exhausted notification for browser retry verification.' WHERE id=?").run(notification.id);
  db.prepare("UPDATE notification_outbox SET state='failed',attempts=5,next_attempt_at=0,last_error='Synthetic exhausted notification for mobile retry verification.' WHERE inquiry_id=?").run(mobileRecovery!.id);
  // Made-up sizes, prices and stock, so the tests cover a full shop whatever the store has supplied.
  // Two cabinet colors share their codes, as the store's own price list does.
  const shared = ["oak", "green"].flatMap((color) => ['B36,"Base Cabinet 36""",Base,36,,34.5,24', 'W2730,"Wall Cabinet 27"" x 30""",Wall,27,,30,12'].map((row) => `cabinets-slim-shaker-${color},${row},,,,,,`));
  const list = readFileSync("tests/fixtures/price-list.csv", "utf8").replace(/^cabinets-slim-shaker-(oak|green),.*\n/gm, "") + shared.join("\n") + "\n";
  // The countertops keep the sizes, prices and deals of the store's own list.
  const isTop = ({ product }: { product: string }) => product.startsWith("countertops-");
  const rows = [...priceListCells(list).filter((row) => !isTop(row)), ...priceListCells(startingPriceList).filter(isTop)];
  savePriceList(writePriceList(rows), (db.prepare("SELECT id FROM owners LIMIT 1").get() as { id: string }).id);
  if (!process.env.E2E_FIXTURE_PATH) throw new Error("E2E_FIXTURE_PATH is required.");
  const oldestFixture = { id: oldest.id, reference: oldest.reference, name: "Oldest Pagination Regression", notificationId: notification.id };
  writeFileSync(process.env.E2E_FIXTURE_PATH, JSON.stringify({ oldest: oldestFixture, notifications: { desktop: oldestFixture, mobile: mobileRecovery }, seeded: 321 }), { mode: 0o600 });
  console.log("Prepared isolated browser database with 321 synthetic inquiries and a notification recovery fixture.");
  closeDatabases();
}

try { main(); } catch (error) { closeDatabases(); console.error(error instanceof Error ? error.message : "Browser fixture setup failed."); process.exitCode = 1; }
