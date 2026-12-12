import { getAddress, type Address, type Hex, type Log, type PublicClient } from "viem";
import { bondingCurveAbi, erc20Abi, fairLaunchFactoryAbi, launchTokenAbi, quoterAbi, stateViewAbi, vestingVaultAbi } from "./abi.ts";
import { GRADUATED, TRADING, saleProgress, salePrice, supplySold, type Sale } from "./bonding.ts";
import { DEPLOY_BLOCK, HIDDEN_LAUNCHES, MOPSY, UNISWAP } from "./chain.ts";
import { decodeLinks, type TokenLinks } from "./metadata.ts";
import { poolKey, priceFromSqrt } from "./pool.ts";

/** FairLaunchFactory.getLaunch(id), plus the id and the launch mode. */
export type Launch = {
  id: bigint;
  mode: "direct" | "bonding";
  token: Address;
  creator: Address;
  quote: Address;
  poolId: Hex;
  /** The locked LP position; 0 for a bonding launch until it graduates. */
  positionId: bigint;
  liquidity: bigint;
  liquidityTokens: bigint;
  burnedDust: bigint;
  liquidityBps: number;
  buyFeeBps: number;
  sellFeeBps: number;
  rewardBps: number;
  shareBps: number;
  feeRecipient: Address;
  shareRecipient: Address;
  /** 0 wallet, 1 GitHub, 2 X */
  shareKind: number;
  shareSocialId: bigint;
  launchedAt: bigint;
  pureFair: boolean;
  initialBuyQuote: bigint;
  initialBuyTokens: bigint;
  lockedTokens: bigint;
  lockScheduleId: bigint;
  lockUntil: bigint;
  bonding: boolean;
};

type RawLaunch = Omit<Launch, "id" | "mode">;
const toLaunch = (id: bigint, r: RawLaunch): Launch => ({ id, mode: r.bonding ? "bonding" : "direct", ...r });

export const getLaunchCount = (client: PublicClient) =>
  client.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "launchCount" });

export async function getLaunch(client: PublicClient, id: bigint): Promise<Launch> {
  const r = await client.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "getLaunch", args: [id] });
  return toLaunch(id, r as RawLaunch);
}

/** The launch of a token, or undefined if it isn't a MOPSY launch (launchIdOf returns id + 1, 0 for none). */
export async function getLaunchByToken(client: PublicClient, token: Address): Promise<Launch | undefined> {
  const idPlusOne = await client.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "launchIdOf", args: [token] });
  return idPlusOne === 0n ? undefined : getLaunch(client, idPlusOne - 1n);
}

export type LaunchSummary = Launch & { name: string; symbol: string; totalSupply: bigint };

/**
 * Token discovery: every launch with its name, symbol and supply, newest first, in a few multicalls. The internal
 * test launches (HIDDEN_LAUNCHES) are skipped unless `includeHidden`.
 */
export async function listLaunches(
  client: PublicClient,
  opts: { includeHidden?: boolean; limit?: number } = {},
): Promise<LaunchSummary[]> {
  const count = await getLaunchCount(client);
  const ids = Array.from({ length: Number(count) }, (_, i) => count - 1n - BigInt(i));
  const raws = await client.multicall({
    contracts: ids.map((id) => ({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "getLaunch", args: [id] }) as const),
    allowFailure: false,
  });
  const hidden = new Set(HIDDEN_LAUNCHES.map((a) => a.toLowerCase()));
  let launches = raws.map((r, i) => toLaunch(ids[i], r as RawLaunch));
  if (!opts.includeHidden) launches = launches.filter((l) => !hidden.has(l.token.toLowerCase()));
  if (opts.limit !== undefined) launches = launches.slice(0, opts.limit);
  const meta = await client.multicall({
    contracts: launches.flatMap((l) => [
      { address: l.token, abi: erc20Abi, functionName: "name" },
      { address: l.token, abi: erc20Abi, functionName: "symbol" },
      { address: l.token, abi: erc20Abi, functionName: "totalSupply" },
    ] as const),
    allowFailure: false,
  });
  return launches.map((l, i) => ({
    ...l,
    name: meta[i * 3] as string,
    symbol: meta[i * 3 + 1] as string,
    totalSupply: meta[i * 3 + 2] as bigint,
  }));
}

