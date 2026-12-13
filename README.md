<p align="center">
  <a href="https://mopsy.family"><img src="assets/banner.png" width="100%" alt="MOPSY SDK: TypeScript for the MOPSY launchpad on Elysium"></a>
</p>

<p align="center">
  <a href="https://mopsy.family"><b>mopsy.family</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/mopsyfamily/mopsy-docs">Docs</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/mopsyfamily/mopsy-integrations">Integrations</a>
  &nbsp;·&nbsp;
  <a href="https://x.com/mopsyfamily">X</a>
  &nbsp;·&nbsp;
  <a href="https://t.me/mopsyfamily">Telegram</a>
</p>

<p align="center">
  <a href="https://github.com/mopsyfamily/mopsy-sdk/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/mopsyfamily/mopsy-sdk/ci.yml?branch=main&style=flat-square&label=CI&labelColor=111113&color=3b3f46"></a>
  <img alt="Elysium chain 99901" src="https://img.shields.io/badge/Elysium-chain%2099901-3b3f46?style=flat-square&labelColor=111113">
  <img alt="viem 2" src="https://img.shields.io/badge/viem-2-3b3f46?style=flat-square&labelColor=111113">
</p>

A small TypeScript library for the deployed MOPSY V2 contracts on Elysium. Use it to find launches, read bonding
progress, quote trades on the curve or in the Uniswap v4 pool, build launch and trade transactions, and query token
locks. It covers both launch modes, Direct and Bonding curve.

It depends on [viem](https://viem.sh) only. It's the same code mopsy.family runs: the curve math, the metadata format
and the router calldata are ported from the app, and the ABIs match the source-verified contracts on the Elysium
explorer.

## Install

The package isn't on npm. Install it from GitHub (the compiled `dist/` is committed, and CI checks it matches the
sources):

```sh
npm install viem github:mopsyfamily/mopsy-sdk
```

Node 22.18 or newer, or any bundler that understands ES modules.

## Quick start

```ts
import { createPublicClient, http, parseEther } from "viem";
import { elysium, listLaunches, getLaunchByToken, quoteBuy, minOut, poolBuyNative, curveBuy } from "mopsy-sdk";

const client = createPublicClient({ chain: elysium, transport: http() });

// Token discovery, newest first. The two internal test launches are skipped unless { includeHidden: true }.
const launches = await listLaunches(client);

// Quote a 0.1 HYPE buy wherever the token trades now: its bonding curve, or its Uniswap v4 pool.
const launch = await getLaunchByToken(client, "0x9e4a395653EA274B83A8b438Cc0aa222B0aC55F7");
const q = await quoteBuy(client, launch!, parseEther("0.1"));

// Build the transaction, then send it with your wallet client.
const deadline = (await client.getBlock()).timestamp + 600n;
const tx = q.venue === "curve"
  ? curveBuy({ token: launch!.token, amountIn: parseEther("0.1"), minOut: minOut(q.amountOut, 100), deadline })
  : poolBuyNative(launch!, { amountIn: parseEther("0.1"), minOut: minOut(q.amountOut, 100), deadline });
// await walletClient.sendTransaction(tx)
```

The `examples/` folder has two runnable scripts that read mainnet and send nothing: `node examples/discover.ts --all`
and `node examples/quote.ts <token>`.

## API

**Reading**

| Function | Returns |
|---|---|
| `getLaunchCount`, `getLaunch(id)`, `getLaunchByToken(token)` | The factory's launch record, with `mode: "direct" \| "bonding"`. `undefined` for a token that isn't a MOPSY launch |
| `listLaunches({ includeHidden, limit })` | Every launch with name, symbol and supply, newest first |
| `getLaunchMetadata(launch)` | Website, X, Telegram, extra links, description, image and valuation preset, decoded from the launch transaction and re-validated |
| `getSale(token)`, `getBondingProgress(token)` | Curve reserves and state; progress to graduation (0–1), share of supply sold, curve price |
| `venueOf(launch)` | `"curve"` before graduation, `"pool"` after it, and always for Direct launches |
| `quoteBuy(launch, quoteIn)`, `quoteSell(launch, tokensIn)` | The curve's own quote, or Uniswap's V4Quoter for the pool. All fees included |
| `getPoolPrice(launch)` | Pool price in WHYPE per token |
| `getLocks(beneficiary)` | Token locks with `status: "locked" \| "releasable" \| "released"` and the amount releasable now |
| `getClaimableRewards(token, holder)` | Holder rewards claimable now, in WHYPE |

