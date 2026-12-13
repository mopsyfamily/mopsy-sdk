import { type Address, type Chain } from "viem";
/** Elysium mainnet. The public RPC is free and needs no key; pass your own transport for heavier use. */
export declare const elysium: Chain;
/** MOPSY V2 on Elysium (deployments/99901-v2.json in mopsyfamily/mopsy-fairlaunch). All source-verified. */
export declare const MOPSY: {
    readonly factory: "0xfB8DE533F6cc442803ff9C37187fc03cB15e07FF";
    readonly hook: "0x957ce558D0A73CfbbDF928f1f75EFA45b303a0Cc";
    readonly bondingCurve: "0x82Dfaf0230C7519cC3E956A77B1E43a252F35Af6";
    readonly lpLocker: "0x7f2a563Cfc263EFC5e8dF416F4782544E5445231";
    readonly vestingVault: "0x8B13421b6312C43Ba018fddFc3f0e779CA5Fc751";
    readonly socialFeeVault: "0x501DF02868F7264c6f7Bd15c3BDBdd3ed64dB7F7";
    readonly protocolFeeVault: "0x2c354090d175b35871d32545E629306D95240E7b";
};
/**
 * Standalone TokenLocker on Elysium (deployed in block 23,535,503; bytecode verified against its source). Locks are
 * clones of TOKEN_LOCKER_IMPLEMENTATION. The locker functions use it unless given another address (`{ locker }`).
 */
export declare const TOKEN_LOCKER: Address;
export declare const TOKEN_LOCKER_IMPLEMENTATION: Address;
export declare const TOKEN_LOCKER_BLOCK = 23535503n;
/** The official MOPSY token (a V2 launch, 18 decimals): the quote of every V3 launch. */
export declare const MOPSY_TOKEN: Address;
/** Treasury Safe: receives protocol revenue (V3: in MOPSY, through the ProtocolFeeVault, and V3 LP fees directly). */
export declare const TREASURY_SAFE: Address;
/**
 * MOPSY V3 (TOKEN/MOPSY launches). NOT DEPLOYED: every address is undefined until V3 is on Elysium, and the V3
 * functions throw "MOPSY V3 is not deployed" unless given addresses explicitly (`{ factory }`, `{ curve }`, `{ hook }`).
 * The ProtocolFeeVault and TokenLocker are shared with V2.
 */
export declare const MOPSY_V3: Partial<Record<"factory" | "hook" | "bondingCurve" | "lpLocker" | "vestingVault" | "socialFeeVault", Address>>;
/** The hook was created in this block, the factory, curve, locker and vault in the next one. No launch is older. */
export declare const DEPLOY_BLOCK = 18384260n;
/** Uniswap v4 on Elysium, and the quote asset. */
export declare const UNISWAP: {
    readonly poolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1";
    readonly positionManager: "0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518";
    readonly stateView: "0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE";
    readonly quoter: "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5";
    readonly universalRouter: "0x1B341FDD55d56F8E08409A2C25DDFad93Eb03C1a";
    readonly permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3";
};
export declare const WHYPE: Address;
/**
 * Internal test launches that mopsy.family keeps out of its public lists (TIDE, launch 0, and QAD, launch 1).
 * They are real launches and still work; `listLaunches` skips them unless asked.
 */
export declare const HIDDEN_LAUNCHES: readonly Address[];
export declare const tokenUrl: (token: Address) => string;
export declare const explorerUrl: (kind: "address" | "tx" | "token", value: string) => string;
