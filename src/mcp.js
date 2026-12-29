import { CANONICAL_URL, PRICING, SERVICE_ID, SERVICE_NAME, SERVICE_VERSION } from "./config.js";
import {
  calculateQuotaTco,
  getSampleAudit,
  getSampleMint,
  getSampleVerify,
  lintQuotaPipeline,
  mintQuotaKey,
  validateQuotaInput,
  verifyQuotaToken,
} from "./quotaEngine.js";
import { buildPaymentRequiredBody, extractPaymentHeader, verifyAndSettleX402 } from "./x402.js";

const TOOL_LIST = [
  {
    name: "audit_quota_pipeline",
    description:
      "Deterministic 10-rule API key & usage metering CI gate catching plaintext DB keys, timing-unsafe ===, Math.random() entropy, missing Retry-After & unbounded LLM USD spend.",
    annotations: {
      title: "10-Rule API Key & Metering Audit",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        codeText: { type: "string", maxLength: 524288, description: "API auth, rate-limit, or billing code snippet" },
        keys: { type: "array", description: "Optional key metadata objects to audit for raw secrets, scope * or missing exp" },
        sample: { type: "boolean", description: "Return calibrated API metering failure sample" },
      },
    },
  },
  {
    name: "mint_quota_key",
    description:
      "Mint zero-DB Ed25519-signed QM1 capability API key with tier, scopes, RPM limit, monthly token cap, USD budget cap & SHA-256 lookup digest.",
    annotations: {
      title: "Zero-DB Ed25519 Capability Key Mint",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        tenantId: { type: "string", maxLength: 120, description: "Tenant or customer identifier" },
        tier: { type: "string", enum: ["free", "pro", "enterprise"], description: "Plan tier defaults" },
        scopes: { type: "array", items: { type: "string" }, description: "Least-privilege capability scopes" },
        rpmLimit: { type: "number", minimum: 1, maximum: 100000, description: "Requests per minute cap" },
        monthlyTokenCap: { type: "number", minimum: 1000, description: "Monthly LLM token cap" },
        usdBudgetCents: { type: "number", minimum: 1, description: "Monthly USD spend cap in cents" },
        ttlDays: { type: "number", minimum: 1, maximum: 365, description: "Expiration days" },
        sample: { type: "boolean", description: "Return calibrated sample capability key" },
      },
    },
  },
  {
    name: "verify_quota_token",
    description:
      "Verify Ed25519 QM1 capability token, CRL jti revocation, required scope, RPM throttle & LLM USD spend cap in <0.3ms, or compute Unkey/Stigg/Lago TCO savings.",
    annotations: {
      title: "Stateless Capability Verifier & Unkey TCO",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        token: { type: "string", maxLength: 16384, description: "QM1 capability key string" },
        publicKeyPem: { type: "string", maxLength: 16384, description: "Ed25519 SPKI public key PEM" },
        requiredScope: { type: "string", maxLength: 120, description: "Required scope to authorize" },
        tokensRequested: { type: "number", minimum: 0, description: "Projected LLM tokens for this call" },
        estimatedCostCents: { type: "number", minimum: 0, description: "Projected cost in USD cents" },
        currentWindowHits: { type: "number", minimum: 0, description: "Hits in current 60s window" },
        currentMonthlyTokens: { type: "number", minimum: 0, description: "Tokens used so far this month" },
        currentUsdCents: { type: "number", minimum: 0, description: "USD cents spent so far this month" },
        revokedJtis: { type: "array", items: { type: "string" }, description: "Revoked JTI CRL array" },
        activeKeys: { type: "number", minimum: 10, maximum: 1000000, description: "Active API keys for Unkey/Stigg TCO" },
        monthlyRequestsMillions: { type: "number", minimum: 0.5, maximum: 5000, description: "Monthly API requests (millions)" },
        sample: { type: "boolean", description: "Return calibrated capability verification sample" },
      },
    },
  },
  {
    name: "get_quotamint_health",
    description: "Check QuotaMint x402 service health, Base USDC treasury address & Ed25519 metering engine status.",
    annotations: {
      title: "QuotaMint Service Health",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

export const MCP_TOOLS = TOOL_LIST;

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function jsonRpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function runWithOptionalX402({ headers, baseUrl, pathname, amountAtomic, description, runner }) {
  const paymentPayload = extractPaymentHeader(headers);
  if (paymentPayload) {
    const resourceUrl = `${baseUrl}${pathname}`;
    const settled = await verifyAndSettleX402({ paymentPayload, amountAtomic, resourceUrl, description });
    if (!settled.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(buildPaymentRequiredBody({ amountAtomic, resourceUrl, description })) }],
      };
    }
  }
  const output = await runner();
  return {
    content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
  };
}

export async function handleMcpRequest(rpc, { baseUrl = CANONICAL_URL, headers = {} } = {}) {
  if (!rpc || typeof rpc !== "object") {
    return jsonRpcError(null, -32600, "Invalid JSON-RPC request");
  }

  const { id, method, params } = rpc;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: SERVICE_ID, version: SERVICE_VERSION },
    });
  }

  if (method === "ping") {
    return jsonRpcResult(id, {});
  }

  if (method === "tools/list") {
    return jsonRpcResult(id, { tools: TOOL_LIST });
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};

    if (toolName === "get_quotamint_health") {
      return jsonRpcResult(id, {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { ok: true, service: SERVICE_NAME, version: SERVICE_VERSION, canonicalUrl: CANONICAL_URL, pricing: PRICING },
              null,
              2
            ),
          },
        ],
      });
    }

    if (toolName === "audit_quota_pipeline") {
      const err = validateQuotaInput(args);
      if (err) {
        return jsonRpcResult(id, { isError: true, content: [{ type: "text", text: err }] });
      }
      const res = await runWithOptionalX402({
        headers,
        baseUrl,
        pathname: "/api/quota/audit",
        amountAtomic: PRICING.auditAtomic,
        description: "10-Rule API Key & LLM Budget Audit ($0.002 Base USDC)",
        runner: async () => (args.codeText || args.keys ? lintQuotaPipeline(args) : getSampleAudit("leaked_raw_key_and_unbounded_llm")),
      });
      return jsonRpcResult(id, res);
    }

    if (toolName === "mint_quota_key") {
      const res = await runWithOptionalX402({
        headers,
        baseUrl,
        pathname: "/api/quota/mint",
        amountAtomic: PRICING.mintAtomic,
        description: "Ed25519 QM1 Capability API Key Mint ($0.003 Base USDC)",
        runner: async () => (args.sample ? getSampleMint() : mintQuotaKey(args)),
      });
      return jsonRpcResult(id, res);
    }

    if (toolName === "verify_quota_token") {
      const res = await runWithOptionalX402({
        headers,
        baseUrl,
        pathname: "/api/quota/verify",
        amountAtomic: PRICING.verifyAtomic,
        description: "Stateless Capability Key & Quota Verifier ($0.002 Base USDC)",
        runner: async () => {
          if (args.activeKeys || args.monthlyRequestsMillions) return calculateQuotaTco(args);
          if (args.token && args.publicKeyPem) return verifyQuotaToken(args);
          return getSampleVerify("clean_ed25519_capability_key");
        },
      });
      return jsonRpcResult(id, res);
    }

    return jsonRpcError(id, -32601, `Unknown tool: ${toolName}`);
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}
