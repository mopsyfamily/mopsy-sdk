// Read-only tests against Elysium mainnet through the public RPC. Nothing is sent: transactions are simulated with
// eth_call from an address whose HYPE balance is overridden for the call. Set ELYSIUM_RPC_URL to use another node.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublicClient, decodeFunctionResult, http, parseEther, type Address } from "viem";
import {
  HIDDEN_LAUNCHES,
  TOKEN_LOCKER,
  TOKEN_LOCKER_IMPLEMENTATION,
  tokenLockAbi,
  tokenLockerAbi,
  WHYPE,
  bonding,
  bondingCurveAbi,
  curveBuy,
  elysium,
  getBondingProgress,
  getLaunch,
  getLaunchByToken,
  getLaunchCount,
  getLaunchMetadata,
  getLocks,
  getPoolPrice,
  getSale,
  listLaunches,
  poolBuyNative,
  quoteBuy,
  quoteSell,
  venueOf,
} from "../src/index.ts";

const client = createPublicClient({ chain: elysium, transport: http(process.env.ELYSIUM_RPC_URL, { retryCount: 5 }) });
const TIDE: Address = "0x896F6351482b63c566e252bddae846A49DAbC03C"; // launch 0, bonding
const QAD: Address = "0x9e4a395653EA274B83A8b438Cc0aa222B0aC55F7"; // launch 1, Direct
const sim: Address = "0x00000000000000000000000000000000000B0b01";
const richSim = [{ address: sim, balance: parseEther("100") }];

test("launch registry: ids, modes, and non-launches", async () => {
  assert.ok((await getLaunchCount(client)) >= 2n);
  const tide = await getLaunch(client, 0n);
  assert.equal(tide.token, TIDE);
  assert.equal(tide.mode, "bonding");
  const qad = await getLaunchByToken(client, QAD);
  assert.equal(qad?.id, 1n);
  assert.equal(qad?.mode, "direct");
  assert.equal(qad?.pureFair, true);
  assert.equal(await getLaunchByToken(client, WHYPE), undefined);
});

test("discovery skips the hidden test launches unless asked", async () => {
  const all = await listLaunches(client, { includeHidden: true });
  const shown = await listLaunches(client);
  assert.equal(all.length, Number(await getLaunchCount(client)));
  assert.equal(shown.length, all.length - HIDDEN_LAUNCHES.length);
  const qad = all.find((l) => l.token === QAD)!;
  assert.equal(qad.symbol, "QAD");
  assert.equal(all[0].id, BigInt(all.length - 1), "newest first");
});

test("the SDK's curve math quotes exactly what BondingCurve.quoteBuy and quoteSell return", async () => {
  const sale = await getSale(client, TIDE);
  if (sale.state !== bonding.TRADING) return; // graduated since: covered by the pool tests
  for (const amount of [10n ** 15n, parseEther("0.37"), parseEther("2")]) {
    const local = bonding.quoteBuy(sale, amount);
    const [out, spent] = await client.readContract({ address: "0x82Dfaf0230C7519cC3E956A77B1E43a252F35Af6", abi: bondingCurveAbi, functionName: "quoteBuy", args: [TIDE, amount] });
    assert.equal(local.out, out);
    assert.equal(local.spent, spent);
  }
  // A sell can return at most what buyers put in: size it from the tokens the curve has sold.
  const sold = sale.curve.t0 - sale.t;
  if (sold > 1n) {
    const sellLocal = bonding.quoteSell(sale, sold / 2n);
    const sellChain = await client.readContract({ address: "0x82Dfaf0230C7519cC3E956A77B1E43a252F35Af6", abi: bondingCurveAbi, functionName: "quoteSell", args: [TIDE, sold / 2n] });
    assert.equal(sellLocal, sellChain);
  }
  assert.throws(() => bonding.quoteSell(sale, sold + 1n), /sell too large/);
});

test("bonding progress", async () => {
  const p = await getBondingProgress(client, TIDE);
  assert.ok(p.progress >= 0 && p.progress <= 1);
  assert.ok(p.supplySold >= 0 && p.supplySold < 0.81);
  assert.ok(p.price > 0);
});

