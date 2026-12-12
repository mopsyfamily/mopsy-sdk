import { encodeFunctionData, getAddress } from "viem";
import { tokenLockAbi, tokenLockerAbi } from "./abi.js";
import { TOKEN_LOCKER } from "./chain.js";
import { approve } from "./tx.js";
/** TokenLocker.MAX_LOCK, in seconds: the latest end is 1460 days after creation. */
export const LOCKER_MAX_LOCK = 1460n * 86400n;
function lockerOf(o) {
    const a = o?.locker ?? TOKEN_LOCKER;
    if (!a)
        throw new Error("TokenLocker is pending deployment: pass { locker } explicitly");
    return a;
}
/** TokenLock.vestedAmount: nothing before the cliff, everything at the end, linear from start to end between. */
export function lockerVested(l, now) {
    const t = Number(now);
    if (t < l.cliff)
        return 0n;
    if (t >= l.end)
        return l.total;
    return (l.total * BigInt(t - l.start)) / BigInt(l.end - l.start);
}
/** Claimable by the beneficiary now: vested minus already claimed. */
export const lockerClaimable = (l, now) => lockerVested(l, now) - l.claimed;
// ── Transactions ──
/** Lock `amount` of `token` for `beneficiary` until `unlockTime`: [approve, lockTokens]. */
export function lockTokens(a, o) {
    const to = lockerOf(o);
    const data = encodeFunctionData({ abi: tokenLockerAbi, functionName: "lockTokens", args: [a.token, a.beneficiary, a.amount, Number(a.unlockTime)] });
    return [approve(a.token, to, a.amount), { to, data, value: 0n }];
}
/** Vest `amount` linearly from `start` to `end`, nothing claimable before `cliff` (start <= cliff <= end): [approve, createVesting]. */
export function createVesting(a, o) {
    const to = lockerOf(o);
    const data = encodeFunctionData({
        abi: tokenLockerAbi,
        functionName: "createVesting",
        args: [a.token, a.beneficiary, a.amount, Number(a.start), Number(a.cliff), Number(a.end)],
    });
    return [approve(a.token, to, a.amount), { to, data, value: 0n }];
}
/** Claim what has vested (beneficiary only). */
export const claimLock = (lock) => ({ to: lock, data: encodeFunctionData({ abi: tokenLockAbi, functionName: "claim" }), value: 0n });
/** Claim a MOPSY launch token's holder rewards earned by the lock and forward them to the beneficiary (anyone may send). */
export const claimLockRewards = (lock) => ({
    to: lock,
    data: encodeFunctionData({ abi: tokenLockAbi, functionName: "claimRewards" }),
    value: 0n,
});
/** Forward any other token held by the lock (e.g. WHYPE pushed to it) to the beneficiary. Never the locked token. */
export const sweepLock = (lock, asset) => ({
    to: lock,
    data: encodeFunctionData({ abi: tokenLockAbi, functionName: "sweep", args: [asset] }),
    value: 0n,
});
const norm = (id, r) => ({
    id,
    lock: getAddress(r.lock),
    token: getAddress(r.token),
    creator: getAddress(r.creator),
    beneficiary: getAddress(r.beneficiary),
    start: Number(r.start),
    cliff: Number(r.cliff),
    end: Number(r.end),
    total: r.total,
    claimed: r.claimed,
});
export const getLockerLockCount = (client, o) => client.readContract({ address: lockerOf(o), abi: tokenLockerAbi, functionName: "lockCount" });
export async function getLockerLock(client, id, o) {
    return norm(id, (await client.readContract({ address: lockerOf(o), abi: tokenLockerAbi, functionName: "getLock", args: [id] })));
}
/** Locks [from, from + count), in id order. */
export async function getLockerLocks(client, from, count, o) {
    const rows = (await client.readContract({ address: lockerOf(o), abi: tokenLockerAbi, functionName: "getLocks", args: [from, count] }));
    return rows.map((r, i) => norm(from + BigInt(i), r));
}
/** Locks paying a beneficiary, created by an address, or holding a token, read live. */
export async function getLockerLocksBy(client, by, o) {
    const address = lockerOf(o);
    const [functionName, arg] = "beneficiary" in by
        ? ["locksOfBeneficiary", by.beneficiary]
        : "creator" in by
            ? ["locksOfCreator", by.creator]
            : ["locksOfToken", by.token];
    const ids = (await client.readContract({ address, abi: tokenLockerAbi, functionName, args: [arg] }));
    if (!ids.length)
        return [];
    const rows = await client.multicall({
        contracts: ids.map((id) => ({ address, abi: tokenLockerAbi, functionName: "getLock", args: [id] })),
        allowFailure: false,
    });
    return ids.map((id, i) => norm(id, rows[i]));
}
