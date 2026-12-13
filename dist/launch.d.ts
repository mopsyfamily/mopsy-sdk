import { type Address } from "viem";
import { type TokenLinks } from "./metadata.ts";
/** FairLaunchFactory.launch / launchBonding argument (`LaunchParams`). Amounts in wei, fees in basis points. */
export type LaunchParams = {
    name: string;
    symbol: string;
    totalSupply: bigint;
    quote: Address;
    /** Direct only: the opening tick (quote per token), a multiple of 200. Bonding: 0. See `startTickFor`. */
    startTick: number;
    buyFeeBps: number;
    sellFeeBps: number;
    /** Share of the creator side streamed to holders. */
    rewardBps: number;
    /** The creator wallet: gets whatever the split leaves. */
    feeRecipient: Address;
    /** A second wallet (shareKind 0). Zero address for none or for a social recipient. */
    shareRecipient: Address;
    shareBps: number;
    /** 0 wallet, 1 GitHub, 2 X (numeric account id in shareSocialId). */
    shareKind: number;
    shareSocialId: bigint;
    /** Share of the creator's launch buy (msg.value) locked in the VestingVault, and for how long (seconds). */
    lockBps: number;
    lockDuration: number;
    /** Slippage floor for the launch buy. */
    minTokensOut: bigint;
};
export type LaunchMode = "direct" | "bonding";
/** FairLaunchFactory and FairLaunchHook constants. */
export declare const FEE_TIERS_BPS: readonly [100, 200, 300, 500];
export declare const PROTOCOL_FEE_BPS = 40;
export declare const MIN_SUPPLY: bigint;
export declare const MAX_SUPPLY: bigint;
export declare const MAX_INITIAL_BUY_BPS = 1000;
export declare const MIN_LOCK = 86400;
export declare const MAX_LOCK: number;
export declare const SHARE_WALLET = 0;
export declare const SHARE_GITHUB = 1;
export declare const SHARE_X = 2;
/**
 * The factory's own checks, run before sending, so a bad configuration fails here and not in the wallet. Returns the
 * problems found (empty when valid). The factory stays the authority: also simulate the transaction before sending.
 */
export declare function checkLaunchParams(p: LaunchParams, mode: LaunchMode, value?: bigint, quote?: {
    address: Address;
    symbol: string;
}): string[];
/** Transaction for a Direct launch: `value` is the optional creator buy in native HYPE. */
export declare function buildLaunch(p: LaunchParams, opts?: {
    value?: bigint;
    metadata?: TokenLinks;
}): {
    to: Address;
    data: `0x${string}`;
    value: bigint;
};
/**
 * Transaction for a bonding launch. The factory prices the curve from its reference start market cap
 * (`refStartMcap`, in WHYPE wei) and reverts unless it is within [minStartMcap, maxStartMcap] when the transaction
 * runs, so a reference changed after signing can't reprice the launch. `refBounds` makes the band.
 */
export declare function buildLaunchBonding(p: LaunchParams, bounds: {
    minStartMcap: bigint;
    maxStartMcap: bigint;
}, opts?: {
    value?: bigint;
    metadata?: TokenLinks;
}): {
    to: Address;
    data: `0x${string}`;
    value: bigint;
};
/** A [min, max] band of `toleranceBps` around the current reference start market cap. */
export declare const refBounds: (refStartMcap: bigint, toleranceBps?: number) => {
    minStartMcap: bigint;
    maxStartMcap: bigint;
};