**Launching**

| Function | Does |
|---|---|
| `checkLaunchParams(params, mode, value)` | Runs the factory's checks before sending: fee tiers, supply, tick, fee split, social recipients, lock rules |
| `buildLaunch(params, { value, metadata })` | A Direct launch, with an optional creator buy and lock, and metadata appended to the calldata |
| `buildLaunchBonding(params, refBounds(ref, toleranceBps), opts)` | A bonding launch, bounded to the reference start market cap you agreed to |
| `startTickFor(fdv, supply, 18)` | The opening tick for a Direct launch at a fully diluted value |

**Trading, locks and rewards** (each returns `{ to, data, value }`)

| Function | Does |
|---|---|
| `curveBuy`, `curveSell`, `graduate` | Bonding curve trades, in native HYPE or WHYPE |
| `poolBuyNative`, `poolSellNative`, `poolSwapExactIn` | Uniswap v4 pool trades through Universal Router 2.2.0 |
| `approve`, `routerApprovals(token, expiration)` | The approvals each trade needs: the curve, or Permit2 and the router |
| `releaseLock(scheduleId)`, `claimRewards(token)` | Release unlocked tokens to their beneficiary; claim holder rewards |

Also exported: every MOPSY ABI, `MOPSY` and `UNISWAP` addresses, `elysium` (a viem chain), the curve math as
`bonding.*`, and `encodeLinks` / `decodeLinks` for launch metadata.

## Token locks

The standalone TokenLocker locks or linearly vests any ERC-20 on Elysium, MOPSY launches included, before or after a
launch. It is ownerless and charges no fee; each lock is its own contract that only its beneficiary can claim from,
on schedule. Locked MOPSY tokens keep earning holder rewards for the beneficiary.

Deployed on Elysium in block 23,535,503 and source-verified on the explorer:

| Contract | Address |
|---|---|
| TokenLocker (`TOKEN_LOCKER`) | `0x4189914ddb43e4C8377742aBF400ff7F2818C321` |
| TokenLock implementation (`TOKEN_LOCKER_IMPLEMENTATION`) | `0xBfCF095aad821AFdD390a245e1da07a6E034211C` |

Every function below uses `TOKEN_LOCKER`; pass `{ locker }` to target another deployment, such as one on a local fork.

```ts
import { lockTokens, createVesting, getLockerLocksBy, lockerClaimable, claimLock } from "mopsy-sdk";

const [approveTx, lockTx] = lockTokens({ token, beneficiary, amount, unlockTime });
const vest = createVesting({ token, beneficiary, amount, start, cliff, end }); // [approve, createVesting]
const mine = await getLockerLocksBy(client, { beneficiary });
const now = (await client.getBlock()).timestamp;
for (const l of mine) if (lockerClaimable(l, now) > 0n) await wallet.sendTransaction(claimLock(l.lock));
```

Also: `claimLockRewards(lock)` and `sweepLock(lock, asset)` forward holder rewards to the beneficiary;
`getLockerLock`, `getLockerLocks(from, count)`, `getLockerLockCount` and `lockerVested` read state.
The launch-time locks of the VestingVault (`getLocks`, `releaseLock`) are live and unchanged.

## MOPSY pairs, V3 (not deployed)

V3 is a second, separate factory, curve and hook where launches pair with the official MOPSY token
(`MOPSY_TOKEN`) instead of WHYPE. Every amount is in MOPSY wei; USD is only ever an estimate. Bonding launches open at
a fixed 10M MOPSY market cap (`BONDING_START_MCAP_V3`) and graduate at 50/3 of it (about 166.7M MOPSY, after raising
about 32.8M). Direct launches open at a preset (`MOPSY_PRESETS`: 10M, 30M or 100M MOPSY) or a custom market cap.

**It is not deployed yet.** `MOPSY_V3` holds no address, and every V3 builder throws "MOPSY V3 is not deployed"
unless given addresses yourself (`{ factory }`, `{ curve }`, `{ hook }`), for example from a local fork. V2 is unchanged.

