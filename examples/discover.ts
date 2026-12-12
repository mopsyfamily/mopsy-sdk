// Lists MOPSY launches with their mode, fees, and bonding progress or pool price. Read-only.
//   node examples/discover.ts            (Node 22.18+ runs TypeScript directly)
import { createPublicClient, http } from "viem";
import { elysium, getBondingProgress, getPoolPrice, listLaunches, tokenUrl, venueOf } from "../src/index.ts";

const client = createPublicClient({ chain: elysium, transport: http() });
const launches = await listLaunches(client, { includeHidden: process.argv.includes("--all") });
if (!launches.length) console.log("No public launches yet. Run with --all to include the internal test launches.");

for (const l of launches) {
  const venue = await venueOf(client, l);
  const where =
    venue === "curve"
      ? `curve, ${((await getBondingProgress(client, l.token)).progress * 100).toFixed(2)}% to graduation`
      : `pool, ${(await getPoolPrice(client, l)).toExponential(4)} WHYPE per token`;
  console.log(`#${l.id} ${l.symbol} (${l.mode}) fees ${l.buyFeeBps / 100}% buy / ${l.sellFeeBps / 100}% sell, ${where}`);
  console.log(`   ${tokenUrl(l.token)}`);
}
