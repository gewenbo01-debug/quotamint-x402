import crypto from "node:crypto";

export function canonicalize(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) {
      out[key] = canonicalize(value[key]);
    }
  }
  return out;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

export function sha256Hex(input) {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function buildEd25519Keypair() {
  return crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

function getTierDefaults(tier = "pro") {
  const normalized = String(tier || "pro").toLowerCase();
  if (normalized === "free") {
    return {
      tier: "free",
      scopes: ["read:public", "infer:mini"],
      rpmLimit: 20,
      monthlyTokenCap: 100000,
      usdBudgetCents: 100,
    };
  }
  if (normalized === "enterprise") {
    return {
      tier: "enterprise",
      scopes: ["read:all", "write:jobs", "infer:pro", "batch:export"],
      rpmLimit: 1200,
      monthlyTokenCap: 50000000,
      usdBudgetCents: 50000,
    };
  }
  return {
    tier: "pro",
    scopes: ["read:all", "write:jobs", "infer:pro"],
    rpmLimit: 120,
    monthlyTokenCap: 5000000,
    usdBudgetCents: 5000,
  };
}

export function mintQuotaKey({
  tenantId = "tenant_acme_ai",
  tier = "pro",
  scopes = null,
  rpmLimit = null,
  monthlyTokenCap = null,
  usdBudgetCents = null,
  ttlDays = 30,
  keyPrefix = "qm_live_",
  jti = null,
  nowSec = Math.floor(Date.now() / 1000),
  privateKeyPem = null,
  publicKeyPem = null,
} = {}) {
  const t0 = performance.now();
  const defaults = getTierDefaults(tier);
  let priv = privateKeyPem;
  let pub = publicKeyPem;
  if (!priv) {
    const kp = buildEd25519Keypair();
    priv = kp.privateKey;
    pub = kp.publicKey;
  } else if (!pub) {
    pub = crypto.createPublicKey(priv).export({ type: "spki", format: "pem" });
  }

  const safePrefix = /^[a-z0-9_]{3,16}$/i.test(String(keyPrefix || "")) ? String(keyPrefix) : "qm_live_";
  const safeTtlDays = Math.max(1, Math.min(365, Number(ttlDays) || 30));
  const cleanScopes =
    Array.isArray(scopes) && scopes.length > 0
      ? scopes.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : defaults.scopes;

  const claims = {
    v: 1,
    jti: jti || `qt_${crypto.randomBytes(8).toString("hex")}`,
    tenantId: String(tenantId || "tenant_default").slice(0, 120),
    tier: defaults.tier,
    scopes: cleanScopes,
    rpmLimit: Math.max(1, Math.min(100000, Number(rpmLimit) || defaults.rpmLimit)),
    monthlyTokenCap: Math.max(1000, Math.min(1e10, Number(monthlyTokenCap) || defaults.monthlyTokenCap)),
    usdBudgetCents: Math.max(1, Math.min(1e8, Number(usdBudgetCents) || defaults.usdBudgetCents)),
    iat: Number(nowSec),
    exp: Number(nowSec) + safeTtlDays * 86400,
  };

  const b64 = Buffer.from(canonicalJson(claims), "utf8").toString("base64url");
  const sig = crypto.sign(null, Buffer.from(b64, "utf8"), priv).toString("base64url");
  const token = `${safePrefix}QM1.${b64}.${sig}`;
  const keyHashSha256 = sha256Hex(token);

  return {
    ok: true,
    algorithm: "Ed25519 + SHA-256 Digest",
    token,
    maskedToken: `${safePrefix}QM1...${sig.slice(-6)}`,
    keyHashSha256,
    claims,
    publicKeyPem: pub,
    latencyMs: Number((performance.now() - t0).toFixed(3)),
  };
}

export function verifyQuotaToken({
  token = "",
  publicKeyPem = "",
  requiredScope = null,
  tokensRequested = 0,
  estimatedCostCents = 0,
  currentWindowHits = 0,
  currentMonthlyTokens = 0,
  currentUsdCents = 0,
  revokedJtis = [],
  nowSec = Math.floor(Date.now() / 1000),
} = {}) {
  const t0 = performance.now();
  const raw = String(token || "").trim();
  const qmIdx = raw.indexOf("QM1.");
  if (qmIdx === -1 || !publicKeyPem) {
    return {
      ok: true,
      valid: false,
      verdict: "BLOCK",
      reason: "MALFORMED_OR_MISSING_KEY",
      httpStatus: 401,
      latencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const bodyPart = raw.slice(qmIdx);
  const parts = bodyPart.split(".");
  if (parts.length !== 3 || parts[0] !== "QM1") {
    return {
      ok: true,
      valid: false,
      verdict: "BLOCK",
      reason: "INVALID_QM1_STRUCTURE",
      httpStatus: 401,
      latencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const [, b64, sig] = parts;
  let sigValid = false;
  try {
    sigValid = crypto.verify(null, Buffer.from(b64, "utf8"), publicKeyPem, Buffer.from(sig, "base64url"));
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    return {
      ok: true,
      valid: false,
      verdict: "BLOCK",
      reason: "INVALID_SIGNATURE",
      httpStatus: 401,
      latencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  let claims;
  try {
    claims = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
  } catch {
    return {
      ok: true,
      valid: false,
      verdict: "BLOCK",
      reason: "CORRUPT_CLAIMS",
      httpStatus: 401,
      latencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const denials = [];
  let httpStatus = 200;

  if (Array.isArray(revokedJtis) && revokedJtis.includes(claims.jti)) {
    denials.push({ code: "KEY_REVOKED", message: `jti ${claims.jti} is in revocation CRL` });
    httpStatus = 403;
  }
  if (!claims.exp || Number(nowSec) >= Number(claims.exp)) {
    denials.push({ code: "KEY_EXPIRED", message: "Capability token exp has elapsed" });
    httpStatus = 401;
  }
  if (requiredScope && (!Array.isArray(claims.scopes) || !claims.scopes.includes(requiredScope))) {
    denials.push({ code: "SCOPE_DENIED", message: `Missing required scope '${requiredScope}'` });
    httpStatus = 403;
  }

  const rpmLimit = Number(claims.rpmLimit || 60);
  const nextHits = Number(currentWindowHits || 0) + 1;
  if (nextHits > rpmLimit) {
    denials.push({ code: "RATE_LIMIT_EXCEEDED", message: `RPM ${nextHits} exceeds cap ${rpmLimit}` });
    httpStatus = 429;
  }

  const nextTokens = Number(currentMonthlyTokens || 0) + Math.max(0, Number(tokensRequested || 0));
  if (claims.monthlyTokenCap && nextTokens > Number(claims.monthlyTokenCap)) {
    denials.push({
      code: "TOKEN_QUOTA_EXCEEDED",
      message: `Projected tokens ${nextTokens} exceed monthly cap ${claims.monthlyTokenCap}`,
    });
    if (httpStatus === 200) httpStatus = 402;
  }

  const nextUsdCents = Number(currentUsdCents || 0) + Math.max(0, Number(estimatedCostCents || 0));
  if (claims.usdBudgetCents && nextUsdCents > Number(claims.usdBudgetCents)) {
    denials.push({
      code: "USD_BUDGET_EXCEEDED",
      message: `Projected spend ${nextUsdCents}c exceeds USD budget ${claims.usdBudgetCents}c`,
    });
    if (httpStatus === 200) httpStatus = 402;
  }

  const remainingRpm = Math.max(0, rpmLimit - nextHits);
  const resetEpoch = Number(nowSec) + (60 - (Number(nowSec) % 60));
  const rateLimitHeaders = {
    "X-RateLimit-Limit": String(rpmLimit),
    "X-RateLimit-Remaining": String(remainingRpm),
    "X-RateLimit-Reset": String(resetEpoch),
    ...(httpStatus === 429 ? { "Retry-After": String(60 - (Number(nowSec) % 60)) } : {}),
  };

  return {
    ok: true,
    valid: denials.length === 0,
    verdict: denials.length === 0 ? "ALLOW" : "BLOCK",
    httpStatus,
    keyHashSha256: sha256Hex(raw),
    claims,
    usageProjection: {
      windowHitsAfter: nextHits,
      monthlyTokensAfter: nextTokens,
      usdCentsAfter: nextUsdCents,
      remainingUsdCents: Math.max(0, Number(claims.usdBudgetCents || 0) - nextUsdCents),
    },
    rateLimitHeaders,
    denials,
    latencyMs: Number((performance.now() - t0).toFixed(3)),
  };
}

export function lintQuotaPipeline({ codeText = "", keys = null } = {}) {
  const t0 = performance.now();
  const src = String(codeText || "");
  const keyRows = Array.isArray(keys) ? keys : [];
  const findings = [];

  const add = (ruleId, severity, points, title, detail, fix) => {
    findings.push({ ruleId, severity, points, title, detail, fix });
  };

  if (/\b(?:api_key|apiKey|secret_key)\s+(?:TEXT|VARCHAR)|INSERT\s+INTO\s+api_keys\b.*\brawKey\b/i.test(src) ||
      keyRows.some((k) => k && typeof k.rawKey === "string" && !k.keyHash)) {
    add(
      "QTA-01",
      "CRITICAL",
      30,
      "Plaintext API key storage detected",
      "Storing raw API keys in SQL tables or JSON rows without SHA-256 hashing leaks all active keys on read-only compromises.",
      "Store sha256(token) in key_hash and display the raw key once at mint time."
    );
  }

  if (/(?:apiKey|api_key|tokenHash|providedHash|expectedHash|secret|req\.headers\[[^\]]*(?:key|auth|token)[^\]]*\])\s*===?\s*(?:storedKey|stored|expected|req\.headers|apiKey|token)/i.test(src) &&
      !/timingSafeEqual/.test(src)) {
    add(
      "QTA-02",
      "HIGH",
      20,
      "Timing-unsafe === API key comparison",
      "Comparing secret keys or HMAC digests with === leaks prefix byte timing.",
      "Use crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)) with equal-length buffers."
    );
  }

  if (/Math\.random\s*\(\s*\).*(?:key|token|secret|api|jti)|(?:key|token|apiKey|secret|jti)[^\n]{0,60}Math\.random\s*\(/i.test(src)) {
    add(
      "QTA-03",
      "CRITICAL",
      25,
      "Predictable Math.random() key generation",
      "Math.random() PRNG states can be recovered to forge customer API keys.",
      "Use crypto.randomBytes(24) or Ed25519 capability signing via node:crypto."
    );
  }

  if (/sk_live_[A-Za-z0-9]{12,}|qm_live_[A-Za-z0-9._-]{16,}|pk_live_[A-Za-z0-9]{12,}/.test(src)) {
    add(
      "QTA-04",
      "CRITICAL",
      25,
      "Hardcoded live API credential in source",
      "Committed live key strings allow immediate unauthorized usage and billing drain.",
      "Load secrets via process.env or KMS and rotate the exposed credential immediately."
    );
  }

  if (/scopes\s*:\s*\[\s*["']\*["']\s*\]/.test(src) ||
      keyRows.some((k) => Array.isArray(k?.scopes) && k.scopes.includes("*"))) {
    add(
      "QTA-05",
      "HIGH",
      15,
      "Over-broad wildcard '*' capability scope",
      "Defaulting API keys to '*' grants full admin & billing access on every client integration.",
      "Require explicit least-privilege scopes like ['read:metrics', 'infer:pro']."
    );
  }

  if ((/openai|anthropic|chat\/completions|messages\.create|generateContent/i.test(src) &&
       !/(usdBudget|monthlyTokenCap|maxTokens|budgetCents|quota)/i.test(src)) ||
      keyRows.some((k) => k && k.usdBudgetCents === undefined && k.monthlyTokenCap === undefined)) {
    add(
      "QTA-06",
      "HIGH",
      20,
      "Unbounded LLM token or USD spend per key",
      "Upstream inference calls without per-key usdBudgetCents or monthlyTokenCap can drain accounts on agent loops.",
      "Enforce pre-flight usdBudgetCents and monthlyTokenCap inside signed QM1 claims."
    );
  }

  if (/429/.test(src) && !/Retry-After|X-RateLimit-Remaining/i.test(src)) {
    add(
      "QTA-07",
      "MEDIUM",
      10,
      "429 throttle missing Retry-After or X-RateLimit headers",
      "AI agent clients retry blindly without Retry-After / X-RateLimit-Remaining backoff hints.",
      "Emit X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, and Retry-After."
    );
  }

  if (/createApiKey|mintKey|issueKey/i.test(src) && !/prefix|qm_|sk_/.test(src)) {
    add(
      "QTA-08",
      "LOW",
      5,
      "API keys lack recognizable secret-scanning prefix",
      "Unprefixed opaque tokens evade GitHub Secret Scanning and automated git pre-commit hooks.",
      "Prefix issued tokens with a distinct identifier such as qm_live_."
    );
  }

  if (/QM1\.|jwt\.verify|verifyToken/i.test(src) && !/revoked|crl|jti/i.test(src)) {
    add(
      "QTA-09",
      "HIGH",
      15,
      "Stateless key verifier missing jti revocation check",
      "Without a jti CRL check, leaked capability keys remain valid until natural expiry.",
      "Check claims.jti against an edge revocation set before granting access."
    );
  }

  if ((/mint|sign/i.test(src) && !/\bexp\b|expiresAt|ttl/i.test(src)) ||
      keyRows.some((k) => k && !k.exp)) {
    add(
      "QTA-10",
      "MEDIUM",
      10,
      "Eternal API key without exp expiration TTL",
      "Non-expiring credentials accumulate unbounded blast radius over multi-year projects.",
      "Set explicit iat and exp claims (e.g., 30-90 days) on every minted capability key."
    );
  }

  const penalty = Math.min(100, findings.reduce((sum, f) => sum + f.points, 0));
  const readinessScore = Math.max(0, 100 - penalty);
  const verdict = findings.some((f) => f.severity === "CRITICAL" || f.severity === "HIGH") || readinessScore < 70
    ? "BLOCK"
    : "ALLOW";

  return {
    ok: true,
    verdict,
    riskScore: penalty,
    readinessScore,
    rulesChecked: 10,
    findingsCount: findings.length,
    findings,
    latencyMs: Number((performance.now() - t0).toFixed(3)),
  };
}

export function calculateQuotaTco({ activeKeys = 2500, monthlyRequestsMillions = 20, seats = 4 } = {}) {
  const keys = Math.max(10, Math.min(1000000, Number(activeKeys) || 2500));
  const reqM = Math.max(0.5, Math.min(5000, Number(monthlyRequestsMillions) || 20));
  const team = Math.max(1, Math.min(500, Number(seats) || 4));

  const unkeyMonthly = Math.round(50 + Math.max(0, keys - 250) * 0.04 + reqM * 2.5);
  const stiggLagoMonthly = Math.round(150 + team * 25 + reqM * 3);
  const redisMonthly = Math.round(40 + reqM * 1.5);
  const saasAnnualUsd = (unkeyMonthly + stiggLagoMonthly + redisMonthly) * 12;
  const quotamintAnnualUsd = 19;

  return {
    ok: true,
    inputs: { activeKeys: keys, monthlyRequestsMillions: reqM, seats: team },
    monthlyBreakdownUsd: {
      unkeyGateway: unkeyMonthly,
      stiggOrLagoMetering: stiggLagoMonthly,
      upstashRedis: redisMonthly,
      totalSaasMonthly: unkeyMonthly + stiggLagoMonthly + redisMonthly,
      quotamintSelfHostedMonthly: 0,
    },
    annualSaasUsd: saasAnnualUsd,
    quotamintOneTimeUsd: quotamintAnnualUsd,
    annualSavingsUsd: Math.max(0, saasAnnualUsd - quotamintAnnualUsd),
  };
}

export function validateQuotaInput(body = {}) {
  if (body.codeText !== undefined && typeof body.codeText !== "string") {
    return "codeText must be a string";
  }
  if (body.codeText && body.codeText.length > 524288) {
    return "codeText exceeds 512KB limit";
  }
  if (body.keys !== undefined && !Array.isArray(body.keys)) {
    return "keys must be an array";
  }
  return null;
}

export function getSampleAudit(scenario = "leaked_raw_key_and_unbounded_llm") {
  if (scenario === "clean_ed25519_capability_key") {
    return lintQuotaPipeline({
      codeText: `
        const keyHash = crypto.createHash("sha256").update(token).digest();
        if (!crypto.timingSafeEqual(keyHash, expectedHash)) return res.status(401).end();
        if (revokedJtis.has(claims.jti) || Date.now() / 1000 >= claims.exp) return res.status(403).end();
        if (projectedUsdCents > claims.usdBudgetCents) return res.status(402).end();
        res.setHeader("X-RateLimit-Remaining", String(remaining));
        res.setHeader("Retry-After", "12");
      `,
      keys: [{ keyHash: "sha256:abc", scopes: ["infer:pro"], usdBudgetCents: 5000, exp: 1893456000 }],
    });
  }

  return lintQuotaPipeline({
    codeText: `
      // Anti-pattern sample caught by QuotaMint
      CREATE TABLE api_keys (id SERIAL, rawKey TEXT NOT NULL);
      const token = "qm_live_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c";
      function createApiKey() { return Math.random().toString(36).slice(2); }
      if (req.headers["x-api-key"] === expected) {
        await openai.chat.completions.create({ model: "gpt-4.1", messages });
      }
      if (hits > 60) return res.status(429).json({ error: "slow down" });
    `,
    keys: [{ rawKey: "qm_live_demo123", scopes: ["*"] }],
  });
}

export function getSampleMint() {
  return mintQuotaKey({
    tenantId: "tenant_acme_ai",
    tier: "pro",
    scopes: ["read:all", "write:jobs", "infer:pro"],
    rpmLimit: 120,
    monthlyTokenCap: 5000000,
    usdBudgetCents: 5000,
    ttlDays: 30,
    nowSec: 1798542000,
  });
}

export function getSampleVerify(scenario = "clean_ed25519_capability_key") {
  const minted = getSampleMint();
  if (scenario === "over_budget_or_revoked_key") {
    return verifyQuotaToken({
      token: minted.token,
      publicKeyPem: minted.publicKeyPem,
      requiredScope: "admin:billing",
      tokensRequested: 400000,
      estimatedCostCents: 800,
      currentWindowHits: 125,
      currentMonthlyTokens: 4800000,
      currentUsdCents: 4600,
      revokedJtis: [minted.claims.jti],
      nowSec: 1798542010,
    });
  }
  return verifyQuotaToken({
    token: minted.token,
    publicKeyPem: minted.publicKeyPem,
    requiredScope: "infer:pro",
    tokensRequested: 1500,
    estimatedCostCents: 2,
    currentWindowHits: 4,
    currentMonthlyTokens: 120000,
    currentUsdCents: 350,
    revokedJtis: [],
    nowSec: 1798542010,
  });
}

export function generateQuotaFixtures() {
  const badAudit = getSampleAudit("leaked_raw_key_and_unbounded_llm");
  const blockedVerify = getSampleVerify("over_budget_or_revoked_key");
  const cleanVerify = getSampleVerify("clean_ed25519_capability_key");
  const tco = calculateQuotaTco({ activeKeys: 2500, monthlyRequestsMillions: 20, seats: 4 });
  return {
    ok: true,
    fixturesCount: 4,
    sampleVerdict: badAudit.verdict,
    tcoAnnualSavingsUsd: tco.annualSavingsUsd,
    fixtures: {
      leakedRawKeyAudit: badAudit,
      overBudgetOrRevokedVerify: blockedVerify,
      cleanCapabilityVerify: cleanVerify,
      unkeyStiggLagoTco: tco,
    },
  };
}
