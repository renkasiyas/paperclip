#!/usr/bin/env node

import { pathToFileURL } from "node:url";

const defaultApiBase = "http://127.0.0.1:3101/api";

async function getJson(fetchImpl, apiBase, path) {
  const response = await fetchImpl(`${apiBase}${path}`);
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return response.json();
}

export async function evaluateRestartSafety({
  apiBase = defaultApiBase,
  fetchImpl = globalThis.fetch,
} = {}) {
  try {
    const companies = await getJson(fetchImpl, apiBase, "/companies");
    if (!Array.isArray(companies)) {
      throw new Error("/companies did not return an array");
    }

    for (const company of companies) {
      if (!company?.id) continue;
      const runs = await getJson(
        fetchImpl,
        apiBase,
        `/companies/${encodeURIComponent(company.id)}/live-runs?limit=1`,
      );
      if (!Array.isArray(runs)) {
        throw new Error(`live-runs for ${company.id} did not return an array`);
      }
      if (runs.length > 0) {
        return {
          safe: false,
          reason: "live_runs",
          companyId: company.id,
          runId: runs[0]?.id ?? null,
          runStatus: runs[0]?.status ?? null,
        };
      }
    }

    return { safe: true, reason: "idle" };
  } catch (error) {
    return {
      safe: false,
      reason: "state_unknown",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main() {
  const result = await evaluateRestartSafety({
    apiBase: process.env.PAPERCLIP_INTERNAL_API_BASE || defaultApiBase,
  });
  if (!result.safe) {
    console.error(JSON.stringify(result));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
