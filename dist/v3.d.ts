import { type Address } from "viem";
import { type LaunchMode, type LaunchParams } from "./launch.ts";
import { type TokenLinks } from "./metadata.ts";
import { type PathKey } from "./pool.ts";
import { type TxRequest } from "./tx.ts";
export type V3Opts = {
    factory?: Address;
    curve?: Address;
    hook?: Address;
};
/** FairLaunchFactoryV3.LaunchParams: V2's, plus the creator buy in MOPSY (pulled with transferFrom, so approve first). */
export type LaunchParamsV3 = LaunchParams & {
    buyAmount: bigint;
};
/** FairLaunchFactoryV3.BONDING_START_MCAP: every V3 bonding launch opens at 10M MOPSY (graduates at 50/3 of it). */
export declare const BONDING_START_MCAP_V3: bigint;
/** Direct launch presets: opening market cap in MOPSY (or any custom value through `startTickFor(mcap, supply, 18)`). */
export declare const MOPSY_PRESETS: readonly [10000000, 30000000, 100000000];
/** Each preset with the startTick it signs for `supply` tokens (whole tokens, not wei). */
export declare const mopsyPresetTicks: (supply: number) => {
    mcap: 10000000 | 30000000 | 100000000;
    startTick: number | undefined;
}[];
/** checkLaunchParams for V3: quote must be MOPSY in both modes, and a lock needs a creator buy (`buyAmount`). */
export declare function checkLaunchParamsV3(p: LaunchParamsV3, mode: LaunchMode): string[];
/**
 * Transactions for a V3 launch, in order: the MOPSY approval for the creator buy (only when buyAmount > 0), then
 * `launch` (Direct) or `launchBonding` (Bonding, no start bounds: the start is the fixed 10M MOPSY). No native value.
 */
export declare function buildLaunchV3(p: LaunchParamsV3, mode: LaunchMode, opts?: V3Opts & {
    metadata?: TokenLinks;
}): TxRequest[];
/** Buy on the V3 curve with MOPSY (approve the curve for MOPSY first). Not callable inside a v4 unlock: buy MOPSY first. */
export declare function curveBuyV3(a: {
    token: Address;
    amountIn: bigint;
    minOut: bigint;
    deadline: bigint;
}, o?: V3Opts): TxRequest;
/** Sell on the V3 curve for MOPSY (approve the curve for the token first). */
export declare function curveSellV3(a: {
    token: Address;
    tokensIn: bigint;
    minOut: bigint;
    deadline: bigint;
}, o?: V3Opts): TxRequest;
/** The live MOPSY/WHYPE pool (V2 hook, MOPSY is currency0): every HYPE route into V3 passes through it. */
export declare const mopsyWhypePoolKey: () => {
    readonly currency0: `0x${string}`;
    readonly currency1: `0x${string}`;
    readonly fee: 10000;
    readonly tickSpacing: 200;
    readonly hooks: `0x${string}`;
};
/** A V3 launch's TOKEN/MOPSY pool key (after graduation, or a Direct launch). */
export declare const poolKeyV3: (token: Address, o?: V3Opts) => {
    readonly currency0: `0x${string}`;
    readonly currency1: `0x${string}`;
    readonly fee: 10000;
    readonly tickSpacing: 200;
    readonly hooks: `0x${string}`;
};
/**
 * Universal Router v4 path keys for HYPE ↔ MOPSY ↔ TOKEN, read from the input end. "buy": WHYPE → MOPSY → TOKEN;
 * "sell": TOKEN → MOPSY → WHYPE. Both pools charge their fees (about 4%+ to buy, 5%+ to sell). Pools only: a
 * launch still on its curve can't be reached this way.
 */
export declare function mopsyRoute(token: Address, side: "buy" | "sell", o?: V3Opts): {
    currencyIn: Address;
    path: PathKey[];
};
/**
 * Exact-in route swap through the Universal Router: "buy" spends WHYPE (or native HYPE with `native: true`, sent as
 * value) for TOKEN, "sell" spends TOKEN for WHYPE. `minOut` protects the whole route. Without `native`, needs the
 * routerApprovals for the input currency.
 */
export declare function routeSwapExactIn(token: Address, a: {
    side: "buy" | "sell";
    amountIn: bigint;
    minOut: bigint;
    deadline: bigint;
    native?: boolean;
}, o?: V3Opts): TxRequest;
/**
 * Sell TOKEN → MOPSY → WHYPE for native HYPE, exact-out: the seller receives exactly `hypeOut` HYPE and sells at most
 * `maxIn` tokens. Take `hypeOut` from the V4 Quoter's `quoteExactInput` on mopsyRoute(token, "sell") for the tokens on
 * offer, minus slippage, and `maxIn` as those tokens. No value; needs the routerApprovals for the token.
 */
export declare function routeSellForHype(token: Address, a: {
    hypeOut: bigint;
    maxIn: bigint;
    deadline: bigint;
}, o?: V3Opts): TxRequest;
