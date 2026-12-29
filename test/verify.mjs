import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculateQuotaTco,
  generateQuotaFixtures,
  getSampleAudit,
  getSampleMint,
  getSampleVerify,
  lintQuotaPipeline,
  mintQuotaKey,
  validateQuotaInput,
  verifyQuotaToken,
} from "../src/quotaEngine.js";
import { routeRequest } from "../src/router.js";
import { buildZipBuffer, evaluateTransferReceipt, signKitToken, verifyKitToken } from "../src/txVerifier.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// 1. Ed25519 QM1 capability mint + verify + CRL/scope/RPM/USD-budget denials
const minted = mintQuotaKey({
  tenantId: "tenant_test_01",
  tier: "pro",
  scopes: ["read:all", "infer:pro"],
  rpmLimit: 10,
  monthlyTokenCap: 10000,
  usdBudgetCents: 100,
});
assert.equal(minted.ok, true);
assert.ok(minted.token.startsWith("qm_live_QM1."));
assert.equal(minted.keyHashSha256.length, 64);

const allowCheck = verifyQuotaToken({
  token: minted.token,
  publicKeyPem: minted.publicKeyPem,
  requiredScope: "infer:pro",
  tokensRequested: 500,
  estimatedCostCents: 10,
  currentWindowHits: 2,
  currentMonthlyTokens: 1000,
  currentUsdCents: 20,
});
assert.equal(allowCheck.valid, true);
assert.equal(allowCheck.verdict, "ALLOW");
assert.equal(allowCheck.httpStatus, 200);
assert.equal(allowCheck.rateLimitHeaders["X-RateLimit-Remaining"], "7");

const blockedCheck = getSampleVerify("over_budget_or_revoked_key");
assert.equal(blockedCheck.valid, false);
assert.equal(blockedCheck.verdict, "BLOCK");
assert.ok(blockedCheck.denials.some((d) => d.code === "KEY_REVOKED"));
assert.ok(blockedCheck.denials.some((d) => d.code === "USD_BUDGET_EXCEEDED"));
assert.ok(blockedCheck.denials.some((d) => d.code === "RATE_LIMIT_EXCEEDED"));

// 2. 10-rule API metering lint + TCO calculator
const badAudit = getSampleAudit("leaked_raw_key_and_unbounded_llm");
assert.equal(badAudit.verdict, "BLOCK");
assert.ok(badAudit.findings.some((f) => f.ruleId === "QTA-01"));
assert.ok(badAudit.findings.some((f) => f.ruleId === "QTA-02"));
assert.ok(badAudit.findings.some((f) => f.ruleId === "QTA-03"));
assert.ok(badAudit.findings.some((f) => f.ruleId === "QTA-04"));

const cleanAudit = getSampleAudit("clean_ed25519_capability_key");
assert.equal(cleanAudit.verdict, "ALLOW");
assert.equal(cleanAudit.riskScore, 0);

const tco = calculateQuotaTco({ activeKeys: 2500, monthlyRequestsMillions: 20, seats: 4 });
assert.equal(tco.ok, true);
assert.ok(tco.annualSavingsUsd > 4000);
assert.equal(validateQuotaInput({ codeText: "ok" }), null);
assert.equal(generateQuotaFixtures().fixturesCount, 4);

// 3. ZIP extraction & self-test + multi-chain ERC-20 receipt checks
const zipBuf = buildZipBuffer();
assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
const tmpZipDir = fs.mkdtempSync(path.join(os.tmpdir(), "quotamint-zip-"));
const zipPath = path.join(tmpZipDir, "kit.zip");
fs.writeFileSync(zipPath, zipBuf);
const unzipRes = spawnSync("unzip", ["-oq", zipPath, "-d", tmpZipDir], { encoding: "utf8" });
assert.equal(unzipRes.status, 0);
const selfTestRes = spawnSync(process.execPath, [path.join(tmpZipDir, "quotamint-metering-kit/self-test.mjs")], {
  encoding: "utf8",
});
assert.equal(selfTestRes.status, 0);
assert.ok(selfTestRes.stdout.includes("self-test OK"));
fs.rmSync(tmpZipDir, { recursive: true, force: true });

const tok = signKitToken({ txHash: "0x" + "e".repeat(64), chain: "base", symbol: "USDC", amountUsd: 19 });
assert.equal(verifyKitToken(tok).valid, true);
assert.equal(verifyKitToken(tok + "x").valid, false);

const arbReceipt = {
  status: "0x1",
  logs: [
    {
      address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
      topics: [
        "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        "0x" + "0".repeat(64),
        "0x000000000000000000000000240c74a953fc04fe8cd713c68b53e94d9b449f8c",
      ],
      data: "0x" + (19000000).toString(16).padStart(64, "0"),
    },
  ],
};
assert.equal(evaluateTransferReceipt({ receipt: arbReceipt, chainKey: "arbitrum", minUsd: 19 }).ok, true);

// 4. Live HTTP + 402-first + MCP + CLI checks
const server = http.createServer((req, res) => routeRequest(req, res));
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  const homeRes = await fetch(`${baseUrl}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes("dashboard.psyverse.fun/tracker.js"));

  const x402Audit = await fetch(`${baseUrl}/api/quota/audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sample: true }),
  });
  assert.equal(x402Audit.status, 402);
  assert.ok(x402Audit.headers.get("payment-required"));

  const x402Mint = await fetch(`${baseUrl}/api/quota/mint`, { method: "POST" });
  assert.equal(x402Mint.status, 402);

  const x402Verify = await fetch(`${baseUrl}/api/quota/verify`, { method: "POST" });
  assert.equal(x402Verify.status, 402);

  const x402Fix = await fetch(`${baseUrl}/api/quota/fixtures`);
  assert.equal(x402Fix.status, 402);

  const mcpListRes = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const mcpListJson = await mcpListRes.json();
  assert.equal(mcpListJson.result.tools.length, 4);
  assert.ok(mcpListJson.result.tools.every((t) => t.annotations?.readOnlyHint === true));

  for (const p of ["/api/health", "/api/sample/audit", "/api/sample/mint", "/api/sample/verify", "/api/sample/tco", "/.well-known/mcp.json", "/.well-known/x402.json", "/openapi.json", "/llms.txt", "/sitemap.xml", "/robots.txt", "/badge.svg", "/report", "/guides/unkey-alternative-stateless-api-keys"]) {
    const r = await fetch(`${baseUrl}${p}`);
    assert.equal(r.status, 200, `Expected 200 for ${p}`);
  }
} finally {
  server.close();
}

const cliRes = spawnSync(process.execPath, [path.join(ROOT, "bin/cli.mjs"), "--audit", "--sample"], {
  encoding: "utf8",
});
assert.equal(cliRes.status, 1);
assert.ok(cliRes.stdout.includes("QTA-01"));

const tcoCli = spawnSync(process.execPath, [path.join(ROOT, "bin/cli.mjs"), "--tco", "--keys", "2500"], {
  encoding: "utf8",
});
assert.equal(tcoCli.status, 0);
assert.ok(tcoCli.stdout.includes("annualSavingsUsd"));

console.log("ALL QUOTAMINT TESTS PASSED");
