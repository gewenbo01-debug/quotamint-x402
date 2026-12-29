import {
  BASE_USDC_ADDRESS,
  CANONICAL_URL,
  GITHUB_REPO_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  PRICING,
  QUOTAMINT_GUIDES,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import { generateQuotaFixtures, getSampleAudit, getSampleMint, getSampleVerify } from "./quotaEngine.js";

function buildAccept(amountAtomic, description, resourceUrl) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(amountAtomic),
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      maxTimeoutSeconds: 120,
      extra: {
        name: "USD Coin",
        version: "2",
        resource: resourceUrl,
        description,
      },
    },
  ];
}

export function buildX402Catalog(baseUrl = CANONICAL_URL) {
  const endpoints = [
    {
      method: "POST",
      url: `${baseUrl}/api/quota/audit`,
      pricing: "$0.002 USDC (Base)",
      description:
        "10-rule API key & usage metering gate catching plaintext DB keys, timing-unsafe ===, Math.random() keys & unbounded LLM USD spend ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.auditAtomic,
        "10-Rule API Key & LLM Budget Metering Gate ($0.002 Base USDC)",
        `${baseUrl}/api/quota/audit`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/quota/mint`,
      pricing: "$0.003 USDC (Base)",
      description:
        "Mint zero-DB Ed25519-signed QM1 capability API key with tier, scopes, RPM, monthlyTokenCap, usdBudgetCents & SHA-256 digest ($0.003 Base USDC)",
      accepts: buildAccept(
        PRICING.mintAtomic,
        "Zero-DB Ed25519 Capability API Key Mint ($0.003 Base USDC)",
        `${baseUrl}/api/quota/mint`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/quota/verify`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Verify Ed25519 QM1 capability token, CRL revocation, scopes, RPM & LLM USD spend cap in <0.3ms with X-RateLimit headers ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.verifyAtomic,
        "Stateless Ed25519 Capability & Quota Verifier ($0.002 Base USDC)",
        `${baseUrl}/api/quota/verify`
      ),
    },
    {
      method: "GET",
      url: `${baseUrl}/api/quota/fixtures`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Generate calibrated API metering fixtures, signed capability checks & Unkey/Stigg/Lago TCO benchmark ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.fixturesAtomic,
        "Calibrated API Metering & Unkey/Stigg TCO Fixtures ($0.002 Base USDC)",
        `${baseUrl}/api/quota/fixtures`
      ),
    },
  ];

  return {
    version: "x402/2",
    x402Version: 2,
    service: `${SERVICE_NAME} — Zero-DB Ed25519 API Capability Keys & LLM Budget Metering`,
    payTo: PAY_TO_ADDRESS,
    network: "eip155:8453",
    sampleUrl: `${baseUrl}/api/sample/audit`,
    resources: endpoints.map((e) => e.url),
    accepts: endpoints[0].accepts,
    endpoints,
    discovery: {
      mcp: `${baseUrl}/mcp`,
      mcpManifest: `${baseUrl}/.well-known/mcp.json`,
      openapi: `${baseUrl}/openapi.json`,
      llms: `${baseUrl}/llms.txt`,
    },
    hub: HUB_URL,
  };
}

export function buildMcpManifest(baseUrl = CANONICAL_URL) {
  return {
    name: SERVICE_ID,
    displayName: SERVICE_NAME,
    version: SERVICE_VERSION,
    description:
      "Zero-DB Ed25519-signed API capability keys (QM1), stateless edge rate-limit & LLM USD budget metering, Unkey/Stigg TCO & 10-rule lint via x402 ($0.002), MCP & CLI.",
    url: baseUrl,
    remotes: [{ type: "streamable-http", url: `${baseUrl}/mcp` }],
    x402: {
      network: "eip155:8453",
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      endpoints: [
        { path: "/api/quota/audit", method: "POST", priceUsd: "0.002", amountAtomic: PRICING.auditAtomic },
        { path: "/api/quota/mint", method: "POST", priceUsd: "0.003", amountAtomic: PRICING.mintAtomic },
        { path: "/api/quota/verify", method: "POST", priceUsd: "0.002", amountAtomic: PRICING.verifyAtomic },
        { path: "/api/quota/fixtures", method: "GET", priceUsd: "0.002", amountAtomic: PRICING.fixturesAtomic },
      ],
    },
    repository: GITHUB_REPO_URL,
  };
}

