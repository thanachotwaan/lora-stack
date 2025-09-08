export const cfg = () => ({
  db: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    user: process.env.DB_USER ?? 'postgres',
    pass: process.env.DB_PASS ?? 'postgres',
    name: process.env.DB_NAME ?? 'loragw',
  },
  adapter: {
    url: process.env.PY_ADAPTER_URL ?? 'http://127.0.0.1:8000',
    key: process.env.PY_API_KEY ?? '',
  },
});
