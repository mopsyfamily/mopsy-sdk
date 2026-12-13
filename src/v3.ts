import { concat, encodeFunctionData, type Address, type Hex } from "viem";
import { bondingCurveV3Abi, fairLaunchFactoryV3Abi, universalRouterAbi } from "./abi.ts";
import { MOPSY, MOPSY_TOKEN, MOPSY_V3, UNISWAP, WHYPE } from "./chain.ts";
import { checkLaunchParams, type LaunchMode, type LaunchParams } from "./launch.ts";
import { encodeLinks, type TokenLinks } from "./metadata.ts";
import { LP_FEE, TICK_SPACING, exactInPathSwap, nativeSellPathSwap, poolKey, startTickFor, type PathKey } from "./pool.ts";
import { approve, type TxRequest } from "./tx.ts";

// MOPSY V3: TOKEN/MOPSY launches, from a second factory, curve and hook. Every V3 launch is quoted in the official
// MOPSY token, and every amount here is in MOPSY wei (18 decimals). USD values are only ever estimates.
// NOT DEPLOYED: MOPSY_V3 holds no address yet, so these functions throw unless given addresses explicitly.

export type V3Opts = { factory?: Address; curve?: Address; hook?: Address };

function v3(kind: "factory" | "bondingCurve" | "hook", given?: Address): Address {
  const a = given ?? MOPSY_V3[kind];
  if (!a) throw new Error(`MOPSY V3 is not deployed: no ${kind} address (pass it explicitly)`);
  return a;
}

/** FairLaunchFactoryV3.LaunchParams: V2's, plus the creator buy in MOPSY (pulled with transferFrom, so approve first). */
export type LaunchParamsV3 = LaunchParams & { buyAmount: bigint };

/** FairLaunchFactoryV3.BONDING_START_MCAP: every V3 bonding launch opens at 10M MOPSY (graduates at 50/3 of it). */
export const BONDING_START_MCAP_V3 = 10_000_000n * 10n ** 18n;

/** Direct launch presets: opening market cap in MOPSY (or any custom value through `startTickFor(mcap, supply, 18)`). */
export const MOPSY_PRESETS = [10_000_000, 30_000_000, 100_000_000] as const;

/** Each preset with the startTick it signs for `supply` tokens (whole tokens, not wei). */
export const mopsyPresetTicks = (supply: number) => MOPSY_PRESETS.map((mcap) => ({ mcap, startTick: startTickFor(mcap, supply, 18) }));

/** checkLaunchParams for V3: quote must be MOPSY in both modes, and a lock needs a creator buy (`buyAmount`). */
export function checkLaunchParamsV3(p: LaunchParamsV3, mode: LaunchMode): string[] {
  const e = checkLaunchParams(p, mode, p.buyAmount, { address: MOPSY_TOKEN, symbol: "MOPSY" });
  if (mode === "direct" && p.quote.toLowerCase() !== MOPSY_TOKEN.toLowerCase()) e.push("a V3 launch is quoted in MOPSY");
  if (p.buyAmount < 0n) e.push("buyAmount must not be negative");
  return e;
}

/**
 * Transactions for a V3 launch, in order: the MOPSY approval for the creator buy (only when buyAmount > 0), then
 * `launch` (Direct) or `launchBonding` (Bonding, no start bounds: the start is the fixed 10M MOPSY). No native value.
 */
export function buildLaunchV3(p: LaunchParamsV3, mode: LaunchMode, opts: V3Opts & { metadata?: TokenLinks } = {}): TxRequest[] {
  const factory = v3("factory", opts.factory);
  const call = encodeFunctionData({ abi: fairLaunchFactoryV3Abi, functionName: mode === "direct" ? "launch" : "launchBonding", args: [p] });
  const suffix = opts.metadata ? encodeLinks(opts.metadata) : undefined;
  const launch: TxRequest = { to: factory, data: suffix ? concat([call, suffix]) : call, value: 0n };
  return p.buyAmount > 0n ? [approve(MOPSY_TOKEN, factory, p.buyAmount), launch] : [launch];
}

/** Buy on the V3 curve with MOPSY (approve the curve for MOPSY first). Not callable inside a v4 unlock: buy MOPSY first. */
export function curveBuyV3(a: { token: Address; amountIn: bigint; minOut: bigint; deadline: bigint }, o: V3Opts = {}): TxRequest {
  const data = encodeFunctionData({ abi: bondingCurveV3Abi, functionName: "buy", args: [a.token, a.amountIn, a.minOut, a.deadline] });
  return { to: v3("bondingCurve", o.curve), data, value: 0n };
}

