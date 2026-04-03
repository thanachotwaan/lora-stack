export const config = {
  db: {
    host: Bun.env.DB_HOST ?? "127.0.0.1",
    port: Number(Bun.env.DB_PORT ?? 5432),
    user: Bun.env.DB_USER ?? "postgres",
    password: Bun.env.DB_PASS ?? "postgres",
    database: Bun.env.DB_NAME ?? "loragw",
  },
  adapter: {
    url: Bun.env.PY_ADAPTER_URL ?? "http://127.0.0.1:8000",
    key: Bun.env.PY_API_KEY ?? "",
  },
};
