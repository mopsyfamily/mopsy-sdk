import { type Address, type Hex, type Log, type PublicClient } from "viem";
import { type Sale } from "./bonding.ts";
import { type TokenLinks } from "./metadata.ts";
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
export declare const getLaunchCount: (client: PublicClient) => Promise<bigint>;
export declare function getLaunch(client: PublicClient, id: bigint): Promise<Launch>;
/** The launch of a token, or undefined if it isn't a MOPSY launch (launchIdOf returns id + 1, 0 for none). */
export declare function getLaunchByToken(client: PublicClient, token: Address): Promise<Launch | undefined>;
export type LaunchSummary = Launch & {
    name: string;
    symbol: string;
    totalSupply: bigint;
};
/**
 * Token discovery: every launch with its name, symbol and supply, newest first, in a few multicalls. The internal
 * test launches (HIDDEN_LAUNCHES) are skipped unless `includeHidden`.
 */
export declare function listLaunches(client: PublicClient, opts?: {
    includeHidden?: boolean;
    limit?: number;
}): Promise<LaunchSummary[]>;
/** getLogs over a block range, halving the range whenever the RPC refuses it (result caps, range limits). */
export declare function logsIn<T extends Log>(get: (from: bigint, to: bigint) => Promise<T[]>, from: bigint, to: bigint, depth?: number): Promise<T[]>;
/**
 * The launch's metadata (links, description, image, valuation preset), read from its launch transaction's calldata
 * and re-validated. Undefined when the creator published none.
 */
export declare function getLaunchMetadata(client: PublicClient, launch: Pick<Launch, "id">): Promise<{
    txHash: Hex;
    links?: TokenLinks;
}>;
/** BondingCurve.saleOf(token): the curve, reserves, fees and state of a bonding launch. */
export declare function getSale(client: PublicClient, token: Address): Promise<Sale>;
/** Where a bonding launch stands: progress to graduation (0–1), share of supply sold, curve price (WHYPE per token). */
export declare function getBondingProgress(client: PublicClient, token: Address): Promise<{
    readonly sale: Sale;
    readonly state: "graduated" | "trading" | "pending graduation";
    readonly progress: number;
    readonly supplySold: number;
    readonly price: number;
}>;
/** Live pool price, quote per token (human units), from the PoolManager through StateView. */
export declare function getPoolPrice(client: PublicClient, launch: Pick<Launch, "poolId" | "token" | "quote">): Promise<number>;
/** Where a launch trades right now: on its curve (bonding, before graduation) or in its Uniswap v4 pool. */
export declare function venueOf(client: PublicClient, launch: Pick<Launch, "bonding" | "token">): Promise<"curve" | "pool">;
export type Quote = {
    venue: "curve" | "pool";
    amountOut: bigint;
    fee?: bigint;
    graduates?: boolean;
};
/**
 * Tokens out for `quoteIn` WHYPE (or HYPE). Curve: BondingCurve.quoteBuy, fee included and capped at graduation.
 * Pool: Uniswap's V4Quoter, which runs the real swap through the hook (trading fee and 1% LP fee included).
 */
export declare function quoteBuy(client: PublicClient, launch: Launch, quoteIn: bigint): Promise<Quote>;
/** WHYPE (or HYPE) out for selling `tokensIn`, after every fee. */
export declare function quoteSell(client: PublicClient, launch: Launch, tokensIn: bigint): Promise<Quote>;
/** The smallest acceptable output for a quote and a slippage tolerance in basis points. */
export declare const minOut: (amountOut: bigint, slippageBps: number) => bigint;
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
export declare function getLocks(client: PublicClient, beneficiary: Address, now?: bigint): Promise<Lock[]>;
/** Holder rewards a wallet can claim from a launch token now (in the quote asset, WHYPE). */
export declare const getClaimableRewards: (client: PublicClient, token: Address, holder: Address) => Promise<bigint>;