export function buildOpenApiSpec(baseUrl = CANONICAL_URL) {
  const sampleAudit = getSampleAudit("leaked_raw_key_and_unbounded_llm");
  const sampleMint = getSampleMint();
  const sampleVerify = getSampleVerify("clean_ed25519_capability_key");
  const sampleFixtures = generateQuotaFixtures();

  return {
    openapi: "3.1.0",
    info: {
      title: SERVICE_NAME,
      version: SERVICE_VERSION,
      description:
        "Zero-DB Ed25519 API Capability Keys (QM1), Stateless Rate-Limit & LLM USD Budget Metering, Unkey/Stigg TCO Calculator & 10-Rule Lint via x402 ($0.002) & MCP.",
      contact: { name: "Psyverse", url: PAYMENT_PORTAL },
      "x-guidance": `1. Test FREE /api/health, /api/sample/audit, /api/sample/mint, /api/sample/verify, /api/sample/tco, or /mcp first. 2. Paid x402 routes require EIP-3009 Base USDC to ${PAY_TO_ADDRESS} via PAYMENT-SIGNATURE ($0.002-$0.003). 3. Self-host the $19 QuotaMint Kit via POST /api/verify-tx.`,
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health and endpoint pricing",
          security: [],
          responses: { "200": { description: "Healthy service status JSON" } },
        },
      },
      "/api/sample/audit": {
        get: {
          operationId: "getSampleQuotaAudit",
          summary: "Free calibrated 10-rule API key & metering audit sample",
          security: [],
          responses: {
            "200": {
              description: "Sample audit JSON",
              content: { "application/json": { example: sampleAudit } },
            },
          },
        },
      },
      "/api/sample/mint": {
        get: {
          operationId: "getSampleQuotaMint",
          summary: "Free calibrated Ed25519-signed QM1 capability key sample",
          security: [],
          responses: {
            "200": {
              description: "Sample minted QM1 key JSON",
              content: { "application/json": { example: sampleMint } },
            },
          },
        },
      },
      "/api/sample/verify": {
        get: {
          operationId: "getSampleQuotaVerify",
          summary: "Free calibrated <0.3ms capability key + quota verification sample",
          security: [],
          responses: {
            "200": {
              description: "Sample verification JSON",
              content: { "application/json": { example: sampleVerify } },
            },
          },
        },
      },
      "/api/quota/audit": {
        post: {
          operationId: "auditQuotaPipeline",
          summary: "Paid x402 ($0.002 Base USDC): 10-rule API key & LLM spend-cap gate",
          "x-payment-info": {
            protocols: ["x402"],
            pricingMode: "fixed",
            price: { amount: PRICING.auditAtomic, currency: "USDC", network: "eip155:8453" },
          },
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    codeText: { type: "string" },
                    keys: { type: "array", items: { type: "object" } },
                    scenario: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Paid audit report" },
            "402": { description: "Payment Required (x402 Base USDC)" },
          },
        },
      },
      "/api/quota/mint": {
        post: {
          operationId: "mintQuotaKey",
          summary: "Paid x402 ($0.003 Base USDC): mint Ed25519-signed QM1 capability key",
          "x-payment-info": {
            protocols: ["x402"],
            pricingMode: "fixed",
            price: { amount: PRICING.mintAtomic, currency: "USDC", network: "eip155:8453" },
          },
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tenantId: { type: "string" },
                    tier: { type: "string" },
                    scopes: { type: "array", items: { type: "string" } },
                    rpmLimit: { type: "number" },
                    monthlyTokenCap: { type: "number" },
                    usdBudgetCents: { type: "number" },
                    ttlDays: { type: "number" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Signed QM1 capability key + SHA-256 digest" },
            "402": { description: "Payment Required (x402 Base USDC)" },
          },
        },
      },
      "/api/quota/verify": {
        post: {
          operationId: "verifyQuotaToken",
          summary: "Paid x402 ($0.002 Base USDC): <0.3ms Ed25519 verify + CRL + RPM + USD cap check",
          "x-payment-info": {
            protocols: ["x402"],
            pricingMode: "fixed",
            price: { amount: PRICING.verifyAtomic, currency: "USDC", network: "eip155:8453" },
          },
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    token: { type: "string" },
                    publicKeyPem: { type: "string" },
                    requiredScope: { type: "string" },
                    tokensRequested: { type: "number" },
                    estimatedCostCents: { type: "number" },
                    currentWindowHits: { type: "number" },
                    currentMonthlyTokens: { type: "number" },
                    currentUsdCents: { type: "number" },
                    revokedJtis: { type: "array", items: { type: "string" } },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Capability verification & X-RateLimit header summary" },
            "402": { description: "Payment Required (x402 Base USDC)" },
          },
        },
      },
      "/api/quota/fixtures": {
        get: {
          operationId: "getQuotaFixtures",
          summary: "Paid x402 ($0.002 Base USDC): calibrated metering fixtures & Unkey/Stigg TCO benchmark",
          "x-payment-info": {
            protocols: ["x402"],
            pricingMode: "fixed",
            price: { amount: PRICING.fixturesAtomic, currency: "USDC", network: "eip155:8453" },
          },
          responses: {
            "200": {
              description: "Calibrated metering fixtures & TCO JSON",
              content: { "application/json": { example: sampleFixtures } },
            },
            "402": { description: "Payment Required (x402 Base USDC)" },
          },
        },
      },
    },
  };
}

