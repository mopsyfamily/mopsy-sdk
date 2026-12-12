import { encodeFunctionData, maxUint160, maxUint256, type Address, type Hex } from "viem";
import { bondingCurveAbi, erc20Abi, launchTokenAbi, permit2Abi, universalRouterAbi, vestingVaultAbi } from "./abi.ts";
import { MOPSY, UNISWAP, WHYPE } from "./chain.ts";
import { exactInSwap, nativeBuySwap, nativeSellSwap, poolKey } from "./pool.ts";

/** A transaction ready for `walletClient.sendTransaction` (simulate it with `client.call` first). */
export type TxRequest = { to: Address; data: Hex; value: bigint };

const tx = (to: Address, data: Hex, value = 0n): TxRequest => ({ to, data, value });

// ── Bonding curve (before graduation) ──

/** Buy on the curve. Native HYPE by default (sent as value); with `whype: true`, approve the curve for WHYPE first. */
export function curveBuy(a: { token: Address; amountIn: bigint; minOut: bigint; deadline: bigint; whype?: boolean }): TxRequest {
  const data = encodeFunctionData({ abi: bondingCurveAbi, functionName: "buy", args: [a.token, a.whype ? a.amountIn : 0n, a.minOut, a.deadline] });
  return tx(MOPSY.bondingCurve, data, a.whype ? 0n : a.amountIn);
}

/** Sell on the curve (approve the curve for the token first). `unwrap` pays native HYPE instead of WHYPE. */
export function curveSell(a: { token: Address; tokensIn: bigint; minOut: bigint; deadline: bigint; unwrap?: boolean }): TxRequest {
  return tx(MOPSY.bondingCurve, encodeFunctionData({ abi: bondingCurveAbi, functionName: "sell", args: [a.token, a.tokensIn, a.minOut, a.deadline, a.unwrap ?? true] }));
}

/** Finish a graduation that failed inside its buy (state "pending graduation"). Anyone can send it. */
export const graduate = (token: Address) => tx(MOPSY.bondingCurve, encodeFunctionData({ abi: bondingCurveAbi, functionName: "graduate", args: [token] }));

// ── Uniswap v4 pool (Direct launches, and bonding launches after graduation), through Universal Router 2.2.0 ──

type PoolLaunch = { token: Address; quote: Address };

const routerTx = (s: { commands: Hex; inputs: Hex[] }, deadline: bigint, value = 0n) =>
  tx(UNISWAP.universalRouter, encodeFunctionData({ abi: universalRouterAbi, functionName: "execute", args: [s.commands, s.inputs, deadline] }), value);

/** Buy with native HYPE: exactly `amountIn` is sent as value and wrapped by the router. No approvals. */
export function poolBuyNative(launch: PoolLaunch, a: { amountIn: bigint; minOut: bigint; deadline: bigint }): TxRequest {
  const key = poolKey(launch);
  const zeroForOne = key.currency0.toLowerCase() === launch.quote.toLowerCase();
  return routerTx(nativeBuySwap(key, zeroForOne, WHYPE, a.amountIn, a.minOut), a.deadline, a.amountIn);
}

/** Sell for exactly `hypeOut` native HYPE, spending at most `maxIn` tokens. Needs the Permit2 approvals below. */
export function poolSellNative(launch: PoolLaunch, a: { hypeOut: bigint; maxIn: bigint; deadline: bigint }): TxRequest {
  const key = poolKey(launch);
  const zeroForOne = key.currency0.toLowerCase() === launch.token.toLowerCase();
  return routerTx(nativeSellSwap(key, zeroForOne, WHYPE, a.hypeOut, a.maxIn), a.deadline);
}

/** Exact-in swap of WHYPE for tokens ("buy") or tokens for WHYPE ("sell"). Needs the Permit2 approvals below. */
export function poolSwapExactIn(launch: PoolLaunch, a: { side: "buy" | "sell"; amountIn: bigint; minOut: bigint; deadline: bigint }): TxRequest {
  const key = poolKey(launch);
  const tokenIn = a.side === "buy" ? launch.quote : launch.token;
  const zeroForOne = key.currency0.toLowerCase() === tokenIn.toLowerCase();
  return routerTx(exactInSwap(key, zeroForOne, a.amountIn, a.minOut), a.deadline);
}

// ── Approvals ──

/** ERC-20 approve (for the curve, or for Permit2). */
export const approve = (token: Address, spender: Address, amount = maxUint256) =>
  tx(token, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] }));

/** The two approvals a router swap spending `token` needs: the token to Permit2, then Permit2 to the router. */
export const routerApprovals = (token: Address, expiration: number, amount = maxUint160): TxRequest[] => [
  approve(token, UNISWAP.permit2),
  tx(UNISWAP.permit2, encodeFunctionData({ abi: permit2Abi, functionName: "approve", args: [token, UNISWAP.universalRouter, amount, expiration] })),
];

// ── Locks and rewards ──

/** Release a lock's unlocked tokens to its beneficiary (anyone may send it; tokens only go to the beneficiary). */
export const releaseLock = (scheduleId: bigint) =>
  tx(MOPSY.vestingVault, encodeFunctionData({ abi: vestingVaultAbi, functionName: "release", args: [scheduleId] }));

/** Claim the sender's holder rewards from a launch token. */
export const claimRewards = (token: Address) => tx(token, encodeFunctionData({ abi: launchTokenAbi, functionName: "claimRewards" }));
