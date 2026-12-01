import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { diffSpecs } from "./spec-diff.js";

const SPEC_URL = process.env.ADSBLOL_SPEC_URL ?? "https://api.adsb.lol/api/openapi.json";
const SNAPSHOT_PATH = fileURLToPath(new URL("../spec/openapi.json", import.meta.url));
const FETCH_TIMEOUT_MS = 30_000;
const FETCH_ATTEMPTS = 3;
const RETRY_GAP_MS = 5_000;

/** Exit code when the live spec differs from the snapshot. */
const EXIT_DRIFT = 1;
/** Exit code when the check itself failed (spec not reachable, invalid JSON, ...). */
const EXIT_ERROR = 2;

/**
 * Downloads the live spec. Retries network errors and 5xx responses, because the check runs
 * unattended and a single timeout must not look like drift or silently fail the job.
 */
async function fetchLiveSpec(): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt++) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, RETRY_GAP_MS));
    try {
      const response = await fetch(SPEC_URL, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (response.ok) return (await response.json()) as unknown;
      lastError = new Error(`HTTP ${response.status}`);
      if (response.status < 500) break;
    } catch (error) {
      lastError = error;
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Fetching ${SPEC_URL} failed: ${reason}`);
}

/**
 * Compares the live spec with the stored snapshot.
 *
 * Exit codes: 0 no drift, 1 drift (the output ends with "Spec drift detected"), 2 the check
 * itself failed.
 */
async function main(): Promise<void> {
  const snapshot: unknown = JSON.parse(await readFile(SNAPSHOT_PATH, "utf8"));
  const live = await fetchLiveSpec();
  const diff = diffSpecs(snapshot, live);

  console.log(JSON.stringify(diff, null, 2));
  if (diff.changed) {
    console.log("Spec drift detected. Run `pnpm spec:update` to refresh the snapshot.");
    process.exitCode = EXIT_DRIFT;
  } else {
    console.log("No spec drift.");
  }
}

try {
  await main();
} catch (error) {
  console.error(`Spec check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = EXIT_ERROR;
}
