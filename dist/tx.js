import { encodeFunctionData, maxUint160, maxUint256 } from "viem";
import { bondingCurveAbi, erc20Abi, launchTokenAbi, permit2Abi, universalRouterAbi, vestingVaultAbi } from "./abi.js";
import { MOPSY, UNISWAP, WHYPE } from "./chain.js";
import { exactInSwap, nativeBuySwap, nativeSellSwap, poolKey } from "./pool.js";
const tx = (to, data, value = 0n) => ({ to, data, value });
// ── Bonding curve (before graduation) ──
/** Buy on the curve. Native HYPE by default (sent as value); with `whype: true`, approve the curve for WHYPE first. */
export function curveBuy(a) {
    const data = encodeFunctionData({ abi: bondingCurveAbi, functionName: "buy", args: [a.token, a.whype ? a.amountIn : 0n, a.minOut, a.deadline] });
    return tx(MOPSY.bondingCurve, data, a.whype ? 0n : a.amountIn);
}
/** Sell on the curve (approve the curve for the token first). `unwrap` pays native HYPE instead of WHYPE. */
export function curveSell(a) {
    return tx(MOPSY.bondingCurve, encodeFunctionData({ abi: bondingCurveAbi, functionName: "sell", args: [a.token, a.tokensIn, a.minOut, a.deadline, a.unwrap ?? true] }));
}
/** Finish a graduation that failed inside its buy (state "pending graduation"). Anyone can send it. */
export const graduate = (token) => tx(MOPSY.bondingCurve, encodeFunctionData({ abi: bondingCurveAbi, functionName: "graduate", args: [token] }));
const routerTx = (s, deadline, value = 0n) => tx(UNISWAP.universalRouter, encodeFunctionData({ abi: universalRouterAbi, functionName: "execute", args: [s.commands, s.inputs, deadline] }), value);
/** Buy with native HYPE: exactly `amountIn` is sent as value and wrapped by the router. No approvals. */
export function poolBuyNative(launch, a) {
    const key = poolKey(launch);
    const zeroForOne = key.currency0.toLowerCase() === launch.quote.toLowerCase();
    return routerTx(nativeBuySwap(key, zeroForOne, WHYPE, a.amountIn, a.minOut), a.deadline, a.amountIn);
}
/** Sell for exactly `hypeOut` native HYPE, spending at most `maxIn` tokens. Needs the Permit2 approvals below. */
export function poolSellNative(launch, a) {
    const key = poolKey(launch);
    const zeroForOne = key.currency0.toLowerCase() === launch.token.toLowerCase();
    return routerTx(nativeSellSwap(key, zeroForOne, WHYPE, a.hypeOut, a.maxIn), a.deadline);
}
/** Exact-in swap of WHYPE for tokens ("buy") or tokens for WHYPE ("sell"). Needs the Permit2 approvals below. */
export function poolSwapExactIn(launch, a) {
    const key = poolKey(launch);
    const tokenIn = a.side === "buy" ? launch.quote : launch.token;
    const zeroForOne = key.currency0.toLowerCase() === tokenIn.toLowerCase();
    return routerTx(exactInSwap(key, zeroForOne, a.amountIn, a.minOut), a.deadline);
}
// ── Approvals ──
/** ERC-20 approve (for the curve, or for Permit2). */
export const approve = (token, spender, amount = maxUint256) => tx(token, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] }));
/** The two approvals a router swap spending `token` needs: the token to Permit2, then Permit2 to the router. */
export const routerApprovals = (token, expiration, amount = maxUint160) => [
    approve(token, UNISWAP.permit2),
    tx(UNISWAP.permit2, encodeFunctionData({ abi: permit2Abi, functionName: "approve", args: [token, UNISWAP.universalRouter, amount, expiration] })),
];
// ── Locks and rewards ──
/** Release a lock's unlocked tokens to its beneficiary (anyone may send it; tokens only go to the beneficiary). */
export const releaseLock = (scheduleId) => tx(MOPSY.vestingVault, encodeFunctionData({ abi: vestingVaultAbi, functionName: "release", args: [scheduleId] }));
/** Claim the sender's holder rewards from a launch token. */
export const claimRewards = (token) => tx(token, encodeFunctionData({ abi: launchTokenAbi, functionName: "claimRewards" }));
