# PurpleLab Provider Plugin

A Claude MCP (Model Context Protocol) server plugin that gives Claude access to PurpleLab's HealthNexus provider data — covering 7M+ healthcare practitioners and 2M+ healthcare organizations.

## Prerequisites

- Node.js 18+
- A PurpleLab HealthNexus account with API access

## Setup

### 1. Install and build

```bash
npm install
npm run build
```

### 2. Log in to PurpleLab

Run the interactive setup to authenticate with your PurpleLab credentials:

```bash
npm run setup
```

You'll be prompted for:
- **PurpleLab API URL** — defaults to `https://healthnexus-sso.purplelab.com/api`
- **Username** — your PurpleLab email
- **Password** — entered securely (hidden input)

Credentials are stored locally at `~/.purplelab/credentials.json` (file permissions `600`). Tokens are automatically refreshed when they expire.

### 3. Configure Claude

**Claude Desktop** — add to `~/.claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "purplelab": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

**Claude Code** — add to `.mcp.json` in your project root:

```json
{
  "mcpServers": {
    "purplelab": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

## Available Tools

Once connected, Claude has access to these tools:

| Tool | Description |
|------|-------------|
| `search_providers` | Search providers by name, NPI, specialty, location, or organization |
| `get_provider` | Get detailed provider info (demographics, taxonomy, affiliations, addresses) |
| `get_provider_affiliations` | Get hospital and organization affiliations |
| `get_provider_referrals` | Get referral patterns (incoming or outgoing) |
| `get_provider_claims` | Get claims summary (procedures, payer mix, beneficiary counts) |
| `get_provider_prescribing` | Get prescribing activity (top drugs, claim counts) |
| `get_provider_quality` | Get quality metrics and performance scores |

## Example Prompts

Once the plugin is connected, you can ask Claude things like:

- "Find cardiologists in New York City"
- "Get detailed info on provider NPI 1234567890"
- "What are the referral patterns for Dr. Smith?"
- "Show me the prescribing activity for this provider"
- "What quality scores does this provider have?"
- "Which hospitals is this provider affiliated with?"

## Account Management

```bash
# Check login status
npm run status

# Log out (removes stored credentials)
npm run logout

# Re-login
npm run setup
```

## Project Structure

```
src/
  index.ts    — MCP server entry point
  auth.ts     — Authentication and credential management
  client.ts   — PurpleLab HealthNexus API client
  tools.ts    — MCP tool definitions
  setup.ts    — Interactive login/setup CLI
```

## Security

- Credentials are stored with restrictive file permissions (`chmod 600`)
- Passwords are never stored — only access/refresh tokens
- Tokens are automatically refreshed before expiration
- All API communication uses HTTPS
