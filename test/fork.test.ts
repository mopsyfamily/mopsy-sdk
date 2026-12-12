// End to end on a local Anvil fork of Elysium mainnet: launches, trades, a token lock and its release, all built by
// the SDK and sent from Anvil's public test account. Nothing reaches mainnet. Run with ANVIL_RPC_URL set, e.g.
//   anvil --fork-url https://rpc.elysium.kinetiq.xyz --fork-block-number 20126195 --chain-id 99901 --block-time 1
//   ANVIL_RPC_URL=http://127.0.0.1:8545 npm run test:fork
// The fork is pinned to a block one hour after a bonding-reference update, so bonding launches are open whatever the
// reference's state on mainnet today. test/reference.test.ts checks the live reference separately.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestClient, createWalletClient, http, parseEther, parseEventLogs, publicActions, zeroAddress, type Address, type Hex } from "viem";
import {
  MOPSY,
  WHYPE,
  bonding,
  buildLaunch,
  buildLaunchBonding,
  checkLaunchParams,
  curveBuy,
  elysium,
  erc20Abi,
  fairLaunchFactoryAbi,
  getBondingProgress,
  getLaunchByToken,
  getLaunchMetadata,
  getLocks,
  minOut,
  poolBuyNative,
  quoteBuy,
  refBounds,
  releaseLock,
  startTickFor,
  type LaunchParams,
  type TxRequest,
} from "../src/index.ts";

const url = process.env.ANVIL_RPC_URL;
const FORK_BLOCK = 20_126_195n; // 2026-12-08 14:42:19 UTC; the reference was set at 13:42:19 and holds for 7 days
const creator: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; // Anvil's first default account (public test key)
// A fork fetches mainnet state on first touch: allow slow first calls.
const client = url ? createTestClient({ chain: elysium, mode: "anvil", transport: http(url, { timeout: 120_000 }) }).extend(publicActions) : undefined;
const wallet = url ? createWalletClient({ chain: elysium, account: creator, transport: http(url, { timeout: 120_000 }) }) : undefined;

async function send(t: TxRequest) {
  const hash = await wallet!.sendTransaction({ ...t, account: creator, chain: elysium });
  const receipt = await client!.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success");
  return receipt;
}

const launched = (logs: { address: Address; data: Hex; topics: [Hex, ...Hex[]] | [] }[]) =>
  parseEventLogs({ abi: fairLaunchFactoryAbi, eventName: "Launched", logs })[0].args;

const base = (symbol: string): LaunchParams => ({
  name: `SDK fork test ${symbol}`,
  symbol,
  totalSupply: bonding.BONDING_SUPPLY,
  quote: WHYPE,
  startTick: 0,
  buyFeeBps: 100,
  sellFeeBps: 300,
  rewardBps: 5_000,
  feeRecipient: creator,
  shareRecipient: zeroAddress,
  shareBps: 0,
  shareKind: 0,
  shareSocialId: 0n,
  lockBps: 10_000,
  lockDuration: 90 * 86_400,
  minTokensOut: 0n,
});

test("the fork is pinned to the reference block", { skip: !url && "ANVIL_RPC_URL not set" }, async () => {
  const info = (await client!.request({ method: "anvil_nodeInfo" } as never)) as { forkConfig?: { forkBlockNumber?: number } };
  assert.equal(BigInt(info.forkConfig?.forkBlockNumber ?? 0), FORK_BLOCK, `start Anvil with --fork-block-number ${FORK_BLOCK}`);
});

// Runs before the Direct test, which moves the fork's clock 90 days on.
test("bonding launch, then a curve buy that moves the progress", { skip: !url && "ANVIL_RPC_URL not set" }, async () => {
  // On Elysium mainnet Anvil's public test accounts carry EIP-7702 delegations: clear them on the fork.
  await client!.setCode({ address: creator, bytecode: "0x" });
  await client!.setBalance({ address: creator, value: parseEther("100") });
  const [ref, updatedAt, maxAge] = await Promise.all([
    client!.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "refStartMcap" }),
    client!.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "refUpdatedAt" }),
    client!.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "REF_MAX_AGE" }),
  ]);
  const now = (await client!.getBlock()).timestamp;
  assert.ok(now <= BigInt(updatedAt) + maxAge, `the bonding reference is stale at this block: fork from block ${FORK_BLOCK}`);
  const p = { ...base("SDKB"), lockBps: 0, lockDuration: 0 };
  assert.deepEqual(checkLaunchParams(p, "bonding"), []);
  const { token } = launched((await send(buildLaunchBonding(p, refBounds(ref)))).logs);
  const launch = (await getLaunchByToken(client!, token))!;
  assert.equal(launch.mode, "bonding");
  assert.equal((await getBondingProgress(client!, token)).progress, 0);

  const q = await quoteBuy(client!, launch, parseEther("1"));
  assert.equal(q.venue, "curve");
  await send(curveBuy({ token, amountIn: parseEther("1"), minOut: q.amountOut, deadline: now + 600n }));
  const progress = await getBondingProgress(client!, token);
  assert.ok(progress.progress > 0 && progress.progress < 1);
  assert.equal(await client!.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [creator] }), q.amountOut);
});

test("Direct launch with a 90-day lock of the whole creator buy: locked, then unlocked and released", { skip: !url && "ANVIL_RPC_URL not set" }, async () => {
  // On Elysium mainnet Anvil's public test accounts carry EIP-7702 delegations: clear them on the fork.
  await client!.setCode({ address: creator, bytecode: "0x" });
  await client!.setBalance({ address: creator, value: parseEther("100") });
  const p = { ...base("SDKD"), startTick: startTickFor(50, 1e9, 18)! };
  const value = parseEther("0.1");
  assert.deepEqual(checkLaunchParams(p, "direct", value), []);
  const receipt = await send(buildLaunch(p, { value, metadata: { website: "https://mopsy.family/", extra: [] } }));
  const { token, id } = launched(receipt.logs);

  const launch = (await getLaunchByToken(client!, token))!;
  assert.equal(launch.id, id);
  assert.equal(launch.mode, "direct");
  assert.ok(launch.lockedTokens > 0n);
  assert.equal((await getLaunchMetadata(client!, launch)).links?.website, "https://mopsy.family/");

  let [lock] = await getLocks(client!, creator);
  assert.equal(lock.scheduleId, launch.lockScheduleId);
  assert.equal(lock.status, "locked");
  assert.equal(lock.releasable, 0n);
  assert.equal(lock.cliff, lock.end, "nothing before expiry, everything at it");

  // Trade in the new pool with an SDK-built router transaction.
  const q = await quoteBuy(client!, launch, parseEther("0.2"));
  const before = await client!.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [creator] });
  const now = (await client!.getBlock()).timestamp;
  await send(poolBuyNative(launch, { amountIn: parseEther("0.2"), minOut: minOut(q.amountOut, 50), deadline: now + 600n }));
  const after = await client!.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [creator] });
  assert.equal(after - before, q.amountOut);

  await client!.increaseTime({ seconds: 90 * 86_400 });
  await client!.mine({ blocks: 1 });
  [lock] = await getLocks(client!, creator);
  assert.equal(lock.status, "releasable");
  assert.equal(lock.releasable, launch.lockedTokens);
  await send(releaseLock(lock.scheduleId));
  [lock] = await getLocks(client!, creator);
  assert.equal(lock.status, "released");
});
