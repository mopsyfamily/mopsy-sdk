import { concat, encodeFunctionData, zeroAddress, type Address, type Hex } from "viem";
import { fairLaunchFactoryAbi } from "./abi.ts";
import { BONDING_SUPPLY } from "./bonding.ts";
import { MOPSY, WHYPE } from "./chain.ts";
import { encodeLinks, type TokenLinks } from "./metadata.ts";
import { TICK_SPACING } from "./pool.ts";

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
export const FEE_TIERS_BPS = [100, 200, 300, 500] as const;
export const PROTOCOL_FEE_BPS = 40;
export const MIN_SUPPLY = 10n ** 18n;
export const MAX_SUPPLY = 10n ** 33n;
export const MAX_INITIAL_BUY_BPS = 1_000;
export const MIN_LOCK = 86_400;
export const MAX_LOCK = 4 * 365 * 86_400;
export const SHARE_WALLET = 0;
export const SHARE_GITHUB = 1;
export const SHARE_X = 2;
const BPS = 10_000;

/**
 * The factory's own checks, run before sending, so a bad configuration fails here and not in the wallet. Returns the
 * problems found (empty when valid). The factory stays the authority: also simulate the transaction before sending.
 */
export function checkLaunchParams(p: LaunchParams, mode: LaunchMode, value = 0n, quote: { address: Address; symbol: string } = { address: WHYPE, symbol: "WHYPE" }): string[] {
  const e: string[] = [];
  const isQuote = p.quote.toLowerCase() === quote.address.toLowerCase();
  const isTier = (b: number) => (FEE_TIERS_BPS as readonly number[]).includes(b);
  if (!p.name.trim() || !p.symbol.trim()) e.push("name and symbol are required");
  if (!isTier(p.buyFeeBps) || !isTier(p.sellFeeBps)) e.push("buy and sell fees must each be 100, 200, 300 or 500 bps");
  if (mode === "bonding") {
    if (p.totalSupply !== BONDING_SUPPLY) e.push("a bonding launch has exactly 1,000,000,000 tokens (1e27 wei)");
    if (p.startTick !== 0) e.push("a bonding launch has startTick 0: the curve sets every price");
    if (!isQuote) e.push(`a bonding launch is quoted in ${quote.symbol}`);
  } else {
    if (p.totalSupply < MIN_SUPPLY || p.totalSupply > MAX_SUPPLY) e.push("supply must be between 1 and 1e15 tokens");
    if (!Number.isInteger(p.startTick) || p.startTick % TICK_SPACING !== 0) e.push("startTick must be a multiple of 200");
  }
  if (p.feeRecipient === zeroAddress) e.push("feeRecipient is required");
  if (p.shareKind === SHARE_WALLET) {
    if (p.shareSocialId !== 0n) e.push("shareSocialId must be 0 for a wallet recipient");
    if ((p.shareBps === 0) !== (p.shareRecipient === zeroAddress)) e.push("shareRecipient and shareBps go together");
  } else if (p.shareKind === SHARE_GITHUB || p.shareKind === SHARE_X) {
    if (p.shareSocialId === 0n || p.shareRecipient !== zeroAddress || p.shareBps === 0) {
      e.push("a social recipient needs its account id, shareBps > 0 and no shareRecipient");
    }
    if (!isQuote) e.push(`social recipients are paid in ${quote.symbol}: quote must be ${quote.symbol}`);
  } else {
    e.push("shareKind must be 0 (wallet), 1 (GitHub) or 2 (X)");
  }
  const split = p.rewardBps + p.shareBps;
  if (p.rewardBps < 0 || p.shareBps < 0 || split > BPS || (p.rewardBps !== 0 && p.shareBps !== 0 && split !== BPS)) {
    e.push("the creator side goes to one destination or two that add up to 100%");
  }
  if (p.shareRecipient.toLowerCase() === p.feeRecipient.toLowerCase()) e.push("shareRecipient must differ from feeRecipient");
  if (p.lockBps < 0 || p.lockBps > BPS) e.push("lockBps must be 0–10,000");
  if (p.lockBps !== 0 && (value === 0n || p.lockDuration < MIN_LOCK || p.lockDuration > MAX_LOCK)) {
    e.push("a lock needs a launch buy and a duration of 1 day to 4 years");
  }
  return e;
}

/** Transaction for a Direct launch: `value` is the optional creator buy in native HYPE. */
export function buildLaunch(p: LaunchParams, opts: { value?: bigint; metadata?: TokenLinks } = {}) {
  return launchTx(encodeFunctionData({ abi: fairLaunchFactoryAbi, functionName: "launch", args: [p] }), opts);
}

/**
 * Transaction for a bonding launch. The factory prices the curve from its reference start market cap
 * (`refStartMcap`, in WHYPE wei) and reverts unless it is within [minStartMcap, maxStartMcap] when the transaction
 * runs, so a reference changed after signing can't reprice the launch. `refBounds` makes the band.
 */
export function buildLaunchBonding(
  p: LaunchParams,
  bounds: { minStartMcap: bigint; maxStartMcap: bigint },
  opts: { value?: bigint; metadata?: TokenLinks } = {},
) {
  const data = encodeFunctionData({
    abi: fairLaunchFactoryAbi,
    functionName: "launchBonding",
    args: [p, bounds.minStartMcap, bounds.maxStartMcap],
  });
  return launchTx(data, opts);
}

/** A [min, max] band of `toleranceBps` around the current reference start market cap. */
export const refBounds = (refStartMcap: bigint, toleranceBps = 0) => ({
  minStartMcap: (refStartMcap * BigInt(BPS - toleranceBps)) / BigInt(BPS),
  maxStartMcap: (refStartMcap * BigInt(BPS + toleranceBps)) / BigInt(BPS),
});

function launchTx(data: Hex, opts: { value?: bigint; metadata?: TokenLinks }) {
  const suffix = opts.metadata ? encodeLinks(opts.metadata) : undefined;
  return { to: MOPSY.factory as Address, data: suffix ? concat([data, suffix]) : data, value: opts.value ?? 0n };
}
