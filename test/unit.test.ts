// Offline tests: curve math against the contract's own test vector, metadata round trips, launch checks and calldata.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeFunctionData, zeroAddress, type Address } from "viem";
import {
  MOPSY,
  UNISWAP,
  WHYPE,
  bonding,
  buildLaunch,
  buildLaunchBonding,
  checkLaunchParams,
  curveBuy,
  decodeLinks,
  encodeLinks,
  fairLaunchFactoryAbi,
  minOut,
  poolBuyNative,
  poolKey,
  refBounds,
  universalRouterAbi,
  type LaunchParams,
} from "../src/index.ts";

const S = 10n ** 27n;
const creator: Address = "0x1111111111111111111111111111111111111111";
const token: Address = "0x9e4a395653EA274B83A8b438Cc0aa222B0aC55F7";

test("curve math matches BondingCurveMath.t.sol test_vector_matchesTheAppsQuotes to the wei", () => {
  const c = bonding.init(S, 50n * 10n ** 18n);
  assert.equal(c.q0, 53191489361702127659n);
  assert.equal(c.t0, 1063829787234042553191489361n);
  assert.equal(c.tGrad, 260584015189699797681509964n);
  const { out, used } = bonding.buy(c, c.q0, c.t0, 7n * 10n ** 18n);
  assert.equal(out, 123718628490632732415461436n);
  assert.equal(used, 7n * 10n ** 18n);
  const q = c.q0 + used;
  const t = c.t0 - out;
  assert.equal(bonding.sell(c, q, t, out / 2n), 3716081816475886657n);
  const g = bonding.buy(c, q, t, 10n ** 24n);
  assert.equal(g.out, 679527143553710023094517961n);
  assert.equal(g.used, 156961856629714370405n);
  const lp = bonding.graduationLiquidity(c, S, q + g.used);
  assert.equal(lp.lpTokens, 196754227955657244490020603n);
  assert.equal(lp.lpQuote, 163961856629714370405n);
});

test("graduation sells 80.32% of supply and opens the pool at the curve's last price", () => {
  const c = bonding.init(S, 10n ** 20n);
  const sold = Number(((c.t0 - c.tGrad) * 1_000_000n) / S) / 1_000_000;
  assert.ok(Math.abs(sold - 0.8032) < 0.0001, `sold ${sold}`);
});

test("startMcapQuote refuses to price without a valid quote price", () => {
  assert.equal(bonding.startMcapQuote(undefined), undefined);
  assert.equal(bonding.startMcapQuote(0), undefined);
  assert.equal(bonding.startMcapQuote(60), 50n * 10n ** 18n); // $3,000 at $60/HYPE = 50 HYPE
});

test("metadata round trip, and untrusted input is re-validated", () => {
  const links = {
    website: "https://example.com/",
    x: "https://x.com/example",
    telegram: "https://t.me/example",
    extra: [{ label: "Docs", url: "https://docs.example.com/" }],
    description: "A test token.",
  };
  const suffix = encodeLinks(links)!;
  assert.ok(suffix.endsWith("4d4f50535901"));
  assert.deepEqual(decodeLinks(`0xdeadbeef${suffix.slice(2)}`), links);
  const evil = new TextEncoder().encode(JSON.stringify({ v: 1, w: "http://insecure.example", x: "https://evil.example/x" }));
  const hex = Buffer.from(evil).toString("hex") + evil.length.toString(16).padStart(4, "0") + "4d4f50535901";
  assert.equal(decodeLinks(`0x${hex}`), undefined);
  assert.equal(decodeLinks("0x1234"), undefined);
});

const direct: LaunchParams = {
  name: "Example",
  symbol: "EXM",
  totalSupply: S,
  quote: WHYPE,
  startTick: -230_000,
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
};

test("checkLaunchParams mirrors the factory's rules", () => {
  assert.deepEqual(checkLaunchParams(direct, "direct", 10n ** 18n), []);
  assert.deepEqual(checkLaunchParams({ ...direct, startTick: 0 }, "bonding", 10n ** 18n), []);
  assert.match(checkLaunchParams({ ...direct, buyFeeBps: 150 }, "direct").join(), /fees/);
  assert.match(checkLaunchParams(direct, "direct", 0n).join(), /lock needs a launch buy/);
  assert.match(checkLaunchParams({ ...direct, startTick: -230_100 }, "direct", 1n).join(), /multiple of 200/);
  assert.match(checkLaunchParams({ ...direct, totalSupply: S + 1n, startTick: 0 }, "bonding", 1n).join(), /1,000,000,000/);
  assert.match(checkLaunchParams({ ...direct, rewardBps: 5_000, shareBps: 1_000, shareRecipient: token }, "direct", 1n).join(), /100%/);
  assert.match(checkLaunchParams({ ...direct, shareKind: 1, shareBps: 5_000, shareSocialId: 0n }, "direct", 1n).join(), /account id/);
  assert.deepEqual(checkLaunchParams({ ...direct, shareKind: 1, shareBps: 5_000, shareSocialId: 583231n }, "direct", 1n), []);
});

