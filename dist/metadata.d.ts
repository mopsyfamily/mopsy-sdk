/**
 * Launch metadata: website, X, Telegram, extra labelled links, description, image and valuation preset. Same code as
 * mopsy.family. The JSON is appended to the launch transaction's calldata, after the ABI-encoded `launch(params)`
 * arguments, which Solidity ignores (proven in test/LaunchMetadata.t.sol of mopsyfamily/mopsy-fairlaunch). The links are therefore on chain, in the transaction that emitted
 * `Launched`, sent by the token's creator; they are fixed at launch and cannot be edited.
 *
 * Suffix layout: utf8 JSON ‖ uint16 JSON length (big-endian) ‖ "MOPSY" 0x01.
 * Anything decoded from chain is untrusted (anyone can append bytes to their own launch) and is re-validated with
 * the same rules mopsy.family's launch form applies.
 */
export type ExtraLink = {
    label: string;
    url: string;
};
/** An image pinned on IPFS, with the SHA-256 of its bytes: pages show it only if the fetched bytes hash to this. */
export type TokenImage = {
    cid: string;
    mime: string;
    sha256: string;
};
/** The USD valuation preset chosen at launch: opening and graduation FDV, and the HYPE/USD price used. */
export type Graduation = {
    openUsd: number;
    targetUsd: number;
    hypeUsd: number;
};
export type TokenLinks = {
    website?: string;
    x?: string;
    telegram?: string;
    extra: ExtraLink[];
    description?: string;
    image?: TokenImage;
    graduation?: Graduation;
};
export type LinkKind = "any" | "x" | "telegram";
export declare const MAX_EXTRA_LINKS = 5;
export declare const MAX_LABEL = 24;
export declare const MAX_URL = 200;
export declare const MAX_JSON_BYTES = 2048;
export declare const MAX_DESCRIPTION = 280;
export declare const IMAGE_TYPES: readonly ["image/png", "image/jpeg", "image/gif", "image/webp"];
type Checked = {
    url?: string;
    error?: string;
};
/** Validates and normalises one link. Empty input is valid (every field is optional). */
export declare function normalizeUrl(raw: string, kind?: LinkKind): Checked;
/** Labels for extra links: short plain text, no markup or links. */
export declare function normalizeLabel(raw: string): {
    label?: string;
    error?: string;
};
/** Plain-text description: at most MAX_DESCRIPTION characters and 4 lines, no control characters or markup. */
export declare function normalizeDescription(raw: string): {
    description?: string;
    error?: string;
};
export declare function normalizeImage(v: unknown): TokenImage | undefined;
export declare function normalizeGraduation(v: unknown): Graduation | undefined;
export declare const hasLinks: (l: TokenLinks) => boolean;
/** Bytes the metadata takes in the launch transaction (at most MAX_JSON_BYTES). */
export declare const metaBytes: (l: TokenLinks) => number;
/** Calldata suffix for a launch, or undefined when there are no links (the transaction is then unchanged). */
export declare function encodeLinks(l: TokenLinks): `0x${string}` | undefined;
/** Links from a launch transaction's input, re-validated; invalid entries are dropped. Undefined if none. */
export declare function decodeLinks(input: string): TokenLinks | undefined;
export {};
