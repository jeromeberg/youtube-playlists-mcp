import { google } from "googleapis";
export type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;
import * as fs from "fs";
import * as http from "http";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN_PATH = path.join(__dirname, "..", "tokens.json");
const CREDENTIALS_PATH = path.join(__dirname, "..", "credentials.json");

const SCOPES = [
  "https://www.googleapis.com/auth/youtube",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

export function loadCredentials(): { client_id: string; client_secret: string; redirect_uris: string[] } {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      `credentials.json not found at ${CREDENTIALS_PATH}.\n` +
      "Please follow README.md instructions."
    );
  }
  const raw = fs.readFileSync(CREDENTIALS_PATH, "utf-8");
  const parsed = JSON.parse(raw);
  const creds = parsed.installed || parsed.web;
  if (!creds) throw new Error("Invalid credentials.json");
  return creds;
}

export function createOAuthClient(): OAuth2Client {
  const creds = loadCredentials();
  return new google.auth.OAuth2(
    creds.client_id,
    creds.client_secret,
    "http://localhost:3000/oauth2"
  );
}

export function loadSavedTokens(client: OAuth2Client): boolean {
  if (!fs.existsSync(TOKEN_PATH)) return false;
  try {
    const tokens = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf-8"));
    client.setCredentials(tokens);
    // Refresh token if expired
    client.on("tokens", (newTokens) => {
      const current = client.credentials;
      const merged = { ...current, ...newTokens };
      fs.writeFileSync(TOKEN_PATH, JSON.stringify(merged, null, 2));
    });
    return true;
  } catch {
    return false;
  }
}

export async function authenticate(client: OAuth2Client): Promise<void> {
  if (loadSavedTokens(client)) {
    const creds = client.credentials;
    if (creds.access_token && (!creds.expiry_date || creds.expiry_date > Date.now() + 60000)) {
      return;
    }
    if (creds.refresh_token) {
      try {
        await client.refreshAccessToken();
        const tokens = client.credentials;
        fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
        return;
      } catch { }
    }
  }

  await runOAuthFlow(client);
}

async function runOAuthFlow(client: OAuth2Client): Promise<void> {
  const authUrl = client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
  });

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url!, "http://localhost:3000");
      if (url.pathname !== "/oauth2") {
        res.writeHead(404);
        res.end();
        return;
      }

      const code = url.searchParams.get("code");
      if (!code) {
        res.writeHead(400);
        res.end("Missing code");
        reject(new Error("No code in OAuth callback"));
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html><body><h2>Authentication successful!</h2></body></html>");
      server.close();

      try {
        const { tokens } = await client.getToken(code);
        client.setCredentials(tokens);
        fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
        resolve();
      } catch (err) {
        reject(err);
      }
    });

    server.listen(3000, () => {
      process.stderr.write(`\nOpen this URL to authenticate with YouTube:\n${authUrl}\n\n`);
      import("open").then(({ default: open }) => open(authUrl)).catch(() => {});
    });

    server.on("error", reject);
  });
}
