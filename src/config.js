export const PORT = Number(process.env.PORT || 3000);
export const SERVICE_ID = "io.github.gewenbo01-debug/quotamint-x402";
export const SERVICE_NAME = "QuotaMint x402";
export const SERVICE_VERSION = "1.0.0";
export const CANONICAL_URL = "https://quotamint.psyverse.fun";
export const HUB_URL = "https://sovereign-ai.psyverse.fun";
export const PAYMENT_PORTAL = "https://psyverse.fun/payment";
export const PAYPAL_URL = "https://paypal.me/gewenbo888/19";
export const GITHUB_REPO_URL = "https://github.com/gewenbo01-debug/quotamint-x402";
export const GLAMA_CONNECTOR_URL = "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/quotamint-x402";
export const GLAMA_BADGE_URL = "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/quotamint-x402/badges/score.svg";

export const PAY_TO_ADDRESS = "0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C";
export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";

export const QUOTA_SIGNING_SECRET =
  process.env.QUOTA_SIGNING_SECRET || "quotamint-x402-v1-hmac-signing-key-gewenbo";

export const PRICING = {
  auditUsd: 0.002,
  auditAtomic: "2000",
  mintUsd: 0.003,
  mintAtomic: "3000",
  verifyUsd: 0.002,
  verifyAtomic: "2000",
  fixturesUsd: 0.002,
  fixturesAtomic: "2000",
  kitUsd: 19,
};

