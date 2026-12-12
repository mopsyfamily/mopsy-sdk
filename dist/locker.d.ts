import { type Address, type PublicClient } from "viem";
import { type TxRequest } from "./tx.ts";
export type LockerOpts = {
    locker?: Address;
};
/** TokenLocker.MAX_LOCK, in seconds: the latest end is 1460 days after creation. */
export declare const LOCKER_MAX_LOCK: bigint;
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
export declare function lockerVested(l: Pick<LockerLock, "start" | "cliff" | "end" | "total">, now: bigint | number): bigint;
/** Claimable by the beneficiary now: vested minus already claimed. */
export declare const lockerClaimable: (l: Pick<LockerLock, "start" | "cliff" | "end" | "total" | "claimed">, now: bigint | number) => bigint;
/** Lock `amount` of `token` for `beneficiary` until `unlockTime`: [approve, lockTokens]. */
export declare function lockTokens(a: {
    token: Address;
    beneficiary: Address;
    amount: bigint;
    unlockTime: bigint | number;
}, o?: LockerOpts): TxRequest[];
/** Vest `amount` linearly from `start` to `end`, nothing claimable before `cliff` (start <= cliff <= end): [approve, createVesting]. */
export declare function createVesting(a: {
    token: Address;
    beneficiary: Address;
    amount: bigint;
    start: bigint | number;
    cliff: bigint | number;
    end: bigint | number;
}, o?: LockerOpts): TxRequest[];
/** Claim what has vested (beneficiary only). */
export declare const claimLock: (lock: Address) => TxRequest;
/** Claim a MOPSY launch token's holder rewards earned by the lock and forward them to the beneficiary (anyone may send). */
export declare const claimLockRewards: (lock: Address) => TxRequest;
/** Forward any other token held by the lock (e.g. WHYPE pushed to it) to the beneficiary. Never the locked token. */
export declare const sweepLock: (lock: Address, asset: Address) => TxRequest;
export declare const getLockerLockCount: (client: PublicClient, o?: LockerOpts) => Promise<bigint>;
export declare function getLockerLock(client: PublicClient, id: bigint, o?: LockerOpts): Promise<LockerLock>;
/** Locks [from, from + count), in id order. */
export declare function getLockerLocks(client: PublicClient, from: bigint, count: bigint, o?: LockerOpts): Promise<LockerLock[]>;
/** Locks paying a beneficiary, created by an address, or holding a token, read live. */
export declare function getLockerLocksBy(client: PublicClient, by: {
    beneficiary: Address;
} | {
    creator: Address;
} | {
    token: Address;
}, o?: LockerOpts): Promise<LockerLock[]>;
