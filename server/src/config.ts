export type ServerConfig = {
  databasePath: string;
  host: string;
  port: number;
  serverUploadToken: string;
  watchReadToken: string;
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadConfig(): ServerConfig {
  return {
    databasePath: process.env.DATABASE_PATH || "/data/quota.sqlite",
    host: process.env.HOST || "0.0.0.0",
    port: Number(process.env.PORT || "3000"),
    serverUploadToken: requiredEnv("SERVER_UPLOAD_TOKEN"),
    watchReadToken: requiredEnv("WATCH_READ_TOKEN")
  };
}
