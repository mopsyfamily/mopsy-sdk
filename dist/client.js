import { getAddress } from "viem";
import { bondingCurveAbi, erc20Abi, fairLaunchFactoryAbi, launchTokenAbi, quoterAbi, stateViewAbi, vestingVaultAbi } from "./abi.js";
import { GRADUATED, TRADING, saleProgress, salePrice, supplySold } from "./bonding.js";
import { DEPLOY_BLOCK, HIDDEN_LAUNCHES, MOPSY, UNISWAP } from "./chain.js";
import { decodeLinks } from "./metadata.js";
import { poolKey, priceFromSqrt } from "./pool.js";
const toLaunch = (id, r) => ({ id, mode: r.bonding ? "bonding" : "direct", ...r });
export const getLaunchCount = (client) => client.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "launchCount" });
export async function getLaunch(client, id) {
    const r = await client.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "getLaunch", args: [id] });
    return toLaunch(id, r);
}
/** The launch of a token, or undefined if it isn't a MOPSY launch (launchIdOf returns id + 1, 0 for none). */
export async function getLaunchByToken(client, token) {
    const idPlusOne = await client.readContract({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "launchIdOf", args: [token] });
    return idPlusOne === 0n ? undefined : getLaunch(client, idPlusOne - 1n);
}
/**
 * Token discovery: every launch with its name, symbol and supply, newest first, in a few multicalls. The internal
 * test launches (HIDDEN_LAUNCHES) are skipped unless `includeHidden`.
 */
export async function listLaunches(client, opts = {}) {
    const count = await getLaunchCount(client);
    const ids = Array.from({ length: Number(count) }, (_, i) => count - 1n - BigInt(i));
    const raws = await client.multicall({
        contracts: ids.map((id) => ({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, functionName: "getLaunch", args: [id] })),
        allowFailure: false,
    });
    const hidden = new Set(HIDDEN_LAUNCHES.map((a) => a.toLowerCase()));
    let launches = raws.map((r, i) => toLaunch(ids[i], r));
    if (!opts.includeHidden)
        launches = launches.filter((l) => !hidden.has(l.token.toLowerCase()));
    if (opts.limit !== undefined)
        launches = launches.slice(0, opts.limit);
    const meta = await client.multicall({
        contracts: launches.flatMap((l) => [
            { address: l.token, abi: erc20Abi, functionName: "name" },
            { address: l.token, abi: erc20Abi, functionName: "symbol" },
            { address: l.token, abi: erc20Abi, functionName: "totalSupply" },
        ]),
        allowFailure: false,
    });
    return launches.map((l, i) => ({
        ...l,
        name: meta[i * 3],
        symbol: meta[i * 3 + 1],
        totalSupply: meta[i * 3 + 2],
    }));
}
/** getLogs over a block range, halving the range whenever the RPC refuses it (result caps, range limits). */
export async function logsIn(get, from, to, depth = 0) {
    try {
        return await get(from, to);
    }
    catch (e) {
        if (depth > 12 || to - from < 2n)
            throw e;
        const mid = (from + to) / 2n;
        return [...(await logsIn(get, from, mid, depth + 1)), ...(await logsIn(get, mid + 1n, to, depth + 1))];
    }
}
/**
 * The launch's metadata (links, description, image, valuation preset), read from its launch transaction's calldata
 * and re-validated. Undefined when the creator published none.
 */
export async function getLaunchMetadata(client, launch) {
    const head = await client.getBlockNumber();
    const logs = await logsIn((fromBlock, toBlock) => client.getContractEvents({ address: MOPSY.factory, abi: fairLaunchFactoryAbi, eventName: "Launched", args: { id: launch.id }, fromBlock, toBlock }), DEPLOY_BLOCK, head);
    if (!logs.length)
        throw new Error(`no Launched event for launch ${launch.id}`);
    const txHash = logs[0].transactionHash;
    const tx = await client.getTransaction({ hash: txHash });
    return { txHash, links: decodeLinks(tx.input) };
}
/** BondingCurve.saleOf(token): the curve, reserves, fees and state of a bonding launch. */
export async function getSale(client, token) {
    const s = await client.readContract({ address: MOPSY.bondingCurve, abi: bondingCurveAbi, functionName: "saleOf", args: [token] });
    return s;
}
/** Where a bonding launch stands: progress to graduation (0–1), share of supply sold, curve price (WHYPE per token). */
export async function getBondingProgress(client, token) {
    const sale = await getSale(client, token);
    return {
        sale,
        state: sale.state === TRADING ? "trading" : sale.state === GRADUATED ? "graduated" : "pending graduation",
        progress: saleProgress(sale),
        supplySold: supplySold(sale),
        price: salePrice(sale),
    };
}
/** Live pool price, quote per token (human units), from the PoolManager through StateView. */
export async function getPoolPrice(client, launch) {
    const [sqrtPriceX96] = await client.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getSlot0", args: [launch.poolId] });
    if (sqrtPriceX96 === 0n)
        throw new Error("pool not initialized");
    return priceFromSqrt(sqrtPriceX96, launch.token.toLowerCase() < launch.quote.toLowerCase(), 18);
}
/** Where a launch trades right now: on its curve (bonding, before graduation) or in its Uniswap v4 pool. */
export async function venueOf(client, launch) {
    if (!launch.bonding)
        return "pool";
    const sale = await getSale(client, launch.token);
    return sale.state === GRADUATED ? "pool" : "curve";
}
/**
 * Tokens out for `quoteIn` WHYPE (or HYPE). Curve: BondingCurve.quoteBuy, fee included and capped at graduation.
 * Pool: Uniswap's V4Quoter, which runs the real swap through the hook (trading fee and 1% LP fee included).
 */
