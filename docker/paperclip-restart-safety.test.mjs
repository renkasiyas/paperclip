import assert from "node:assert/strict";
import test from "node:test";

import { evaluateRestartSafety } from "./paperclip-restart-safety.mjs";

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

function mockFetch(routes) {
  return async (url) => {
    const path = new URL(url).pathname + new URL(url).search;
    const response = routes.get(path);
    if (!response) throw new Error(`unexpected request ${path}`);
    return response;
  };
}

test("allows restart only when every company is idle", async () => {
  const routes = new Map([
    ["/api/companies", jsonResponse([{ id: "alpha" }, { id: "beta" }])],
    [
      "/api/companies/alpha/live-runs?limit=1",
      jsonResponse([]),
    ],
    [
      "/api/companies/beta/live-runs?limit=1",
      jsonResponse([]),
    ],
  ]);

  assert.deepEqual(
    await evaluateRestartSafety({ fetchImpl: mockFetch(routes) }),
    { safe: true, reason: "idle" },
  );
});

test("refuses restart when queued or running work exists", async () => {
  const routes = new Map([
    ["/api/companies", jsonResponse([{ id: "alpha" }])],
    [
      "/api/companies/alpha/live-runs?limit=1",
      jsonResponse([{ id: "run-1", status: "running" }]),
    ],
  ]);

  assert.deepEqual(
    await evaluateRestartSafety({ fetchImpl: mockFetch(routes) }),
    {
      safe: false,
      reason: "live_runs",
      companyId: "alpha",
      runId: "run-1",
      runStatus: "running",
    },
  );
});

test("fails closed when control-plane state cannot be proven", async () => {
  const routes = new Map([
    ["/api/companies", jsonResponse({ error: "unavailable" }, 503)],
  ]);

  assert.deepEqual(
    await evaluateRestartSafety({ fetchImpl: mockFetch(routes) }),
    {
      safe: false,
      reason: "state_unknown",
      error: "/companies returned HTTP 503",
    },
  );
});

test("fails closed on malformed live-run responses", async () => {
  const routes = new Map([
    ["/api/companies", jsonResponse([{ id: "alpha" }])],
    [
      "/api/companies/alpha/live-runs?limit=1",
      jsonResponse({ runs: [] }),
    ],
  ]);

  assert.deepEqual(
    await evaluateRestartSafety({ fetchImpl: mockFetch(routes) }),
    {
      safe: false,
      reason: "state_unknown",
      error: "live-runs for alpha did not return an array",
    },
  );
});
