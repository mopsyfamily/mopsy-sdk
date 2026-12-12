import { type Address } from "viem";
/** Every MOPSY pool: 1% LP fee, tick spacing 200, the MOPSY hook (FairLaunchFactory.LP_FEE and TICK_SPACING). */
export declare const LP_FEE = 10000;
export declare const TICK_SPACING = 200;
export declare function poolKey(l: {
    token: Address;
    quote: Address;
}, hook?: Address): {
    readonly currency0: `0x${string}`;
    readonly currency1: `0x${string}`;
    readonly fee: 10000;
    readonly tickSpacing: 200;
    readonly hooks: `0x${string}`;
};
/** Quote per launch token (human units) from the pool's sqrtPriceX96. Launch tokens always have 18 decimals. */
export declare function priceFromSqrt(sqrtPriceX96: bigint, tokenIs0: boolean, quoteDecimals: number): number;
/** Factory startTick (tick of raw quote-per-token) for a target fully diluted value, rounded to the tick spacing. */
export declare function startTickFor(fdvQuote: number, supply: number, quoteDecimals: number): number | undefined;
/** Fully diluted value that a startTick really opens at (after rounding). */
export declare function fdvAtTick(tick: number, supply: number, quoteDecimals: number): number;
/** Calldata for UniversalRouter.execute: exact-in single swap through a MOPSY pool. */
export declare function exactInSwap(key: ReturnType<typeof poolKey>, zeroForOne: boolean, amountIn: bigint, minOut: bigint): {
    commands: `0x${string}`;
    inputs: `0x${string}`[];
};
/**
 * Buy with native HYPE (pool quote WHYPE); send exactly amountIn as the transaction's value. The router wraps exactly
 * amountIn and settles exactly amountIn from its WHYPE (a different debt leaves a delta, and the swap reverts), then
 * sends the tokens to the buyer. No whole-balance command, so nothing else the router holds can reach the buyer. No
 * approvals.
 */
export declare function nativeBuySwap(key: ReturnType<typeof poolKey>, zeroForOne: boolean, whype: Address, amountIn: bigint, minOut: bigint): {
    commands: `0x${string}`;
    inputs: `0x${string}`[];
};
/**
 * Sell for native HYPE, exact-out: the seller receives exactly `hypeOut` HYPE and sells at most `maxIn` tokens (the
 * slippage limit). The WHYPE out is taken to the router, which unwraps its WHYPE into itself and TRANSFERs exactly
 * `hypeOut`. The router can only unwrap its whole WHYPE balance, so the exact TRANSFER is what keeps anything else the
 * router holds from reaching the seller.
 */
export declare function nativeSellSwap(key: ReturnType<typeof poolKey>, zeroForOne: boolean, whype: Address, hypeOut: bigint, maxIn: bigint): {
    commands: `0x${string}`;
    inputs: `0x${string}`[];
};
