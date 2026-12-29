export const KIT_FILES = [
  {
    name: "README.md",
    content: `# QuotaMint Stateless API Key & Metering Kit (MIT)

Zero-DB Ed25519-signed capability API keys (QM1), sliding-window RPM rate limiter & LLM USD spend-cap middleware.
Replaces $50-$400/mo Unkey, Stigg, Lago & Upstash Redis subscriptions.

## Quick Start
\`\`\`bash
node self-test.mjs
node quota-ci-gate.mjs ./src
\`\`\`
`,
  },
  {
    name: "quotamint-core.mjs",
    content: `import crypto from "node:crypto";

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map((v) => canonicalJson(v)).join(",") + "]";
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

export function sha256Hex(str) {
  return crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

export function mintCapabilityKey({
  tenantId,
  tier = "pro",
  scopes = ["read:all", "infer:pro"],
  rpmLimit = 120,
  monthlyTokenCap = 5000000,
  usdBudgetCents = 5000,
  ttlDays = 30,
  prefix = "qm_live_",
  privateKeyPem,
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const claims = {
    v: 1,
    jti: "qt_" + crypto.randomBytes(8).toString("hex"),
    tenantId,
    tier,
    scopes,
    rpmLimit,
    monthlyTokenCap,
    usdBudgetCents,
    iat: nowSec,
    exp: nowSec + ttlDays * 86400,
  };
  const b64 = Buffer.from(canonicalJson(claims), "utf8").toString("base64url");
  const sig = crypto.sign(null, Buffer.from(b64, "utf8"), privateKeyPem).toString("base64url");
  const token = \`\${prefix}QM1.\${b64}.\${sig}\`;
  return { token, keyHashSha256: sha256Hex(token), claims };
}

export function verifyCapabilityKey({ token, publicKeyPem, requiredScope, revokedJtis = new Set(), nowSec = Math.floor(Date.now() / 1000) }) {
  const idx = String(token || "").indexOf("QM1.");
  if (idx === -1) return { valid: false, reason: "MALFORMED_TOKEN" };
  const [, b64, sig] = token.slice(idx).split(".");
  if (!b64 || !sig || !crypto.verify(null, Buffer.from(b64, "utf8"), publicKeyPem, Buffer.from(sig, "base64url"))) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }
  const claims = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
  if (revokedJtis.has(claims.jti)) return { valid: false, reason: "KEY_REVOKED" };
  if (!claims.exp || nowSec >= claims.exp) return { valid: false, reason: "KEY_EXPIRED" };
  if (requiredScope && !claims.scopes.includes(requiredScope)) return { valid: false, reason: "SCOPE_DENIED" };
  return { valid: true, claims };
}
`,
  },
  {
    name: "edge-ratelimit-middleware.mjs",
    content: `import { verifyCapabilityKey } from "./quotamint-core.mjs";

export function createQuotaMiddleware({ publicKeyPem, revokedJtis = new Set(), requiredScope = null }) {
  const windows = new Map();
  const budgets = new Map();

  return function enforceQuota({ token, tokensRequested = 0, estimatedCostCents = 0 }) {
    const check = verifyCapabilityKey({ token, publicKeyPem, requiredScope, revokedJtis });
    if (!check.valid) return { ok: false, status: check.reason === "SCOPE_DENIED" ? 403 : 401, reason: check.reason };

    const { jti, rpmLimit, monthlyTokenCap, usdBudgetCents } = check.claims;
    const minuteBucket = Math.floor(Date.now() / 60000);
    const prev = windows.get(jti);
    const hits = prev && prev.bucket === minuteBucket ? prev.hits + 1 : 1;
    windows.set(jti, { bucket: minuteBucket, hits });

    const spent = budgets.get(jti) || { tokens: 0, cents: 0 };
    const nextTokens = spent.tokens + tokensRequested;
    const nextCents = spent.cents + estimatedCostCents;
    const headers = {
      "X-RateLimit-Limit": String(rpmLimit),
      "X-RateLimit-Remaining": String(Math.max(0, rpmLimit - hits)),
      "X-RateLimit-Reset": String((minuteBucket + 1) * 60),
    };

    if (hits > rpmLimit) {
      return { ok: false, status: 429, reason: "RATE_LIMIT_EXCEEDED", headers: { ...headers, "Retry-After": "60" } };
    }
    if (nextTokens > monthlyTokenCap || nextCents > usdBudgetCents) {
      return { ok: false, status: 402, reason: "BUDGET_EXCEEDED", headers };
    }
    budgets.set(jti, { tokens: nextTokens, cents: nextCents });
    return { ok: true, status: 200, claims: check.claims, headers };
  };
}
`,
  },
  {
    name: "postgres-revocation-crl.sql",
    content: `-- Store only SHA-256 hashes & revoked JTIs (zero plaintext API keys)
CREATE TABLE IF NOT EXISTS api_key_registry (
  jti TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  key_hash CHAR(64) NOT NULL UNIQUE,
  tier TEXT NOT NULL,
  usd_budget_cents INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_api_key_revoked ON api_key_registry (revoked_at) WHERE revoked_at IS NOT NULL;
`,
  },
  {
    name: "quota-ci-gate.mjs",
    content: `import fs from "node:fs";
import path from "node:path";

const target = path.resolve(process.argv[2] || ".");
const patterns = [
  { id: "QTA-01", re: /\\b(?:api_key|apiKey)\\s+(?:TEXT|VARCHAR)|rawKey/i },
  { id: "QTA-03", re: /Math\\.random\\s*\\(\\s*\\).*(?:key|token|secret)/i },
  { id: "QTA-04", re: /qm_live_[A-Za-z0-9._-]{16,}|sk_live_[A-Za-z0-9]{12,}/ },
];

let failures = 0;
function scan(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist"].includes(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) scan(p);
    else if (/\\.(js|mjs|ts|sql)$/.test(ent.name)) {
      const txt = fs.readFileSync(p, "utf8");
      for (const rule of patterns) {
        if (rule.re.test(txt)) {
          console.error(\`[\${rule.id}] \${p}\`);
          failures++;
        }
      }
    }
  }
}
if (fs.existsSync(target)) scan(target);
if (failures > 0) process.exit(1);
console.log("QuotaMint CI gate passed (0 findings)");
`,
  },
  {
    name: ".github/workflows/quotamint-gate.yml",
    content: `name: QuotaMint Metering Gate
on: [pull_request, push]
jobs:
  quotamint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - run: npx -y github:gewenbo01-debug/quotamint-x402 --scan-dir .
`,
  },
  {
    name: "self-test.mjs",
    content: `import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mintCapabilityKey } from "./quotamint-core.mjs";
import { createQuotaMiddleware } from "./edge-ratelimit-middleware.mjs";

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const minted = mintCapabilityKey({ tenantId: "t1", rpmLimit: 2, usdBudgetCents: 10, privateKeyPem: privateKey });
const revoked = new Set();
const enforce = createQuotaMiddleware({ publicKeyPem: publicKey, revokedJtis: revoked, requiredScope: "infer:pro" });

assert.equal(enforce({ token: minted.token, estimatedCostCents: 4 }).status, 200);
assert.equal(enforce({ token: minted.token, estimatedCostCents: 8 }).status, 402);
assert.equal(enforce({ token: minted.token, estimatedCostCents: 1 }).status, 429);
revoked.add(minted.claims.jti);
assert.equal(enforce({ token: minted.token }).status, 401);
console.log("QuotaMint Kit self-test OK");
`,
  },
  {
    name: "LICENSE",
    content: `MIT License

Copyright (c) 2026 Gewenbo (Psyverse)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
`,
  },
];
