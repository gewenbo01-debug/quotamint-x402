#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import {
  calculateQuotaTco,
  generateQuotaFixtures,
  getSampleAudit,
  getSampleMint,
  getSampleVerify,
  lintQuotaPipeline,
  mintQuotaKey,
  verifyQuotaToken,
} from "../src/quotaEngine.js";
import { handleMcpRequest } from "../src/mcp.js";

const args = process.argv.slice(2);

function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--")) return args[idx + 1];
  return fallback;
}

if (args.includes("--stdio")) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const rpc = JSON.parse(trimmed);
      const reply = await handleMcpRequest(rpc);
      if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } })}\n`
      );
    }
  });
} else if (args.includes("--scan-dir")) {
  const rootDir = path.resolve(getArg("--scan-dir", "."));
  const files = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (["node_modules", ".git", ".next", "dist"].includes(ent.name)) continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.(js|mjs|ts|tsx|jsx|sql)$/.test(ent.name)) files.push(p);
    }
  }
  if (fs.existsSync(rootDir)) walk(rootDir);
  const combined = files.slice(0, 60).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const out = lintQuotaPipeline({ codeText: combined });
  console.log(JSON.stringify({ scannedFiles: files.length, ...out }, null, 2));
  if (out.verdict === "BLOCK") process.exitCode = 1;
} else if (args.includes("--audit")) {
  const target = getArg("--audit");
  if (args.includes("--sample") || !target) {
    const out = getSampleAudit("leaked_raw_key_and_unbounded_llm");
    console.log(JSON.stringify(out, null, 2));
    if (out.verdict === "BLOCK") process.exitCode = 1;
  } else {
    const text = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : target;
    const out = lintQuotaPipeline({ codeText: text });
    console.log(JSON.stringify(out, null, 2));
    if (out.verdict === "BLOCK") process.exitCode = 1;
  }
} else if (args.includes("--mint")) {
  if (args.includes("--sample")) {
    console.log(JSON.stringify(getSampleMint(), null, 2));
  } else {
    console.log(
      JSON.stringify(
        mintQuotaKey({
          tenantId: getArg("--tenant", "tenant_acme_ai"),
          tier: getArg("--tier", "pro"),
          rpmLimit: Number(getArg("--rpm", "120")),
          usdBudgetCents: Number(getArg("--cents", "5000")),
        }),
        null,
        2
      )
    );
  }
} else if (args.includes("--verify")) {
  if (args.includes("--sample")) {
    console.log(JSON.stringify(getSampleVerify("clean_ed25519_capability_key"), null, 2));
  } else {
    const token = getArg("--token", "");
    const pubPath = getArg("--pub", "");
    const publicKeyPem = pubPath && fs.existsSync(pubPath) ? fs.readFileSync(pubPath, "utf8") : pubPath;
    const out = verifyQuotaToken({
      token,
      publicKeyPem,
      requiredScope: getArg("--scope", null),
      estimatedCostCents: Number(getArg("--cents", "0")),
    });
    console.log(JSON.stringify(out, null, 2));
    if (!out.valid) process.exitCode = 1;
  }
} else if (args.includes("--tco")) {
  console.log(
    JSON.stringify(
      calculateQuotaTco({
        activeKeys: Number(getArg("--keys", "2500")),
        monthlyRequestsMillions: Number(getArg("--millions", "20")),
        seats: Number(getArg("--seats", "4")),
      }),
      null,
      2
    )
  );
} else if (args.includes("--fixtures")) {
  console.log(JSON.stringify(generateQuotaFixtures(), null, 2));
} else {
  console.log(`QuotaMint x402 CLI (https://quotamint.psyverse.fun)
Usage:
  quotamint-x402 --stdio
  quotamint-x402 --audit --sample
  quotamint-x402 --scan-dir .
  quotamint-x402 --mint --sample
  quotamint-x402 --verify --sample
  quotamint-x402 --tco --keys 2500 --millions 20
`);
}