test("buildLaunch encodes FairLaunchFactory.launch with the metadata suffix", () => {
  const t = buildLaunch(direct, { value: 10n ** 17n, metadata: { website: "https://example.com/", extra: [] } });
  assert.equal(t.to, MOPSY.factory);
  assert.equal(t.value, 10n ** 17n);
  const d = decodeFunctionData({ abi: fairLaunchFactoryAbi, data: t.data });
  assert.equal(d.functionName, "launch");
  assert.equal((d.args[0] as LaunchParams).symbol, "EXM");
  assert.equal(decodeLinks(t.data)?.website, "https://example.com/");
  const b = buildLaunchBonding({ ...direct, startTick: 0 }, refBounds(50n * 10n ** 18n, 100));
  const db = decodeFunctionData({ abi: fairLaunchFactoryAbi, data: b.data });
  assert.equal(db.functionName, "launchBonding");
  assert.deepEqual(db.args.slice(1), [495n * 10n ** 17n, 505n * 10n ** 17n]);
});

test("pool key ordering and router calldata", () => {
  const key = poolKey({ token, quote: WHYPE });
  assert.equal(key.currency0, token.toLowerCase() < WHYPE.toLowerCase() ? token : WHYPE);
  assert.equal(key.fee, 10_000);
  assert.equal(key.tickSpacing, 200);
  assert.equal(key.hooks, MOPSY.hook);
  const t = poolBuyNative({ token, quote: WHYPE }, { amountIn: 10n ** 16n, minOut: 1n, deadline: 2_000_000_000n });
  assert.equal(t.to, UNISWAP.universalRouter);
  assert.equal(t.value, 10n ** 16n);
  const d = decodeFunctionData({ abi: universalRouterAbi, data: t.data });
  assert.equal(d.args[0], "0x0b10"); // WRAP_ETH, V4_SWAP
});

test("curve buy pays native HYPE as value by default, WHYPE by amount", () => {
  assert.equal(curveBuy({ token, amountIn: 5n, minOut: 1n, deadline: 1n }).value, 5n);
  assert.equal(curveBuy({ token, amountIn: 5n, minOut: 1n, deadline: 1n, whype: true }).value, 0n);
  assert.equal(minOut(10_000n, 50), 9_950n);
});

// ── Standalone TokenLocker ──

test("locker: vesting math matches TokenLock.vestedAmount", async () => {
  const { lockerVested, lockerClaimable } = await import("../src/index.ts");
  const v = { start: 1_000, cliff: 1_250, end: 2_000, total: 1_000n };
  assert.equal(lockerVested(v, 999), 0n);
  assert.equal(lockerVested(v, 1_249), 0n); // before the cliff
  assert.equal(lockerVested(v, 1_250), 250n); // at the cliff: what accrued since start
  assert.equal(lockerVested(v, 1_500n), 500n);
  assert.equal(lockerVested(v, 2_000), 1_000n);
  assert.equal(lockerVested(v, 9_999), 1_000n);
  const plain = { start: 1_000, cliff: 2_000, end: 2_000, total: 7n };
  assert.equal(lockerVested(plain, 1_999), 0n);
  assert.equal(lockerVested(plain, 2_000), 7n);
  assert.equal(lockerClaimable({ ...v, claimed: 300n }, 1_500), 200n);
});

test("locker: builders approve then lock, on the deployed locker unless told otherwise", async () => {
  const { TOKEN_LOCKER, lockTokens, createVesting, claimLock, claimLockRewards, sweepLock, tokenLockerAbi, tokenLockAbi, erc20Abi } = await import(
    "../src/index.ts"
  );
  assert.equal(TOKEN_LOCKER, "0x4189914ddb43e4C8377742aBF400ff7F2818C321");
  const token: Address = "0x1111111111111111111111111111111111111111";
  const ben: Address = "0x2222222222222222222222222222222222222222";
  const locker: Address = "0x3333333333333333333333333333333333333333";
  const [apDefault, lkDefault] = lockTokens({ token, beneficiary: ben, amount: 5n, unlockTime: 2_000 });
  assert.equal(lkDefault.to, TOKEN_LOCKER);
  assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: apDefault.data }).args, [TOKEN_LOCKER, 5n]);

  const [ap, lk] = lockTokens({ token, beneficiary: ben, amount: 5n, unlockTime: 2_000n }, { locker });
  assert.equal(ap.to, token);
  assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: ap.data }).args, [locker, 5n]);
  assert.equal(lk.to, locker);
  const d = decodeFunctionData({ abi: tokenLockerAbi, data: lk.data });
  assert.equal(d.functionName, "lockTokens");
  assert.deepEqual(d.args, [token, ben, 5n, 2_000]);

  const [, vs] = createVesting({ token, beneficiary: ben, amount: 9n, start: 1, cliff: 2, end: 3 }, { locker });
  const dv = decodeFunctionData({ abi: tokenLockerAbi, data: vs.data });
  assert.equal(dv.functionName, "createVesting");
  assert.deepEqual(dv.args, [token, ben, 9n, 1, 2, 3]);

  const lock: Address = "0x4444444444444444444444444444444444444444";
  assert.equal(decodeFunctionData({ abi: tokenLockAbi, data: claimLock(lock).data }).functionName, "claim");
  assert.equal(decodeFunctionData({ abi: tokenLockAbi, data: claimLockRewards(lock).data }).functionName, "claimRewards");
  const sw = decodeFunctionData({ abi: tokenLockAbi, data: sweepLock(lock, WHYPE).data });
  assert.equal(sw.functionName, "sweep");
  assert.deepEqual(sw.args, [WHYPE]);
  assert.equal(claimLock(lock).to, lock);
});
