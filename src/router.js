import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_URL,
  PAY_TO_ADDRESS,
  PRICING,
  QUOTAMINT_GUIDES,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import { buildLlmsTxt, buildMcpManifest, buildOpenApiSpec, buildX402Catalog } from "./discovery.js";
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
} from "./quotaEngine.js";
import { MCP_TOOLS, handleMcpRequest } from "./mcp.js";
import { renderBadgeSvg, renderGuidePage, renderHomePage, renderReportPage } from "./pages.js";
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  getKitManifest,
  verifyKitToken,
  verifyOnChainStablecoinOrder,
} from "./txVerifier.js";
import {
  buildCompactPaymentHeader,
  buildPaymentRequiredBody,
  encodeBase64Json,
  extractPaymentHeader,
  verifyAndSettleX402,
} from "./x402.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, Authorization",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
    ...extra,
  };
}

function sendRaw(req, res, statusCode, body, headers = {}) {
  res.writeHead(statusCode, corsHeaders(headers));
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(body);
}

function sendJson(req, res, statusCode, data, extraHeaders = {}) {
  sendRaw(req, res, statusCode, JSON.stringify(data, null, 2), {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
}

function sendHtml(req, res, statusCode, html) {
  sendRaw(req, res, statusCode, html, {
    "Content-Type": "text/html; charset=utf-8",
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function getBaseUrl(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (host.includes("quotamint.psyverse.fun")) return CANONICAL_URL;
  if (!host) return CANONICAL_URL;
  const proto =
    req.headers["x-forwarded-proto"] ||
    (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function handlePaidX402Route({
  req,
  res,
  baseUrl,
  amountAtomic,
  description,
  bazaarMeta,
  validateInput,
  runner,
}) {
  const resourceUrl = `${baseUrl}${new URL(req.url, baseUrl).pathname}`;
  const paymentPayload = extractPaymentHeader(req.headers);

  if (!paymentPayload) {
    const body = buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta });
    const encoded = encodeBase64Json(body);
    return sendJson(req, res, 402, body, {
      "PAYMENT-REQUIRED":
        encoded.length <= 8192 ? encoded : buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }),
    });
  }

  const inputError = validateInput ? validateInput() : null;
  if (inputError) return sendJson(req, res, 400, { error: inputError });

  let settled;
  try {
    settled = await verifyAndSettleX402({ paymentPayload, amountAtomic, resourceUrl, description });
  } catch (err) {
    return sendJson(req, res, 400, { error: err?.message || "Invalid payment payload" });
  }

  if (!settled.ok) {
    const body = {
      ...buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta }),
      verificationFailedReason: settled.reason,
    };
    const encoded = encodeBase64Json(body);
    return sendJson(req, res, 402, body, {
      "PAYMENT-REQUIRED":
        encoded.length <= 8192 ? encoded : buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }),
    });
  }

  const result = await runner();
  const receiptHeader = encodeBase64Json({
    success: true,
    payer: settled.payer,
    settlement: settled.settlement,
  });
  return sendJson(req, res, 200, { ...result, paymentSettled: true, payer: settled.payer }, {
    "PAYMENT-RESPONSE": receiptHeader,
    "X-PAYMENT-RESPONSE": receiptHeader,
  });
}

function servePublicAsset(req, res, filename, contentType) {
  const filePath = path.join(PUBLIC_DIR, filename);
  if (!fs.existsSync(filePath)) return false;
  const buf = fs.readFileSync(filePath);
  sendRaw(req, res, 200, buf, {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=3600",
  });
  return true;
}