/** Sell on the V3 curve for MOPSY (approve the curve for the token first). */
export function curveSellV3(a: { token: Address; tokensIn: bigint; minOut: bigint; deadline: bigint }, o: V3Opts = {}): TxRequest {
  const data = encodeFunctionData({ abi: bondingCurveV3Abi, functionName: "sell", args: [a.token, a.tokensIn, a.minOut, a.deadline] });
  return { to: v3("bondingCurve", o.curve), data, value: 0n };
}

/** The live MOPSY/WHYPE pool (V2 hook, MOPSY is currency0): every HYPE route into V3 passes through it. */
export const mopsyWhypePoolKey = () => poolKey({ token: MOPSY_TOKEN, quote: WHYPE }, MOPSY.hook);

/** A V3 launch's TOKEN/MOPSY pool key (after graduation, or a Direct launch). */
export const poolKeyV3 = (token: Address, o: V3Opts = {}) => poolKey({ token, quote: MOPSY_TOKEN }, v3("hook", o.hook));

/**
 * Universal Router v4 path keys for HYPE ↔ MOPSY ↔ TOKEN, read from the input end. "buy": WHYPE → MOPSY → TOKEN;
 * "sell": TOKEN → MOPSY → WHYPE. Both pools charge their fees (about 4%+ to buy, 5%+ to sell). Pools only: a
 * launch still on its curve can't be reached this way.
 */
export function mopsyRoute(token: Address, side: "buy" | "sell", o: V3Opts = {}): { currencyIn: Address; path: PathKey[] } {
  const hop = (intermediateCurrency: Address, hooks: Address): PathKey => ({ intermediateCurrency, fee: LP_FEE, tickSpacing: TICK_SPACING, hooks, hookData: "0x" });
  const v3Hook = v3("hook", o.hook);
  return side === "buy"
    ? { currencyIn: WHYPE, path: [hop(MOPSY_TOKEN, MOPSY.hook), hop(token, v3Hook)] }
    : { currencyIn: token, path: [hop(MOPSY_TOKEN, v3Hook), hop(WHYPE, MOPSY.hook)] };
}

/**
 * Exact-in route swap through the Universal Router: "buy" spends WHYPE (or native HYPE with `native: true`, sent as
 * value) for TOKEN, "sell" spends TOKEN for WHYPE. `minOut` protects the whole route. Without `native`, needs the
 * routerApprovals for the input currency.
 */
export function routeSwapExactIn(
  token: Address,
  a: { side: "buy" | "sell"; amountIn: bigint; minOut: bigint; deadline: bigint; native?: boolean },
  o: V3Opts = {},
): TxRequest {
  if (a.native && a.side === "sell") throw new Error("native HYPE out is not supported here: use routeSellForHype");
  const native = !!a.native;
  const r = mopsyRoute(token, a.side, o);
  const s = exactInPathSwap(r.currencyIn, r.path, a.amountIn, a.minOut, native);
  const data: Hex = encodeFunctionData({ abi: universalRouterAbi, functionName: "execute", args: [s.commands, s.inputs, a.deadline] });
  return { to: UNISWAP.universalRouter, data, value: native ? a.amountIn : 0n };
}

/**
 * Sell TOKEN → MOPSY → WHYPE for native HYPE, exact-out: the seller receives exactly `hypeOut` HYPE and sells at most
 * `maxIn` tokens. Take `hypeOut` from the V4 Quoter's `quoteExactInput` on mopsyRoute(token, "sell") for the tokens on
 * offer, minus slippage, and `maxIn` as those tokens. No value; needs the routerApprovals for the token.
 */
export function routeSellForHype(token: Address, a: { hypeOut: bigint; maxIn: bigint; deadline: bigint }, o: V3Opts = {}): TxRequest {
  const s = nativeSellPathSwap(token, mopsyRoute(token, "sell", o).path, a.hypeOut, a.maxIn);
  const data: Hex = encodeFunctionData({ abi: universalRouterAbi, functionName: "execute", args: [s.commands, s.inputs, a.deadline] });
  return { to: UNISWAP.universalRouter, data, value: 0n };
}
