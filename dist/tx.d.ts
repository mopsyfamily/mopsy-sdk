import { type Address, type Hex } from "viem";
/** A transaction ready for `walletClient.sendTransaction` (simulate it with `client.call` first). */
export type TxRequest = {
    to: Address;
    data: Hex;
    value: bigint;
};
/** Buy on the curve. Native HYPE by default (sent as value); with `whype: true`, approve the curve for WHYPE first. */
export declare function curveBuy(a: {
    token: Address;
    amountIn: bigint;
    minOut: bigint;
    deadline: bigint;
    whype?: boolean;
}): TxRequest;
/** Sell on the curve (approve the curve for the token first). `unwrap` pays native HYPE instead of WHYPE. */
export declare function curveSell(a: {
    token: Address;
    tokensIn: bigint;
    minOut: bigint;
    deadline: bigint;
    unwrap?: boolean;
}): TxRequest;
/** Finish a graduation that failed inside its buy (state "pending graduation"). Anyone can send it. */
export declare const graduate: (token: Address) => TxRequest;
type PoolLaunch = {
    token: Address;
    quote: Address;
};
/** Buy with native HYPE: exactly `amountIn` is sent as value and wrapped by the router. No approvals. */
export declare function poolBuyNative(launch: PoolLaunch, a: {
    amountIn: bigint;
    minOut: bigint;
    deadline: bigint;
}): TxRequest;
/** Sell for exactly `hypeOut` native HYPE, spending at most `maxIn` tokens. Needs the Permit2 approvals below. */
export declare function poolSellNative(launch: PoolLaunch, a: {
    hypeOut: bigint;
    maxIn: bigint;
    deadline: bigint;
}): TxRequest;
/** Exact-in swap of WHYPE for tokens ("buy") or tokens for WHYPE ("sell"). Needs the Permit2 approvals below. */
export declare function poolSwapExactIn(launch: PoolLaunch, a: {
    side: "buy" | "sell";
    amountIn: bigint;
    minOut: bigint;
    deadline: bigint;
}): TxRequest;
/** ERC-20 approve (for the curve, or for Permit2). */
export declare const approve: (token: Address, spender: Address, amount?: bigint) => TxRequest;
/** The two approvals a router swap spending `token` needs: the token to Permit2, then Permit2 to the router. */
export declare const routerApprovals: (token: Address, expiration: number, amount?: bigint) => TxRequest[];
/** Release a lock's unlocked tokens to its beneficiary (anyone may send it; tokens only go to the beneficiary). */
export declare const releaseLock: (scheduleId: bigint) => TxRequest;
/** Claim the sender's holder rewards from a launch token. */
export declare const claimRewards: (token: Address) => TxRequest;
export {};