```ts
import { buildLaunchV3, checkLaunchParamsV3, mopsyPresetTicks, curveBuyV3, routeSwapExactIn, routeSellForHype, MOPSY_TOKEN } from "mopsy-sdk";

const startTick = mopsyPresetTicks(1e9)[0].startTick!; // 10M MOPSY for 1B tokens
const p = { ...params, quote: MOPSY_TOKEN, startTick, buyAmount }; // creator buy in MOPSY, no native value
checkLaunchParamsV3(p, "direct"); // [] when valid
const [approveTx, launchTx] = buildLaunchV3(p, "direct", { factory }); // approve MOPSY, then launch
const buy = curveBuyV3({ token, amountIn, minOut, deadline }, { curve }); // approve the curve for MOPSY first
const fromHype = routeSwapExactIn(token, { side: "buy", amountIn, minOut, deadline, native: true }, { hook });
const toHype = routeSellForHype(token, { hypeOut, maxIn, deadline }, { hook }); // routerApprovals(token, …) first
```

- **Paying with HYPE crosses two pools.** `mopsyRoute` gives the Universal Router path WHYPE → MOPSY (the live V2 pool)
  → TOKEN (the V3 pool), and back for sells. Both pools charge their fees: about 4%+ to buy and 5%+ to sell. Show the
  total before signing.
- **Selling for native HYPE is exact-out.** `routeSellForHype` pays exactly `hypeOut` HYPE and sells at most `maxIn`
  tokens (the ones you offer). Take `hypeOut` from the V4 Quoter's `quoteExactInput` on `mopsyRoute(token, "sell").path`
  for those tokens, minus your slippage. No value; needs `routerApprovals(token, …)` like any router sell.
- **The curve can't be called inside a v4 swap.** While a V3 launch is bonding, buy MOPSY first, then `curveBuyV3`.
- **Every V3 price follows MOPSY.** The MOPSY/WHYPE pool is small; a MOPSY move reprices every V3 token at once.

## Things to know

- **Simulate before sending.** `checkLaunchParams` covers the factory's rules, but the contracts are the authority.
  Run `client.call(tx)` first.
- **Pool sells are bounded by real buys.** A launch's liquidity is single-sided: the pool holds only the WHYPE buyers
  put in. Selling more than that reverts with `NotEnoughLiquidity`.
- **Bonding launches need a fresh reference.** The factory refuses them while its start-market-cap reference is more
  than 7 days old. See [SECURITY.md in the core repository](https://github.com/mopsyfamily/mopsy-fairlaunch/blob/main/SECURITY.md).
- **Metadata is untrusted.** Anyone can append bytes to their own launch. `decodeLinks` applies the same validation
  as mopsy.family and drops anything invalid.

## Tests

```sh
npm test            # offline: curve math against the contract's test vector, metadata, launch checks, calldata
npm run test:live   # read-only against Elysium mainnet, simulated with eth_call
npm run test:fork   # on a local Anvil fork: launch, trade, lock, release (needs ANVIL_RPC_URL)
npm run test:reference  # is the bonding reference on mainnet fresh today?
```

The live tests check that the SDK's curve quotes equal `BondingCurve.quoteBuy` and `quoteSell` to the wei. They also
simulate curve and pool buys built by the SDK at exactly the quoted output, and check that one wei more reverts.

The fork tests send real transactions to a local fork only: a bonding launch and a curve buy, then a Direct launch with
a 90-day lock of the creator's buy. They trade in its pool, move time forward and release the lock. The fork is pinned
to block 20,126,195, an hour after a bonding-reference update, so the results don't depend on the reference's state
today:

```sh
anvil --fork-url https://rpc.elysium.kinetiq.xyz --fork-block-number 20126195 --chain-id 99901 --block-time 1
ANVIL_RPC_URL=http://127.0.0.1:8545 npm run test:fork
```

Bonding launches need a reference start market cap no older than 7 days, which the owner renews on chain.
`test:reference` reports whether that holds on mainnet now; it fails while bonding launches are paused. CI runs every
suite; the reference check is the one job that isn't required to merge.

## MOPSY repositories

| Repository | |
|---|---|
| [mopsy-fairlaunch](https://github.com/mopsyfamily/mopsy-fairlaunch) | Contracts, the mopsy.family app, keeper |
| **mopsy-sdk** | This TypeScript SDK |
| [mopsy-indexer](https://github.com/mopsyfamily/mopsy-indexer) | Event indexer with SQLite and a small HTTP API |
| [mopsy-integrations](https://github.com/mopsyfamily/mopsy-integrations) | ABIs, addresses, events and guides for integrators |
| [mopsy-docs](https://github.com/mopsyfamily/mopsy-docs) | Documentation for creators, traders and developers |

## License

No license has been chosen yet, so all rights are reserved for now. viem is MIT-licensed.
