/** Graduation market cap / start market cap. The USD targets; on chain only their ratio exists. */
export declare const START_MCAP_USD = 3000;
export declare const GRADUATION_MCAP_USD = 50000;
export type Curve = {
    q0: bigint;
    t0: bigint;
    tGrad: bigint;
};
export declare function init(supply: bigint, startMcap: bigint): Curve;
/** Tokens out and quote used for a buy of `quoteIn` at reserves (q, t); capped at graduation. */
export declare function buy(c: Curve, q: bigint, t: bigint, quoteIn: bigint): {
    out: bigint;
    used: bigint;
};
/** Quote out for a sell of `tokensIn` at reserves (q, t). */
export declare function sell(c: Curve, q: bigint, t: bigint, tokensIn: bigint): bigint;
export declare function graduationLiquidity(c: Curve, supply: bigint, q: bigint): {
    lpTokens: bigint;
    lpQuote: bigint;
};
/**
 * The start market cap in quote units (18 decimals) for `usd`, at a validated quote/USD price (mopsy.family
 * requires Hyperliquid and CoinGecko to agree). Undefined without one: a launch must not be priced from a guess.
 */
export declare function startMcapQuote(quoteUsd: number | undefined, usd?: number): bigint | undefined;
/** FairLaunchFactory.BONDING_SUPPLY and REF_MAX_AGE; BondingCurve sale states. */
export declare const BONDING_SUPPLY: bigint;
export declare const REF_MAX_AGE: number;
export declare const TRADING = 1;
export declare const PENDING = 2;
export declare const GRADUATED = 3;
/** BondingCurve.saleOf(token). */
export type Sale = {
    curve: Curve;
    q: bigint;
    t: bigint;
    supply: bigint;
    launchId: bigint;
    poolId: `0x${string}`;
    buyFeeBps: number;
    sellFeeBps: number;
    state: number;
};
/** Quote per token on the curve now (18-decimal quote and token). */
export declare const salePrice: (s: Pick<Sale, "q" | "t">) => number;
/** Live progress to graduation, 0..1: the curve's sellable tokens sold so far (1 = graduates). Not a share of supply. */
export declare function saleProgress(s: Sale): number;
/** Share of the whole supply sold on the curve so far, 0..~0.803 (graduation sells ≈80.3%). */
export declare function supplySold(s: Sale): number;
/** Share of the whole supply the curve sells by graduation: ≈80.3% for every launch (t0 - tGrad over supply). */
export declare const gradSupplyShare: (s: Sale) => number;
/** BondingCurve.quoteBuy: tokens out and quote spent (fee included) for `amountIn` now. Same rounding as the contract. */
export declare function quoteBuy(s: Sale, amountIn: bigint): {
    out: bigint;
    spent: bigint;
    fee: bigint;
    graduates: boolean;
};
/** BondingCurve.quoteSell: quote out after the fee for `tokensIn` now. */
export declare function quoteSell(s: Sale, tokensIn: bigint): bigint;
