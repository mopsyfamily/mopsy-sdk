// Quotes a 0.1 HYPE buy of a MOPSY token and prints the transaction that would execute it. Sends nothing.
//   node examples/quote.ts 0x9e4a395653EA274B83A8b438Cc0aa222B0aC55F7
import { createPublicClient, formatEther, http, isAddress, parseEther } from "viem";
import { curveBuy, elysium, getLaunchByToken, minOut, poolBuyNative, quoteBuy } from "../src/index.ts";

const token = process.argv[2] ?? "0x9e4a395653EA274B83A8b438Cc0aa222B0aC55F7";
if (!isAddress(token)) throw new Error("usage: node examples/quote.ts <token address>");
const client = createPublicClient({ chain: elysium, transport: http() });

const launch = await getLaunchByToken(client, token);
if (!launch) throw new Error(`${token} is not a MOPSY launch`);
const amountIn = parseEther("0.1");
const q = await quoteBuy(client, launch, amountIn);
const deadline = (await client.getBlock()).timestamp + 600n;
const floor = minOut(q.amountOut, 100); // 1% slippage
const tx = q.venue === "curve"
  ? curveBuy({ token, amountIn, minOut: floor, deadline })
  : poolBuyNative(launch, { amountIn, minOut: floor, deadline });

console.log(`0.1 HYPE buys ${formatEther(q.amountOut)} tokens on the ${q.venue}${q.graduates ? " (and graduates it)" : ""}`);
console.log({ to: tx.to, value: formatEther(tx.value), data: `${tx.data.slice(0, 74)}… (${(tx.data.length - 2) / 2} bytes)` });
