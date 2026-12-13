import { defineChain, type Address, type Chain } from "viem";

/** Elysium mainnet. The public RPC is free and needs no key; pass your own transport for heavier use. */
export const elysium: Chain = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium explorer", url: "https://elysium.kinetiq.xyz" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});

/** MOPSY V2 on Elysium (deployments/99901-v2.json in mopsyfamily/mopsy-fairlaunch). All source-verified. */
export const MOPSY = {
  factory: "0xfB8DE533F6cc442803ff9C37187fc03cB15e07FF",
  hook: "0x957ce558D0A73CfbbDF928f1f75EFA45b303a0Cc",
  bondingCurve: "0x82Dfaf0230C7519cC3E956A77B1E43a252F35Af6",
  lpLocker: "0x7f2a563Cfc263EFC5e8dF416F4782544E5445231",
  vestingVault: "0x8B13421b6312C43Ba018fddFc3f0e779CA5Fc751",
  socialFeeVault: "0x501DF02868F7264c6f7Bd15c3BDBdd3ed64dB7F7",
  protocolFeeVault: "0x2c354090d175b35871d32545E629306D95240E7b",
} as const satisfies Record<string, Address>;

/**
 * Standalone TokenLocker on Elysium (deployed in block 23,535,503; bytecode verified against its source). Locks are
 * clones of TOKEN_LOCKER_IMPLEMENTATION. The locker functions use it unless given another address (`{ locker }`).
 */
export const TOKEN_LOCKER: Address = "0x4189914ddb43e4C8377742aBF400ff7F2818C321";
export const TOKEN_LOCKER_IMPLEMENTATION: Address = "0xBfCF095aad821AFdD390a245e1da07a6E034211C";
export const TOKEN_LOCKER_BLOCK = 23_535_503n;

/** The official MOPSY token (a V2 launch, 18 decimals): the quote of every V3 launch. */
export const MOPSY_TOKEN: Address = "0xaFe6A9a6a55Bc0E8712d77414892422cB16DAC0F";

/** Treasury Safe: receives protocol revenue (V3: in MOPSY, through the ProtocolFeeVault, and V3 LP fees directly). */
export const TREASURY_SAFE: Address = "0xe6F196fB4f618eB9F951c9E60Edf8662c2Ead843";

/**
 * MOPSY V3 (TOKEN/MOPSY launches). NOT DEPLOYED: every address is undefined until V3 is on Elysium, and the V3
 * functions throw "MOPSY V3 is not deployed" unless given addresses explicitly (`{ factory }`, `{ curve }`, `{ hook }`).
 * The ProtocolFeeVault and TokenLocker are shared with V2.
 */
export const MOPSY_V3: Partial<Record<"factory" | "hook" | "bondingCurve" | "lpLocker" | "vestingVault" | "socialFeeVault", Address>> = {};

/** The hook was created in this block, the factory, curve, locker and vault in the next one. No launch is older. */
export const DEPLOY_BLOCK = 18_384_260n;

/** Uniswap v4 on Elysium, and the quote asset. */
export const UNISWAP = {
  poolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1",
  positionManager: "0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518",
  stateView: "0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE",
  quoter: "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5",
  universalRouter: "0x1B341FDD55d56F8E08409A2C25DDFad93Eb03C1a",
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
} as const satisfies Record<string, Address>;

export const WHYPE: Address = "0xbA876237B0F021A6c6D852d6c26E107997cC5E81";

/**
 * Internal test launches that mopsy.family keeps out of its public lists (TIDE, launch 0, and QAD, launch 1).
 * They are real launches and still work; `listLaunches` skips them unless asked.
 */
export const HIDDEN_LAUNCHES: readonly Address[] = [
  "0x896F6351482b63c566e252bddae846A49DAbC03C",
  "0x9e4a395653EA274B83A8b438Cc0aa222B0aC55F7",
];

export const tokenUrl = (token: Address) => `https://mopsy.family/token/${token}`;
export const explorerUrl = (kind: "address" | "tx" | "token", value: string) => `https://elysium.kinetiq.xyz/${kind}/${value}`;