export const EVM_PAYMENT_CHAINS = {
  base: {
    id: "base",
    chainId: 8453,
    name: "Base Mainnet",
    rpc: process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com",
    tokens: { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
    decimals: 6,
    explorer: "https://basescan.org/tx/",
  },
  arbitrum: {
    id: "arbitrum",
    chainId: 42161,
    name: "Arbitrum One",
    rpc: process.env.ARBITRUM_RPC_URL || "https://arbitrum-one-rpc.publicnode.com",
    tokens: {
      USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    },
    decimals: 6,
    explorer: "https://arbiscan.io/tx/",
  },
  polygon: {
    id: "polygon",
    chainId: 137,
    name: "Polygon PoS",
    rpc: process.env.POLYGON_RPC_URL || "https://polygon-bor-rpc.publicnode.com",
    tokens: {
      USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
      USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    },
    decimals: 6,
    explorer: "https://polygonscan.com/tx/",
  },
  ethereum: {
    id: "ethereum",
    chainId: 1,
    name: "Ethereum Mainnet",
    rpc: process.env.ETH_RPC_URL || "https://ethereum-rpc.publicnode.com",
    tokens: {
      USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    },
    decimals: 6,
    explorer: "https://etherscan.io/tx/",
  },
  optimism: {
    id: "optimism",
    chainId: 10,
    name: "Optimism",
    rpc: process.env.OPTIMISM_RPC_URL || "https://mainnet.optimism.io",
    tokens: {
      USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
      USDT: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
    },
    decimals: 6,
    explorer: "https://optimistic.etherscan.io/tx/",
  },
};

export const SAMPLE_SCENARIOS = [
  { mode: "audit", scenario: "leaked_raw_key_and_unbounded_llm", label: "Plaintext Key Storage + Math.random() + Unbounded LLM Spend (BLOCK)" },
  { mode: "verify", scenario: "over_budget_or_revoked_key", label: "Over-Budget / Revoked / Scope-Denied QM1 Token Check (BLOCK)" },
  { mode: "mint", scenario: "ed25519_capability_key", label: "Mint Real Ed25519 Signed QM1 Capability Key & SHA-256 Digest" },
  { mode: "verify", scenario: "clean_ed25519_capability_key", label: "Verify Ed25519 QM1 Token + Token-Bucket + USD Cap in <0.3ms (ALLOW)" },
  { mode: "tco", scenario: "unkey_stigg_lago_scale", label: "Unkey ($150/mo) + Stigg/Lago ($250/mo) vs QuotaMint TCO Savings" },
];

export const QUOTAMINT_GUIDES = [
  {
    slug: "unkey-alternative-stateless-api-keys",
    title: "Unkey Alternative: Zero-DB Ed25519 Capability API Keys in Node.js",
    description:
      "Replace $50-$250/mo Unkey & remote key-verify roundtrips with <0.3ms Ed25519-signed QM1 capability tokens and SHA-256 revocation CRLs.",
    summary:
      "Hosted API key SaaS tools add 20-80ms network latency to every authenticated request and scale into $600-$3,000+/yr recurring bills; embedding tier, RPM, and spend caps directly inside an Ed25519-signed QM1 capability key verifies requests locally in <0.3ms.",
    competitor: "Unkey / Zuplo Hosted Key Gateways ($50-$250+/mo SaaS)",
    competitorRule:
      "Choose Unkey if you want a managed web portal for non-technical team members to rotate keys with zero code; choose QuotaMint whenever you want $0/mo fixed SaaS fees, <0.3ms edge verification, and deterministic LLM USD spend enforcement.",
    pitfalls: [
      "Storing raw plaintext API keys in Postgres instead of a one-way SHA-256 lookup hash, turning any read-only SQL leak into full tenant takeover.",
      "Using Math.random() or predictable UUIDv1 timestamps when minting customer API tokens.",
      "Comparing secret digests with === instead of crypto.timingSafeEqual, exposing timing side-channels.",
    ],
    rows: [
      ["Monthly SaaS Cost", "$0/mo self-hosted ($19 MIT kit or $0.002/call)", "$50-$250+/mo plus overage per active key/verification"],
      ["Edge Verification", "<0.3ms local Ed25519 verification in node:crypto", "External HTTP hop or regional cache warmup penalty"],
      ["LLM Budget Caps", "Signed monthlyTokenCap & usdBudgetCents inside QM1", "Requires separate billing/metering service integration"],
    ],
    faqs: [
      {
        q: "How do you revoke a stateless Ed25519 QM1 capability key immediately?",
        a: "Every QM1 token embeds a unique jti claim. Keep a tiny in-memory/edge CRL set of revoked jtis (only revoked keys, not all active keys) and expire old jtis automatically once token exp passes.",
      },
      {
        q: "Can developers still recognize leaked QuotaMint keys in GitHub Secret Scanning?",
        a: "Yes — QuotaMint issues keys with an explicit prefix like qm_live_ followed by QM1.<payload>.<sig>, while databases store only the SHA-256 digest.",
      },
    ],
  },
  {
    slug: "stigg-lago-usage-metering-alternative",
    title: "Stigg & Lago Alternative: Deterministic LLM Token & USD Spend Caps",
    description:
      "Enforce per-tenant token limits, RPM throttles, and hard USD spend ceilings for AI APIs without $150-$400/mo metering SaaS overhead.",
    summary:
      "AI wrappers and MCP backends go bankrupt overnight when a single leaked or looping API key burns through OpenAI/Anthropic credits before an async billing webhook fires; synchronous capability-bound budget checks stop runaway spend before the upstream LLM call.",
    competitor: "Stigg / Lago / Orb Usage Metering SaaS ($150-$400+/mo)",
    competitorRule:
      "Choose Stigg or Lago if you run complex enterprise contract pricing with 30+ custom invoice proration rules and CRM sync; choose QuotaMint if you need synchronous pre-flight token/USD caps and deterministic tier entitlements in pure Node.js.",
    pitfalls: [
      "Checking Stripe invoice status asynchronously hours after an agent loop burned $800 in upstream LLM tokens.",
      "Omitting monthlyTokenCap or usdBudgetCents from tier payloads so free-tier keys inherit unlimited inference.",
      "Hardcoding tier limits in scattered if/else blocks instead of signed capability claims.",
    ],
    rows: [
      ["Over-Budget Blocking", "Pre-flight synchronous BLOCK before LLM call", "Delayed async usage aggregation & post-hoc overage alerts"],
      ["Entitlement Model", "Signed scopes, rpmLimit, monthlyTokenCap, usdBudgetCents", "Remote GraphQL/REST entitlement lookup per API request"],
      ["Dependencies", "0 npm dependencies (pure node:crypto)", "Managed SaaS, ClickHouse/Kafka clusters, or webhook daemons"],
    ],
    faqs: [
      {
        q: "How does QuotaMint prevent race-condition budget overruns on concurrent requests?",
        a: "The edge middleware checks currentUsdCents + estimatedCostCents against usdBudgetCents before dispatching the upstream LLM request, rejecting excess bursts with HTTP 402/429.",
      },
      {
        q: "Does QuotaMint work with Stripe, PayPal, and Base USDC x402 billing?",
        a: "Yes — mint a QM1 capability key right after a Stripe Checkout webhook, PayPal IPN, or on-chain USDC receipt verification.",
      },
    ],
  },
  {
    slug: "upstash-ratelimit-token-bucket-edge",
    title: "Zero-Redis Token Bucket & Sliding-Window Quota Middleware in Node.js",
    description:
      "Implement deterministic per-key RPM rate limits and standard Retry-After / X-RateLimit-* headers without paying $40-$120/mo for Redis roundtrips.",
    summary:
      "Many single-region or serverless micro-APIs pay more for Redis connections than compute while still forgetting standard Retry-After and X-RateLimit-Remaining headers; QuotaMint pairs signed per-key RPM policies with a 35-line sliding-window & token-bucket evaluator.",
    competitor: "Upstash Ratelimit / Managed Redis Rate Limiters ($40-$120+/mo)",
    competitorRule:
      "Choose Upstash Redis when you must share strict sub-second global counters across 20+ distributed edge pops simultaneously; choose QuotaMint's in-process sliding-window + signed QM1 limits for single-node, FC/container, or regional APIs with zero Redis latency.",
    pitfalls: [
      "Returning generic 429 errors without X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, and Retry-After headers.",
      "Applying one global IP rate limit to all tenants instead of per-key tier limits embedded in signed credentials.",
      "Leaking unbounded in-memory rate-limit Maps without TTL bucket pruning.",
    ],
    rows: [
      ["Per-Request Overhead", "0 network hops (<0.1ms in-memory + <0.3ms Ed25519)", "1-2 Redis REST roundtrips per API call"],
      ["HTTP Compliance", "Emits X-RateLimit-Limit/Remaining/Reset + Retry-After", "Manual header wiring required"],
      ["Cost at 50M req/mo", "$0/mo self-hosted ($19 MIT kit)", "$50-$150+/mo Redis command billing"],
    ],
    faqs: [
      {
        q: "What HTTP headers should a production API return on 200 and 429 responses?",
        a: "Always include X-RateLimit-Limit, X-RateLimit-Remaining, and X-RateLimit-Reset on allowed responses, plus Retry-After (seconds) on 429 Too Many Requests.",
      },
      {
        q: "Can I upgrade a tenant's RPM limit without changing code?",
        a: "Yes — issue a new QM1 token with higher rpmLimit and usdBudgetCents; your edge verifier enforces the signed limits dynamically.",
      },
    ],
  },
  {
    slug: "timing-safe-api-key-hashing-guide",
    title: "How to Hash, Prefix & Revoke API Keys Without Timing Attacks",
    description:
      "Avoid plaintext API key leaks, timing-unsafe string comparisons, and wildcard scope bugs using SHA-256 digests and crypto.timingSafeEqual.",
    summary:
      "Over 40% of indie SaaS API key implementations either store raw keys in Postgres, generate tokens with weak entropy, or compare secrets with ===; QuotaMint enforces CSPRNG key generation, SHA-256 storage digests, and constant-time comparisons.",
    competitor: "DIY UUIDv4 + Plaintext SQL Column Authentication",
    competitorRule:
      "Choose DIY UUID lookup only for throwaway local prototypes; choose SHA-256 hashed, prefixed, timing-safe Ed25519 capability tokens as soon as external developers or paid agents call your API.",
    pitfalls: [
      "Comparing secret HMACs or API key hashes with === instead of crypto.timingSafeEqual.",
      "Granting default scopes: ['*'] or admin permissions on newly minted developer API keys.",
      "Issuing eternal API tokens with no exp timestamp, preventing automatic credential hygiene.",
    ],
    rows: [
      ["Storage Safety", "SHA-256 keyHash only; raw secret never persisted", "Plaintext key leaked on DB snapshot or backup"],
      ["Comparison Safety", "crypto.timingSafeEqual constant-time check", "Variable-time === vulnerable to timing probes"],
      ["Least Privilege", "Explicit scopes[] + max exp TTL enforced", "Default '*' wildcard or eternal validity"],
    ],
    faqs: [
      {
        q: "Should I use bcrypt or SHA-256 for high-throughput API keys?",
        a: "Use SHA-256 for high-entropy (>=256-bit) API keys and Ed25519 tokens; bcrypt is built for low-entropy human passwords and would throttle your API to ~10 req/sec per core.",
      },
      {
        q: "Why does QuotaMint enforce explicit scopes instead of wildcard '*'?",
        a: "Least-privilege scopes (such as read:metrics or infer:chat) contain blast radius if a frontend or CI worker key is exposed.",
      },
    ],
  },
  {
    slug: "ai-agent-spend-cap-entitlement-firewall",
    title: "10-Rule API Key & Usage Metering CI Gate for AI SaaS & MCP",
    description:
      "Automatically catch plaintext key storage, Math.random() entropy, missing rate-limit headers, and unbounded LLM spend before merging PRs.",
    summary:
      "One unguarded API route or leaked developer key can trigger a five-figure LLM bill in minutes; running QuotaMint's 10 deterministic static rules in GitHub Actions catches metering and key-hygiene flaws before production deploy.",
    competitor: "Manual Code Review / Generic Linters (ESLint)",
    competitorRule:
      "Choose ESLint for syntax and formatting; pair it with QuotaMint's 10 domain rules whenever your codebase issues API keys, verifies bearer tokens, or meters paid LLM/MCP endpoints.",
    pitfalls: [
      "Shipping raw sk_live_ or qm_live_ test keys inside repo fixtures or frontend bundles.",
      "Skipping exp expiration checks and CRL revocation lists in token verification middleware.",
      "Allowing AI routes to proxy upstream OpenAI/Anthropic calls without per-key token or USD caps.",
    ],
    rows: [
      ["Domain Rules", "10 deterministic API key, rate-limit & LLM budget rules", "0 metering or spend-cap checks in generic linters"],
      ["Runtime Speed", "<3ms offline CLI (--scan-dir .) with exit code 1 on BLOCK", "Manual security review taking hours per PR"],
      ["CI Integration", "Drop-in GitHub Action YAML included in $19 kit", "Custom regex scripts built from scratch"],
    ],
    faqs: [
      {
        q: "Can QuotaMint scan my repository offline inside GitHub Actions?",
        a: "Yes — run npx -y github:gewenbo01-debug/quotamint-x402 --scan-dir . with zero network calls and zero API keys.",
      },
      {
        q: "How does QuotaMint complement x402 per-call USDC micropayments?",
        a: "x402 handles anonymous agent pay-per-call settlement on Base USDC, while QuotaMint issues prepaid QM1 capability keys for high-frequency subscribers who want <0.3ms local verification.",
      },
    ],
  },
];