export function buildLlmsTxt(baseUrl = CANONICAL_URL) {
  return `# ${SERVICE_NAME}
> Zero-DB Ed25519-signed API capability keys (QM1), stateless edge rate-limit & LLM USD budget metering, Unkey/Stigg/Lago TCO calculator & 10-rule CI gate.

## Free Verification & Playground Endpoints
- Service Health: ${baseUrl}/api/health
- Free Sample Audit: ${baseUrl}/api/sample/audit
- Free Sample Mint: ${baseUrl}/api/sample/mint
- Free Sample Verify: ${baseUrl}/api/sample/verify
- Free Unkey/Stigg TCO: ${baseUrl}/api/sample/tco
- Remote Streamable HTTP MCP: ${baseUrl}/mcp
- MCP Well-Known Manifest: ${baseUrl}/.well-known/mcp.json
- OpenAPI 3.1 Spec: ${baseUrl}/openapi.json
- x402 Catalog: ${baseUrl}/.well-known/x402.json

## Paid x402 Endpoints (Base USDC eip155:8453 -> ${PAY_TO_ADDRESS})
- POST ${baseUrl}/api/quota/audit ($0.002 USDC) — 10-rule API key & LLM spend-cap compliance audit
- POST ${baseUrl}/api/quota/mint ($0.003 USDC) — Ed25519-signed QM1 capability key mint + SHA-256 digest
- POST ${baseUrl}/api/quota/verify ($0.002 USDC) — <0.3ms Ed25519 verification + CRL + RPM + USD cap check
- GET ${baseUrl}/api/quota/fixtures ($0.002 USDC) — Calibrated metering & TCO fixtures

## Self-Host MIT Kit ($19) or All-105-Kit Bundle ($59)
- Self-Host Kit ($19, 8 MIT files): ${baseUrl}/#kit
- All-105-Kit Bundle ($59 vs $2,195): ${HUB_URL}
- CLI & Local stdio MCP: npx -y github:gewenbo01-debug/quotamint-x402 --stdio

## Developer Guides
${QUOTAMINT_GUIDES.map((g) => `- ${g.title}: ${baseUrl}/guides/${g.slug}`).join("\n")}
`;
}
