import { encodeFunctionData, getAddress, type Address, type PublicClient } from "viem";
import { tokenLockAbi, tokenLockerAbi } from "./abi.ts";
import { TOKEN_LOCKER } from "./chain.ts";
import { approve, type TxRequest } from "./tx.ts";

// Standalone TokenLocker: lock or linearly vest any ERC-20, before or after a launch. Ownerless, no fees. Each lock
// is its own contract (an EIP-1167 clone) that only its beneficiary can claim from, on schedule.
// PENDING DEPLOYMENT: TOKEN_LOCKER is undefined until the locker is on Elysium; pass `locker` meanwhile.

export type LockerOpts = { locker?: Address };

/** TokenLocker.MAX_LOCK, in seconds: the latest end is 1460 days after creation. */
export const LOCKER_MAX_LOCK = 1460n * 86_400n;

function lockerOf(o?: LockerOpts): Address {
  const a = o?.locker ?? TOKEN_LOCKER;
  if (!a) throw new Error("TokenLocker is pending deployment: pass { locker } explicitly");
  return a;
}

/** TokenLocker.getLock(id): the lock contract, its terms and progress. Times are unix seconds. */
export type LockerLock = {
  id: bigint;
  lock: Address;
  token: Address;
  creator: Address;
  beneficiary: Address;
  start: number;
  cliff: number;
  end: number;
  total: bigint;
  claimed: bigint;
};

/** TokenLock.vestedAmount: nothing before the cliff, everything at the end, linear from start to end between. */
export function lockerVested(l: Pick<LockerLock, "start" | "cliff" | "end" | "total">, now: bigint | number): bigint {
  const t = Number(now);
  if (t < l.cliff) return 0n;
  if (t >= l.end) return l.total;
  return (l.total * BigInt(t - l.start)) / BigInt(l.end - l.start);
}

/** Claimable by the beneficiary now: vested minus already claimed. */
export const lockerClaimable = (l: Pick<LockerLock, "start" | "cliff" | "end" | "total" | "claimed">, now: bigint | number) =>
  lockerVested(l, now) - l.claimed;

// ── Transactions ──

/** Lock `amount` of `token` for `beneficiary` until `unlockTime`: [approve, lockTokens]. */
export function lockTokens(a: { token: Address; beneficiary: Address; amount: bigint; unlockTime: bigint | number }, o?: LockerOpts): TxRequest[] {
  const to = lockerOf(o);
  const data = encodeFunctionData({ abi: tokenLockerAbi, functionName: "lockTokens", args: [a.token, a.beneficiary, a.amount, Number(a.unlockTime)] });
  return [approve(a.token, to, a.amount), { to, data, value: 0n }];
}

/** Vest `amount` linearly from `start` to `end`, nothing claimable before `cliff` (start <= cliff <= end): [approve, createVesting]. */
export function createVesting(
  a: { token: Address; beneficiary: Address; amount: bigint; start: bigint | number; cliff: bigint | number; end: bigint | number },
  o?: LockerOpts,
): TxRequest[] {
  const to = lockerOf(o);
  const data = encodeFunctionData({
    abi: tokenLockerAbi,
    functionName: "createVesting",
    args: [a.token, a.beneficiary, a.amount, Number(a.start), Number(a.cliff), Number(a.end)],
  });
  return [approve(a.token, to, a.amount), { to, data, value: 0n }];
}

/** Claim what has vested (beneficiary only). */
export const claimLock = (lock: Address): TxRequest => ({ to: lock, data: encodeFunctionData({ abi: tokenLockAbi, functionName: "claim" }), value: 0n });

/** Claim a MOPSY launch token's holder rewards earned by the lock and forward them to the beneficiary (anyone may send). */
export const claimLockRewards = (lock: Address): TxRequest => ({
  to: lock,
  data: encodeFunctionData({ abi: tokenLockAbi, functionName: "claimRewards" }),
  value: 0n,
});

/** Forward any other token held by the lock (e.g. WHYPE pushed to it) to the beneficiary. Never the locked token. */
export const sweepLock = (lock: Address, asset: Address): TxRequest => ({
  to: lock,
  data: encodeFunctionData({ abi: tokenLockAbi, functionName: "sweep", args: [asset] }),
  value: 0n,
});

// ── Reads ──

type Raw = { lock: Address; token: Address; creator: Address; beneficiary: Address; start: number; cliff: number; end: number; total: bigint; claimed: bigint };
const norm = (id: bigint, r: Raw): LockerLock => ({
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

export const getLockerLockCount = (client: PublicClient, o?: LockerOpts) =>
  client.readContract({ address: lockerOf(o), abi: tokenLockerAbi, functionName: "lockCount" });

export async function getLockerLock(client: PublicClient, id: bigint, o?: LockerOpts): Promise<LockerLock> {
  return norm(id, (await client.readContract({ address: lockerOf(o), abi: tokenLockerAbi, functionName: "getLock", args: [id] })) as Raw);
}

/** Locks [from, from + count), in id order. */
export async function getLockerLocks(client: PublicClient, from: bigint, count: bigint, o?: LockerOpts): Promise<LockerLock[]> {
  const rows = (await client.readContract({ address: lockerOf(o), abi: tokenLockerAbi, functionName: "getLocks", args: [from, count] })) as readonly Raw[];
  return rows.map((r, i) => norm(from + BigInt(i), r));
}

/** Locks paying a beneficiary, created by an address, or holding a token, read live. */
export async function getLockerLocksBy(
  client: PublicClient,
  by: { beneficiary: Address } | { creator: Address } | { token: Address },
  o?: LockerOpts,
): Promise<LockerLock[]> {
  const address = lockerOf(o);
  const [functionName, arg] =
    "beneficiary" in by
      ? (["locksOfBeneficiary", by.beneficiary] as const)
      : "creator" in by
        ? (["locksOfCreator", by.creator] as const)
        : (["locksOfToken", by.token] as const);
  const ids = (await client.readContract({ address, abi: tokenLockerAbi, functionName, args: [arg] })) as readonly bigint[];
  if (!ids.length) return [];
  const rows = await client.multicall({
    contracts: ids.map((id) => ({ address, abi: tokenLockerAbi, functionName: "getLock", args: [id] }) as const),
    allowFailure: false,
  });
  return ids.map((id, i) => norm(id, rows[i] as Raw));
}