test("a curve buy built by the SDK executes as quoted (simulated)", async () => {
  const launch = await getLaunch(client, 0n);
  if ((await venueOf(client, launch)) !== "curve") return;
  const amountIn = parseEther("0.05");
  const q = await quoteBuy(client, launch, amountIn);
  const t = curveBuy({ token: TIDE, amountIn, minOut: q.amountOut, deadline: 2n ** 40n });
  const { data } = await client.call({ account: sim, ...t, stateOverride: richSim });
  const out = decodeFunctionResult({ abi: bondingCurveAbi, functionName: "buy", data: data! });
  assert.equal(out, q.amountOut);
  await assert.rejects(client.call({ account: sim, ...curveBuy({ token: TIDE, amountIn, minOut: q.amountOut + 1n, deadline: 2n ** 40n }), stateOverride: richSim }));
});

test("a pool buy built by the SDK fills at the quoter's price and not above it (simulated)", async () => {
  const launch = (await getLaunchByToken(client, QAD))!;
  assert.ok((await getPoolPrice(client, launch)) > 0);
  const amountIn = parseEther("0.05");
  const q = await quoteBuy(client, launch, amountIn);
  assert.equal(q.venue, "pool");
  assert.ok(q.amountOut > 0n);
  await client.call({ account: sim, ...poolBuyNative(launch, { amountIn, minOut: q.amountOut, deadline: 2n ** 40n }), stateOverride: richSim });
  await assert.rejects(
    client.call({ account: sim, ...poolBuyNative(launch, { amountIn, minOut: q.amountOut + 1n, deadline: 2n ** 40n }), stateOverride: richSim }),
  );
  // Sells are bounded by the WHYPE real buyers left in the pool (a single-sided launch position): quote a small one.
  const sellAmount = launch.initialBuyTokens / 100n;
  const s = await quoteSell(client, launch, sellAmount);
  const back = await quoteBuy(client, launch, s.amountOut);
  assert.ok(s.amountOut > 0n && back.amountOut < sellAmount, "a round trip loses the fees");
});

test("launch metadata comes from the launch transaction", async () => {
  const m = await getLaunchMetadata(client, { id: 1n });
  const receipt = await client.getTransactionReceipt({ hash: m.txHash });
  assert.equal(receipt.status, "success");
  assert.equal(receipt.to?.toLowerCase(), "0xfb8de533f6cc442803ff9c37187fc03cb15e07ff");
});

test("locks: every launch lock is found for its creator", async () => {
  const launches = await listLaunches(client, { includeHidden: true });
  const locked = launches.filter((l) => l.lockedTokens > 0n);
  for (const l of locked) {
    const locks = await getLocks(client, l.creator);
    const lock = locks.find((x) => x.scheduleId === l.lockScheduleId);
    assert.ok(lock, `lock ${l.lockScheduleId} of launch ${l.id}`);
    assert.equal(lock.total, l.lockedTokens);
    assert.equal(lock.end, l.lockUntil);
  }
  assert.deepEqual(await getLocks(client, sim), []);
});

test("token locker: the deployed locker and its implementation are wired as built", async () => {
  const read = (address: Address, abi: typeof tokenLockerAbi | typeof tokenLockAbi, functionName: string) =>
    client.readContract({ address, abi, functionName } as never) as Promise<unknown>;
  assert.equal(await read(TOKEN_LOCKER, tokenLockerAbi, "implementation"), TOKEN_LOCKER_IMPLEMENTATION);
  assert.equal(await read(TOKEN_LOCKER, tokenLockerAbi, "MAX_LOCK"), 1460n * 86_400n);
  assert.equal(await read(TOKEN_LOCKER_IMPLEMENTATION, tokenLockAbi, "locker"), TOKEN_LOCKER);
  assert.equal(await read(TOKEN_LOCKER_IMPLEMENTATION, tokenLockAbi, "token"), "0x0000000000000000000000000000000000000001");
});
