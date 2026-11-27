import fs from "fs";
import path from "path";

function loadEnvFile(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    const value = line
      .slice(eqIndex + 1)
      .trim()
      .replace(/^["']|["']$/g, "");

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

export const IS_PROD = process.env.NODE_ENV !== "development";

const DEFAULT_ROBOT_API_URL = IS_PROD
  ? "http://192.168.124.110:8050"
  : "http://127.0.0.1:8050";

export const ROBOT_API_URL = (
  process.env.ROBOT_API_URL || DEFAULT_ROBOT_API_URL
).replace(/\/+$/, "");

// Alias mantenido por compatibilidad con el resto del proyecto
export const BASE_URL = ROBOT_API_URL;

export const HTTP_SERVER_PORT = Number(process.env.HTTP_SERVER_PORT) || 4050;

export const ROBOT_REQUEST_TIMEOUT_MS =
  Number(process.env.ROBOT_REQUEST_TIMEOUT_MS) || 2500;

