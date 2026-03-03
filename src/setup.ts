#!/usr/bin/env node

import * as readline from "node:readline";
import { login, loadCredentials, clearCredentials } from "./auth.js";

const DEFAULT_BASE_URL = "https://healthnexus-sso.purplelab.com/api";

function createPrompt(): readline.Interface {
  return readline.createInterface({
    input: process.stdin,
    output: process.stderr,
  });
}

function ask(rl: readline.Interface, question: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(question, (answer: string) => {
      resolve(answer.trim());
    });
  });
}

function askHidden(rl: readline.Interface, question: string): Promise<string> {
  return new Promise((resolve) => {
    process.stderr.write(question);

    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    if (stdin.isTTY) {
      stdin.setRawMode(true);
    }

    let password = "";
    const onData = (ch: Buffer): void => {
      const c = ch.toString("utf8");
      if (c === "\n" || c === "\r" || c === "\u0004") {
        if (stdin.isTTY) {
          stdin.setRawMode(wasRaw ?? false);
        }
        stdin.removeListener("data", onData);
        process.stderr.write("\n");
        resolve(password);
      } else if (c === "\u0003") {
        // Ctrl+C
        process.exit(1);
      } else if (c === "\u007f" || c === "\b") {
        // Backspace
        password = password.slice(0, -1);
      } else {
        password += c;
      }
    };

    stdin.resume();
    stdin.on("data", onData);
  });
}

async function runSetup(): Promise<void> {
  console.error("╔══════════════════════════════════════════════╗");
  console.error("║   PurpleLab Provider Plugin — Setup          ║");
  console.error("╚══════════════════════════════════════════════╝");
  console.error();

  const existing = loadCredentials();
  if (existing) {
    console.error(`Currently logged in as: ${existing.username}`);
    console.error();
  }

  const rl = createPrompt();

  try {
    const baseUrl = await ask(
      rl,
      `PurpleLab API URL [${DEFAULT_BASE_URL}]: `
    );
    const resolvedUrl = baseUrl || DEFAULT_BASE_URL;

    const username = await ask(rl, "Username (email): ");
    if (!username) {
      console.error("Error: Username is required.");
      process.exit(1);
    }

    const password = await askHidden(rl, "Password: ");
    if (!password) {
      console.error("Error: Password is required.");
      process.exit(1);
    }

    console.error();
    console.error("Authenticating with PurpleLab...");

    const credentials = await login(resolvedUrl, username, password);

    console.error();
    console.error(`Success! Logged in as ${credentials.username}`);
    console.error(`Credentials saved to ~/.purplelab/credentials.json`);
    console.error();
    console.error("You can now use this plugin with Claude. Add it to your");
    console.error("Claude Desktop config or Claude Code MCP settings:");
    console.error();
    console.error("  Claude Desktop (~/.claude/claude_desktop_config.json):");
    console.error("  {");
    console.error('    "mcpServers": {');
    console.error('      "purplelab": {');
    console.error('        "command": "npx",');
    console.error(
      '        "args": ["purplelab-provider-plugin"]'
    );
    console.error("      }");
    console.error("    }");
    console.error("  }");
    console.error();
    console.error("  Claude Code (.mcp.json in project root):");
    console.error("  {");
    console.error('    "mcpServers": {');
    console.error('      "purplelab": {');
    console.error('        "command": "npx",');
    console.error(
      '        "args": ["purplelab-provider-plugin"]'
    );
    console.error("      }");
    console.error("    }");
    console.error("  }");
  } catch (error) {
    console.error();
    console.error(
      `Authentication failed: ${error instanceof Error ? error.message : error}`
    );
    process.exit(1);
  } finally {
    rl.close();
  }
}

async function runLogout(): Promise<void> {
  clearCredentials();
  console.error("Logged out. Credentials removed.");
}

async function main(): Promise<void> {
  const command = process.argv[2];

  switch (command) {
    case "setup":
    case "login":
    case undefined:
      await runSetup();
      break;
    case "logout":
      await runLogout();
      break;
    case "status": {
      const creds = loadCredentials();
      if (creds) {
        const expired = Date.now() >= creds.expiresAt;
        console.error(`Logged in as: ${creds.username}`);
        console.error(`API URL: ${creds.baseUrl}`);
        console.error(`Token status: ${expired ? "expired" : "valid"}`);
      } else {
        console.error("Not logged in.");
      }
      break;
    }
    default:
      console.error(`Unknown command: ${command}`);
      console.error("Usage: purplelab-provider-plugin [setup|logout|status]");
      process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
