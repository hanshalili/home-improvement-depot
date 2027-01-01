import startingPriceList from "../data/starting-price-list";
import { closeDatabases, getDatabase } from "../lib/server/db";
import { currentPriceListCsv, parseCsv, savePriceList } from "../lib/server/price-list";
import { shopMode } from "../lib/server/shop";

/** Fills every blank price with a made-up one marked as a sample, for trying the checkout. Customers never see samples. */
const START: Record<string, number> = { cabinets: 189, countertops: 420, fixtures: 149, flooring: 79, hardware: 6, "outdoor-living": 899 };
function main() {
  if (shopMode() !== "preview") throw new Error("Sample prices only go in the preview on this computer. Nothing was changed.");
  const owner = getDatabase().prepare("SELECT id FROM owners LIMIT 1").get() as { id: string } | undefined;
  if (!owner) throw new Error("Set up the preview's dashboard sign-in first: npm run setup:admin");
  const [head, ...rows] = parseCsv(currentPriceListCsv() || startingPriceList);
  const column = (name: string) => head.indexOf(name);
  let filled = 0;
  for (const row of rows) {
    while (row.length < head.length) row.push("");
    if (row[column("price")]) continue;
    const start = Object.entries(START).find(([category]) => row[column("product")].startsWith(`${category}-`))?.[1] ?? 99;
    row[column("price")] = (start + (filled++ % 12) * Math.ceil(start / 20) + 0.99).toFixed(2);
    row[column("stock")] ||= "in stock";
    row[column("sample")] = "yes";
  }
  savePriceList([head, ...rows].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n"), owner.id);
  console.log(`Added ${filled} sample prices to this preview only.`);
}
try { main(); } catch (error) { console.error(error instanceof Error ? error.message : "Nothing was changed."); process.exitCode = 1; } finally { closeDatabases(); }
