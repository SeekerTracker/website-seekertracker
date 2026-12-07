import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * R2 binding used by the catalog cache and large-file downloads.
 * Both call sites go through getDownloadsBucket() so the binding is named once.
 */
export type DownloadsObject = {
  text: () => Promise<string>;
  body: ReadableStream | null;
  httpEtag: string;
  writeHttpMetadata: (headers: Headers) => void;
  httpMetadata?: { contentType?: string };
};

export type DownloadsBucket = {
  get: (key: string) => Promise<DownloadsObject | null>;
  put: (
    key: string,
    value: string,
    opts?: { httpMetadata?: { contentType?: string } }
  ) => Promise<unknown>;
};

function isDownloadsBucket(value: unknown): value is DownloadsBucket {
  if (!value || typeof value !== "object") return false;
  const bucket = value as { get?: unknown; put?: unknown };
  return typeof bucket.get === "function" && typeof bucket.put === "function";
}

export function downloadsFromEnv(env: unknown): DownloadsBucket | null {
  if (!env || typeof env !== "object" || !("DOWNLOADS" in env)) return null;
  const bucket = (env as { DOWNLOADS?: unknown }).DOWNLOADS;
  return isDownloadsBucket(bucket) ? bucket : null;
}

export async function getDownloadsBucket(): Promise<DownloadsBucket | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return downloadsFromEnv(env);
  } catch {
    return null;
  }
}
