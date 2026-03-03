import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";

const CONFIG_DIR = path.join(os.homedir(), ".purplelab");
const CONFIG_FILE = path.join(CONFIG_DIR, "credentials.json");

export interface PurpleLabCredentials {
  baseUrl: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  username: string;
}

interface LoginResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

function ensureConfigDir(): void {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  }
}

export function saveCredentials(credentials: PurpleLabCredentials): void {
  ensureConfigDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(credentials, null, 2), {
    mode: 0o600,
  });
}

export function loadCredentials(): PurpleLabCredentials | null {
  if (!fs.existsSync(CONFIG_FILE)) {
    return null;
  }
  try {
    const data = fs.readFileSync(CONFIG_FILE, "utf-8");
    return JSON.parse(data) as PurpleLabCredentials;
  } catch {
    return null;
  }
}

export function clearCredentials(): void {
  if (fs.existsSync(CONFIG_FILE)) {
    fs.unlinkSync(CONFIG_FILE);
  }
}

export async function login(
  baseUrl: string,
  username: string,
  password: string
): Promise<PurpleLabCredentials> {
  const loginUrl = `${baseUrl}/auth/login`;

  const response = await fetch(loginUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    if (response.status === 401) {
      throw new Error("Invalid username or password.");
    }
    throw new Error(
      `Login failed (HTTP ${response.status}): ${errorBody || response.statusText}`
    );
  }

  const data = (await response.json()) as LoginResponse;

  const credentials: PurpleLabCredentials = {
    baseUrl,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    username,
  };

  saveCredentials(credentials);
  return credentials;
}

export async function refreshAccessToken(
  credentials: PurpleLabCredentials
): Promise<PurpleLabCredentials> {
  const refreshUrl = `${credentials.baseUrl}/auth/refresh`;

  const response = await fetch(refreshUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ refresh_token: credentials.refreshToken }),
  });

  if (!response.ok) {
    clearCredentials();
    throw new Error(
      "Session expired. Please run the setup command to log in again."
    );
  }

  const data = (await response.json()) as LoginResponse;

  const updated: PurpleLabCredentials = {
    ...credentials,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };

  saveCredentials(updated);
  return updated;
}

export async function getValidCredentials(): Promise<PurpleLabCredentials> {
  let credentials = loadCredentials();
  if (!credentials) {
    throw new Error(
      "Not authenticated. Run the setup command first:\n  npx purplelab-provider-plugin setup"
    );
  }

  // Refresh if token expires within 5 minutes
  const bufferMs = 5 * 60 * 1000;
  if (Date.now() >= credentials.expiresAt - bufferMs) {
    credentials = await refreshAccessToken(credentials);
  }

  return credentials;
}
