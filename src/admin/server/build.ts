/** Build label values: LOT is the commit (7 characters, "dev" when unset), BUILT the build date. */
export function buildInfo(): { lot: string; built: string } {
  const sha = (process.env.NEXT_PUBLIC_BUILD_SHA || "").trim();
  return { lot: sha ? sha.slice(0, 7) : "dev", built: (process.env.NEXT_PUBLIC_BUILD_DATE || "").trim().slice(0, 10) };
}
