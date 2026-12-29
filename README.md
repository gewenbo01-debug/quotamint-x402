# QuotaMint x402
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gewenbo01-debug-quotamint-x402-b788d07a/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gewenbo01-debug-quotamint-x402-b788d07a)


Zero-DB Ed25519-signed API capability keys (`QM1.<payload>.<sig>`), stateless edge rate-limit & LLM USD budget metering, Unkey/Stigg/Lago TCO calculator & 10-rule API metering CI gate via Base USDC x402 (`$0.002-$0.003`), Streamable HTTP MCP, and zero-network CLI.

## Links

- **Live:** [quotamint.psyverse.fun](https://quotamint.psyverse.fun)
- **Remote MCP:** `https://quotamint.psyverse.fun/mcp`
- **Glama Connector:** [glama.ai/mcp/connectors/io.github.gewenbo01-debug/quotamint-x402](https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/quotamint-x402)
- **GitHub:** [github.com/gewenbo01-debug/quotamint-x402](https://github.com/gewenbo01-debug/quotamint-x402)
- **All-105-Kit Bundle ($59):** [sovereign-ai.psyverse.fun](https://sovereign-ai.psyverse.fun)
- **Sovereign Payment:** [psyverse.fun/payment](https://psyverse.fun/payment)

## CLI & Local MCP (`npx`)

```bash
npx -y github:gewenbo01-debug/quotamint-x402 --stdio
npx -y github:gewenbo01-debug/quotamint-x402 --scan-dir .
npx -y github:gewenbo01-debug/quotamint-x402 --audit --sample
npx -y github:gewenbo01-debug/quotamint-x402 --mint --sample
```

## Paid x402 Endpoints (Base USDC `eip155:8453`)

- `POST /api/quota/audit` (`$0.002`) — 10-rule API key & metering gate (plaintext key storage, timing-unsafe comparison, `Math.random()` keys, unbounded LLM USD spend)
- `POST /api/quota/mint` (`$0.003`) — Ed25519-signed `QM1` capability key with tier, scopes, RPM, monthly token cap & USD budget cap + SHA-256 lookup digest
- `POST /api/quota/verify` (`$0.002`) — `<0.3ms` Ed25519 capability verification, CRL revocation, token-bucket/LLM budget enforcement & `x-ratelimit-*` headers
- `GET /api/quota/fixtures` (`$0.002`) — calibrated metering fixtures & Unkey/Stigg/Lago TCO benchmark