/** getLogs over a block range, halving the range whenever the RPC refuses it (result caps, range limits). */
export async function logsIn<T extends Log>(get: (from: bigint, to: bigint) => Promise<T[]>, from: bigint, to: bigint, depth = 0): Promise<T[]> {
  try {
    return await get(from, to);
  } catch (e) {
    if (depth > 12 || to - from < 2n) throw e;
    const mid = (from + to) / 2n;
    return [...(await logsIn(get, from, mid, depth + 1)), ...(await logsIn(get, mid + 1n, to, depth + 1))];
  }
}

/**
 * The launch's metadata (links, description, image, valuation preset), read from its launch transaction's calldata
 * and re-validated. Undefined when the creator published none.
 */
export async function getLaunchMetadata(client: PublicClient, launch: Pick<Launch, "id">): Promise<{ txHash: Hex; links?: TokenLinks }> {
  const head = await client.getBlockNumber();
  const logs = await logsIn(
    (fromBlock, toBlock) =>
      client.getContractEvents({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, eventName: "Launched", args: { id: launch.id }, fromBlock, toBlock }),
    DEPLOY_BLOCK,
    head,
  );
  if (!logs.length) throw new Error(`no Launched event for launch ${launch.id}`);
  const txHash = logs[0].transactionHash;
  const tx = await client.getTransaction({ hash: txHash });
  return { txHash, links: decodeLinks(tx.input) };
}

/** BondingCurve.saleOf(token): the curve, reserves, fees and state of a bonding launch. */
export async function getSale(client: PublicClient, token: Address): Promise<Sale> {
  const s = await client.readContract({ address: MOPSY.bondingCurve, abi: bondingCurveAbi, functionName: "saleOf", args: [token] });
  return s as Sale;
}

/** Where a bonding launch stands: progress to graduation (0–1), share of supply sold, curve price (WHYPE per token). */
export async function getBondingProgress(client: PublicClient, token: Address) {
  const sale = await getSale(client, token);
  return {
    sale,
    state: sale.state === TRADING ? "trading" : sale.state === GRADUATED ? "graduated" : "pending graduation",
    progress: saleProgress(sale),
    supplySold: supplySold(sale),
    price: salePrice(sale),
  } as const;
}

/** Live pool price, quote per token (human units), from the PoolManager through StateView. */
export async function getPoolPrice(client: PublicClient, launch: Pick<Launch, "poolId" | "token" | "quote">): Promise<number> {
  const [sqrtPriceX96] = await client.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getSlot0", args: [launch.poolId] });
  if (sqrtPriceX96 === 0n) throw new Error("pool not initialized");
  return priceFromSqrt(sqrtPriceX96, launch.token.toLowerCase() < launch.quote.toLowerCase(), 18);
}

/** Where a launch trades right now: on its curve (bonding, before graduation) or in its Uniswap v4 pool. */
export async function venueOf(client: PublicClient, launch: Pick<Launch, "bonding" | "token">): Promise<"curve" | "pool"> {
  if (!launch.bonding) return "pool";
  const sale = await getSale(client, launch.token);
  return sale.state === GRADUATED ? "pool" : "curve";
}

export type Quote = { venue: "curve" | "pool"; amountOut: bigint; fee?: bigint; graduates?: boolean };

/**
 * Tokens out for `quoteIn` WHYPE (or HYPE). Curve: BondingCurve.quoteBuy, fee included and capped at graduation.
 * Pool: Uniswap's V4Quoter, which runs the real swap through the hook (trading fee and 1% LP fee included).
 */