export async function quoteBuy(client, launch, quoteIn) {
    if ((await venueOf(client, launch)) === "curve") {
        const [out, spent] = await client.readContract({ address: MOPSY.bondingCurve, abi: bondingCurveAbi, functionName: "quoteBuy", args: [launch.token, quoteIn] });
        const sale = await getSale(client, launch.token);
        return { venue: "curve", amountOut: out, fee: (spent * BigInt(sale.buyFeeBps)) / 10000n, graduates: sale.t - out === sale.curve.tGrad };
    }
    const key = poolKey(launch);
    const zeroForOne = key.currency0.toLowerCase() === launch.quote.toLowerCase();
    const { result } = await client.simulateContract({
        address: UNISWAP.quoter,
        abi: quoterAbi,
        functionName: "quoteExactInputSingle",
        args: [{ poolKey: key, zeroForOne, exactAmount: quoteIn, hookData: "0x" }],
    });
    return { venue: "pool", amountOut: result[0] };
}
/** WHYPE (or HYPE) out for selling `tokensIn`, after every fee. */
export async function quoteSell(client, launch, tokensIn) {
    if ((await venueOf(client, launch)) === "curve") {
        const out = await client.readContract({ address: MOPSY.bondingCurve, abi: bondingCurveAbi, functionName: "quoteSell", args: [launch.token, tokensIn] });
        return { venue: "curve", amountOut: out };
    }
    const key = poolKey(launch);
    const zeroForOne = key.currency0.toLowerCase() === launch.token.toLowerCase();
    const { result } = await client.simulateContract({
        address: UNISWAP.quoter,
        abi: quoterAbi,
        functionName: "quoteExactInputSingle",
        args: [{ poolKey: key, zeroForOne, exactAmount: tokensIn, hookData: "0x" }],
    });
    return { venue: "pool", amountOut: result[0] };
}
/** The smallest acceptable output for a quote and a slippage tolerance in basis points. */
export const minOut = (amountOut, slippageBps) => (amountOut * BigInt(10_000 - slippageBps)) / 10000n;
/**
 * Token locks paying `beneficiary` (VestingVault schedules: the creator's locked launch buy). Found from the vault's
 * ScheduleCreated events, then read live. `now` (unix seconds) defaults to the latest block's time.
 */
export async function getLocks(client, beneficiary, now) {
    const head = await client.getBlock();
    const at = now ?? head.timestamp;
    const created = await logsIn((fromBlock, toBlock) => client.getContractEvents({ address: MOPSY.vestingVault, abi: vestingVaultAbi, eventName: "ScheduleCreated", args: { beneficiary }, fromBlock, toBlock }), DEPLOY_BLOCK, head.number);
    if (!created.length)
        return [];
    const ids = created.map((l) => l.args.id);
    const reads = await client.multicall({
        contracts: ids.flatMap((id) => [
            { address: MOPSY.vestingVault, abi: vestingVaultAbi, functionName: "getSchedule", args: [id] },
            { address: MOPSY.vestingVault, abi: vestingVaultAbi, functionName: "releasable", args: [id] },
        ]),
        allowFailure: false,
    });
    return ids.map((scheduleId, i) => {
        const s = reads[i * 2];
        const releasable = reads[i * 2 + 1];
        const status = s.released >= s.total ? "released" : releasable > 0n || at >= s.cliff ? "releasable" : "locked";
        return { scheduleId, ...s, token: getAddress(s.token), releasable, status };
    });
}
/** Holder rewards a wallet can claim from a launch token now (in the quote asset, WHYPE). */
export const getClaimableRewards = (client, token, holder) => client.readContract({ address: token, abi: launchTokenAbi, functionName: "claimable", args: [holder] });
