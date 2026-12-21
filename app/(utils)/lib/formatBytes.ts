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

type SizeSource = {
  apkSize?: number | null;
  installFile?: { size?: number | null } | null;
  files?: { size?: number | null; purpose?: string | null }[] | null;
} | null | undefined;

/** APK size in bytes from a release: apkSize (Turso), else installFile.size, else files[] install entry. */
export function releaseApkSize(release: SizeSource): number | null {
  if (!release) return null;
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (ok(release.apkSize)) return release.apkSize;
  if (ok(release.installFile?.size)) return release.installFile.size;
  const list = Array.isArray(release.files) ? release.files : [];
  const f = list.find((x) => x?.purpose === "install" && ok(x.size)) ?? list.find((x) => ok(x?.size));
  return f && ok(f.size) ? f.size : null;
}