export async function quoteBuy(client: PublicClient, launch: Launch, quoteIn: bigint): Promise<Quote> {
  if ((await venueOf(client, launch)) === "curve") {
    const [out, spent] = await client.readContract({ address: MOPSY.bondingCurve, abi: bondingCurveAbi, functionName: "quoteBuy", args: [launch.token, quoteIn] });
    const sale = await getSale(client, launch.token);
    return { venue: "curve", amountOut: out, fee: (spent * BigInt(sale.buyFeeBps)) / 10_000n, graduates: sale.t - out === sale.curve.tGrad };
  }
  const key = poolKey(launch);
  const zeroForOne = key.currency0.toLowerCase() === launch.quote.toLowerCase();
  const { result } = await client.simulateContract({
    address: UNISWAP.quoter,
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [{ poolKey: key, zeroForOne, exactAmount: quoteIn, hookData: "0x" }],
  });
  return { venue: "pool", amountOut: result[0] };
}

/** WHYPE (or HYPE) out for selling `tokensIn`, after every fee. */
export async function quoteSell(client: PublicClient, launch: Launch, tokensIn: bigint): Promise<Quote> {
  if ((await venueOf(client, launch)) === "curve") {
    const out = await client.readContract({ address: MOPSY.bondingCurve, abi: bondingCurveAbi, functionName: "quoteSell", args: [launch.token, tokensIn] });
    return { venue: "curve", amountOut: out };
  }
  const key = poolKey(launch);
  const zeroForOne = key.currency0.toLowerCase() === launch.token.toLowerCase();
  const { result } = await client.simulateContract({
    address: UNISWAP.quoter,
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [{ poolKey: key, zeroForOne, exactAmount: tokensIn, hookData: "0x" }],
  });
  return { venue: "pool", amountOut: result[0] };
}

/** The smallest acceptable output for a quote and a slippage tolerance in basis points. */
export const minOut = (amountOut: bigint, slippageBps: number) => (amountOut * BigInt(10_000 - slippageBps)) / 10_000n;

export type Lock = {
  scheduleId: bigint;
  token: Address;
  beneficiary: Address;
  total: bigint;
  released: bigint;
  releasable: bigint;
  start: bigint;
  cliff: bigint;
  end: bigint;
  /** locked: before the cliff; releasable: tokens can be released now; released: nothing left. */
  status: "locked" | "releasable" | "released";
};

/**
 * Token locks paying `beneficiary` (VestingVault schedules: the creator's locked launch buy). Found from the vault's
 * ScheduleCreated events, then read live. `now` (unix seconds) defaults to the latest block's time.
 */
export async function getLocks(client: PublicClient, beneficiary: Address, now?: bigint): Promise<Lock[]> {
  const head = await client.getBlock();
  const at = now ?? head.timestamp;
  const created = await logsIn(
    (fromBlock, toBlock) =>
      client.getContractEvents({ address: MOPSY.vestingVault, abi: vestingVaultAbi, eventName: "ScheduleCreated", args: { beneficiary }, fromBlock, toBlock }),
    DEPLOY_BLOCK,
    head.number,
  );
  if (!created.length) return [];
  const ids = created.map((l) => l.args.id!);
  const reads = await client.multicall({
    contracts: ids.flatMap((id) => [
      { address: MOPSY.vestingVault, abi: vestingVaultAbi, functionName: "getSchedule", args: [id] },
      { address: MOPSY.vestingVault, abi: vestingVaultAbi, functionName: "releasable", args: [id] },
    ] as const),
    allowFailure: false,
  });
  return ids.map((scheduleId, i) => {
    const s = reads[i * 2] as { token: Address; beneficiary: Address; total: bigint; released: bigint; start: bigint; cliff: bigint; end: bigint };
    const releasable = reads[i * 2 + 1] as bigint;
    const status = s.released >= s.total ? "released" : releasable > 0n || at >= s.cliff ? "releasable" : "locked";
    return { scheduleId, ...s, token: getAddress(s.token), releasable, status };
  });
}

/** Holder rewards a wallet can claim from a launch token now (in the quote asset, WHYPE). */
export const getClaimableRewards = (client: PublicClient, token: Address, holder: Address) =>
  client.readContract({ address: token, abi: launchTokenAbi, functionName: "claimable", args: [holder] });