export async function routeRequest(req, res) {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }

    const baseUrl = getBaseUrl(req);
    const parsedUrl = new URL(req.url || "/", baseUrl);
    const pathname = parsedUrl.pathname;

    if (pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      return sendHtml(req, res, 200, renderHomePage());
    }
    if (pathname === "/icon.svg" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "icon.svg", "image/svg+xml")) return;
    }
    if (pathname === "/og.png" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "og.png", "image/png")) return;
    }
    if (pathname === "/robots.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, `User-agent: *\nAllow: /\nSitemap: ${CANONICAL_URL}/sitemap.xml\n`, {
        "Content-Type": "text/plain; charset=utf-8",
      });
    }
    if (pathname === "/sitemap.xml" && (req.method === "GET" || req.method === "HEAD")) {
      const urls = [`${CANONICAL_URL}/`, ...QUOTAMINT_GUIDES.map((g) => `${CANONICAL_URL}/guides/${g.slug}`)];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${u}</loc></url>`)
        .join("\n")}\n</urlset>`;
      return sendRaw(req, res, 200, xml, { "Content-Type": "application/xml; charset=utf-8" });
    }
    if (pathname === "/llms.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, buildLlmsTxt(baseUrl), { "Content-Type": "text/plain; charset=utf-8" });
    }
    if (pathname === "/openapi.json" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildOpenApiSpec(baseUrl));
    }
    if ((pathname === "/.well-known/x402" || pathname === "/.well-known/x402.json") && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildX402Catalog(baseUrl));
    }
    if ((pathname === "/.well-known/mcp.json" || pathname === "/.well-known/mcp") && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildMcpManifest(baseUrl));
    }

    if (pathname.startsWith("/guides/") && (req.method === "GET" || req.method === "HEAD")) {
      const slug = pathname.replace("/guides/", "").replace(/\/+$/, "");
      const guide = QUOTAMINT_GUIDES.find((g) => g.slug === slug);
      if (guide) return sendHtml(req, res, 200, renderGuidePage(guide));
    }

    if (pathname === "/report" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "leaked_raw_key_and_unbounded_llm";
      return sendHtml(req, res, 200, renderReportPage(scenario, getSampleAudit(scenario)));
    }
    if (pathname === "/badge.svg" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "clean_ed25519_capability_key";
      return sendRaw(req, res, 200, renderBadgeSvg(getSampleAudit(scenario)), {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      });
    }

    if (pathname === "/api/health" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, {
        ok: true,
        service: SERVICE_NAME,
        serviceId: SERVICE_ID,
        version: SERVICE_VERSION,
        canonicalUrl: CANONICAL_URL,
        payTo: PAY_TO_ADDRESS,
        network: "eip155:8453",
        pricing: PRICING,
        mcpTools: MCP_TOOLS.length,
        kit: getKitManifest(),
      });
    }
    if (pathname === "/api/sample/audit" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "leaked_raw_key_and_unbounded_llm";
      return sendJson(req, res, 200, getSampleAudit(scenario));
    }
    if (pathname === "/api/sample/mint" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleMint());
    }
    if (pathname === "/api/sample/verify" && (req.method === "GET" || req.method === "HEAD")) {
      const scenario = parsedUrl.searchParams.get("scenario") || "clean_ed25519_capability_key";
      return sendJson(req, res, 200, getSampleVerify(scenario));
    }
    if (pathname === "/api/sample/tco" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, calculateQuotaTco());
    }
    if (pathname === "/api/sample-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const buf = buildSampleZipBuffer();
      return sendRaw(req, res, 200, buf, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="quotamint-sample-kit.zip"',
      });
    }

    if (pathname === "/api/preview" && req.method === "POST") {
      const body = await readJsonBody(req);
      const mode = body.mode || "audit";
      if (mode === "mint") return sendJson(req, res, 200, mintQuotaKey(body));
      if (mode === "verify") {
        if (body.token && body.publicKeyPem) return sendJson(req, res, 200, verifyQuotaToken(body));
        return sendJson(req, res, 200, getSampleVerify(body.scenario || "clean_ed25519_capability_key"));
      }
      if (mode === "tco") return sendJson(req, res, 200, calculateQuotaTco(body));
      const err = validateQuotaInput(body);
      if (err) return sendJson(req, res, 400, { error: err });
      if (body.codeText || body.keys) return sendJson(req, res, 200, lintQuotaPipeline(body));
      return sendJson(req, res, 200, getSampleAudit(body.scenario || "leaked_raw_key_and_unbounded_llm"));
    }

    if (pathname === "/api/verify-tx" && req.method === "POST") {
      const body = await readJsonBody(req);
      const result = await verifyOnChainStablecoinOrder({ chain: body.chain, txHash: body.txHash });
      return sendJson(req, res, result.status, result);
    }

    if (pathname === "/api/download-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const token = parsedUrl.searchParams.get("token") || "";
      const check = verifyKitToken(token);
      if (!check.valid) return sendJson(req, res, 403, { error: check.reason });
      const zipBuf = buildZipBuffer();
      return sendRaw(req, res, 200, zipBuf, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="quotamint-metering-kit-v1.0.zip"',
      });
    }

    if (pathname === "/api/quota/audit" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const sampleAudit = getSampleAudit("leaked_raw_key_and_unbounded_llm");
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.auditAtomic,
        description: "10-Rule API Key & LLM Budget Metering Gate ($0.002 Base USDC)",
        bazaarMeta: {
          method: "POST",
          name: "QuotaMint 10-Rule API Key & Metering Gate",
          bodyParams: {
            codeText: "if (req.headers['x-api-key'] === expected) { await openai.chat.completions.create({}); }",
            keys: [{ rawKey: "qm_live_demo", scopes: ["*"] }],
          },
          outputExample: {
            ok: true,
            verdict: sampleAudit.verdict,
            riskScore: sampleAudit.riskScore,
            readinessScore: sampleAudit.readinessScore,
            findingsCount: sampleAudit.findingsCount,
          },
        },
        validateInput: () => validateQuotaInput(body),
        runner: async () =>
          body.codeText || body.keys
            ? lintQuotaPipeline(body)
            : getSampleAudit(body.scenario || "leaked_raw_key_and_unbounded_llm"),
      });
    }

    if (pathname === "/api/quota/mint" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const sampleMint = getSampleMint();
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.mintAtomic,
        description: "Zero-DB Ed25519 Capability API Key Mint ($0.003 Base USDC)",
        bazaarMeta: {
          method: "POST",
          name: "QuotaMint Ed25519 Capability Key Mint",
          bodyParams: {
            tenantId: "tenant_acme_ai",
            tier: "pro",
            rpmLimit: 120,
            usdBudgetCents: 5000,
          },
          outputExample: {
            ok: true,
            algorithm: sampleMint.algorithm,
            maskedToken: sampleMint.maskedToken,
            keyHashSha256: sampleMint.keyHashSha256,
            tier: sampleMint.claims.tier,
          },
        },
        runner: async () => mintQuotaKey(body),
      });
    }

    if (pathname === "/api/quota/verify" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const sampleVerify = getSampleVerify("clean_ed25519_capability_key");
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.verifyAtomic,
        description: "Stateless Ed25519 Capability & Quota Verifier ($0.002 Base USDC)",
        bazaarMeta: {
          method: "POST",
          name: "QuotaMint Stateless Capability Verifier",
          bodyParams: {
            token: "qm_live_QM1.demo.sig",
            publicKeyPem: "-----BEGIN PUBLIC KEY-----...",
            requiredScope: "infer:pro",
            estimatedCostCents: 2,
          },
          outputExample: {
            ok: true,
            valid: sampleVerify.valid,
            verdict: sampleVerify.verdict,
            httpStatus: sampleVerify.httpStatus,
            rateLimitHeaders: sampleVerify.rateLimitHeaders,
          },
        },
        validateInput: () => validateQuotaInput(body),
        runner: async () => {
          if (body.token && body.publicKeyPem) return verifyQuotaToken(body);
          return getSampleVerify(body.scenario || "clean_ed25519_capability_key");
        },
      });
    }

    if (pathname === "/api/quota/fixtures" && (req.method === "GET" || req.method === "POST")) {
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.fixturesAtomic,
        description: "Calibrated API Metering & Unkey/Stigg TCO Fixtures ($0.002 Base USDC)",
        bazaarMeta: {
          method: "GET",
          name: "QuotaMint Metering Fixtures & Unkey/Stigg TCO",
          queryParams: { scenario: "all" },
          outputExample: {
            ok: true,
            fixturesCount: 4,
            sampleVerdict: "BLOCK",
            tcoAnnualSavingsUsd: 4913,
          },
        },
        runner: async () => generateQuotaFixtures(),
      });
    }

    if (pathname === "/mcp") {
      if (req.method === "GET" || req.method === "HEAD") {
        return sendJson(req, res, 200, {
          ok: true,
          transport: "streamable-http",
          service: SERVICE_ID,
          version: SERVICE_VERSION,
          tools: MCP_TOOLS,
        });
      }
      if (req.method === "POST") {
        const rpc = await readJsonBody(req);
        const reply = await handleMcpRequest(rpc, { baseUrl, headers: req.headers });
        if (reply === null) {
          res.writeHead(204, corsHeaders());
          res.end();
          return;
        }
        return sendJson(req, res, 200, reply);
      }
    }

    return sendJson(req, res, 404, { error: "Not found", path: pathname });
  } catch (err) {
    return sendJson(req, res, 500, { error: err?.message || "Internal server error" });
  }
}
