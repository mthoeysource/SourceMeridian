#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  searchProviders,
  getProvider,
  getProviderAffiliations,
  getProviderReferrals,
  getProviderClaims,
  getProviderPrescribing,
  getProviderQuality,
} from "./client.js";
import { loadCredentials } from "./auth.js";

const server = new McpServer({
  name: "purplelab-provider",
  version: "1.0.0",
});

function formatAsText(data: unknown): string {
  return JSON.stringify(data, null, 2);
}

async function handleToolError(
  fn: () => Promise<unknown>
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  try {
    const result = await fn();
    return {
      content: [{ type: "text", text: formatAsText(result) }],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
    };
  }
}

// --- Tool: search_providers ---
server.tool(
  "search_providers",
  "Search for healthcare providers in PurpleLab by name, NPI, specialty, location, or organization. Returns a paginated list of matching providers.",
  {
    name: z.string().optional().describe("Provider name to search for"),
    npi: z.string().optional().describe("National Provider Identifier (10-digit NPI)"),
    specialty: z.string().optional().describe('Medical specialty (e.g. "Cardiology")'),
    city: z.string().optional().describe("City where the provider practices"),
    state: z.string().optional().describe('Two-letter state code (e.g. "NY")'),
    zip: z.string().optional().describe("ZIP code of the provider location"),
    organization: z.string().optional().describe("Organization or facility name"),
    limit: z.number().optional().describe("Max results to return (default 20, max 100)"),
    offset: z.number().optional().describe("Results to skip for pagination (default 0)"),
  },
  async (params) => {
    return handleToolError(() => searchProviders(params));
  }
);

// --- Tool: get_provider ---
server.tool(
  "get_provider",
  "Get detailed information about a specific healthcare provider by NPI number, including demographics, taxonomy codes, affiliations, addresses, and summary metrics.",
  {
    npi: z.string().describe("The provider's 10-digit National Provider Identifier"),
  },
  async ({ npi }) => {
    return handleToolError(() => getProvider(npi));
  }
);

// --- Tool: get_provider_affiliations ---
server.tool(
  "get_provider_affiliations",
  "Get hospital and organization affiliations for a provider.",
  {
    npi: z.string().describe("The provider's 10-digit NPI number"),
  },
  async ({ npi }) => {
    return handleToolError(() => getProviderAffiliations(npi));
  }
);

// --- Tool: get_provider_referrals ---
server.tool(
  "get_provider_referrals",
  "Get referral patterns for a provider — who they refer to or who refers to them.",
  {
    npi: z.string().describe("The provider's 10-digit NPI number"),
    direction: z
      .enum(["incoming", "outgoing"])
      .optional()
      .describe('Referral direction (default: "outgoing")'),
    limit: z.number().optional().describe("Max referral patterns to return (default 20)"),
  },
  async ({ npi, direction, limit }) => {
    return handleToolError(() =>
      getProviderReferrals(npi, direction ?? "outgoing", limit ?? 20)
    );
  }
);

// --- Tool: get_provider_claims ---
server.tool(
  "get_provider_claims",
  "Get claims summary data for a provider, including total claims, top procedures, and payer mix.",
  {
    npi: z.string().describe("The provider's 10-digit NPI number"),
    period: z.string().optional().describe('Time period (e.g. "2024", "2023-Q4")'),
  },
  async ({ npi, period }) => {
    return handleToolError(() => getProviderClaims(npi, period));
  }
);

// --- Tool: get_provider_prescribing ---
server.tool(
  "get_provider_prescribing",
  "Get prescribing activity summary for a provider, including top drugs and claim counts.",
  {
    npi: z.string().describe("The provider's 10-digit NPI number"),
    period: z.string().optional().describe('Time period (e.g. "2024", "2023-Q4")'),
  },
  async ({ npi, period }) => {
    return handleToolError(() => getProviderPrescribing(npi, period));
  }
);

// --- Tool: get_provider_quality ---
server.tool(
  "get_provider_quality",
  "Get quality metrics and performance scores for a provider.",
  {
    npi: z.string().describe("The provider's 10-digit NPI number"),
  },
  async ({ npi }) => {
    return handleToolError(() => getProviderQuality(npi));
  }
);

// --- Start server ---
async function main(): Promise<void> {
  const credentials = loadCredentials();
  if (!credentials) {
    console.error(
      "ERROR: Not authenticated with PurpleLab. Run setup first:\n" +
        "  npx purplelab-provider-plugin setup\n" +
        "  -- or --\n" +
        "  npm run setup"
    );
    process.exit(1);
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
