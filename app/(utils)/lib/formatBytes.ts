/** Format a byte count for display: "240 KB", "13.9 MB", "569 MB", "1.2 GB". Null when unknown. */
export function formatBytes(bytes: number | null | undefined): string | null {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return null;
  const KB = 1000, MB = 1000 * KB, GB = 1000 * MB;
  const trim = (n: number, digits: number) => {
    const s = n.toFixed(digits);
    return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
  };
  if (bytes < KB) return bytes + " B";
  if (bytes < MB) return Math.round(bytes / KB) + " KB";
  if (bytes < GB) {
    const mb = bytes / MB;
    return (mb < 100 ? trim(mb, 1) : String(Math.round(mb))) + " MB";
  }
  return trim(bytes / GB, 1) + " GB";
}

/** GraphQL `files[].purpose` for the installable APK. */
export const DAPP_INSTALL_FILE_PURPOSE = "install";

export type ApkSizeSource = {
  apkSize?: number | null;
  installFile?: { size?: number | null } | null;
  files?: { size?: number | null; purpose?: string | null }[] | null;
};

function positiveBytes(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Narrow unknown GraphQL/JSON into ApkSizeSource without copying fallback logic. */
export function apkSizeSourceFromUnknown(rel: unknown): ApkSizeSource | null {
  if (!isRecord(rel)) return null;
  const installFile = isRecord(rel.installFile)
    ? { size: typeof rel.installFile.size === "number" ? rel.installFile.size : null }
    : null;
  const files = Array.isArray(rel.files)
    ? rel.files.map((entry) => {
        if (!isRecord(entry)) return { size: null, purpose: null };
        return {
          size: typeof entry.size === "number" ? entry.size : null,
          purpose: typeof entry.purpose === "string" ? entry.purpose : null,
        };
      })
    : null;
  return {
    apkSize: typeof rel.apkSize === "number" ? rel.apkSize : null,
    installFile,
    files,
  };
}

/**
 * APK size in bytes from a release: apkSize (Turso / API), else installFile.size,
 * else files[] entry with purpose "install", else the first files[] size.
 * Import this helper — do not copy the fallback chain.
 */
export function releaseApkSize(release: ApkSizeSource | null | undefined): number | null {
  if (!release) return null;
  if (positiveBytes(release.apkSize)) return Math.round(release.apkSize);
  if (positiveBytes(release.installFile?.size)) return Math.round(release.installFile.size);
  const list = Array.isArray(release.files) ? release.files : [];
  const f =
    list.find((x) => x?.purpose === DAPP_INSTALL_FILE_PURPOSE && positiveBytes(x.size)) ??
    list.find((x) => positiveBytes(x?.size));
  return f && positiveBytes(f.size) ? Math.round(f.size) : null;
}
