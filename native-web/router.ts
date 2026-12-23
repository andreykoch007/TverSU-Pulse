// Мини-замена express: fetch('/api/...') обрабатывается внутри приложения.
export interface Request { ip?: string; body?: any }
export interface Response { status(code: number): Response; json(data: unknown): void }
type Handler = (req: Request, res: Response) => unknown;
const routes = new Map<string, Handler>();
export const app = {
  get: (p: string, h: Handler) => { routes.set('GET ' + p, h); },
  post: (p: string, h: Handler) => { routes.set('POST ' + p, h); },
};
const webFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith('/api/')) return webFetch(input, init);
  const handler = routes.get(`${(init?.method || 'GET').toUpperCase()} ${url.split('?')[0]}`);
  return new Promise<globalThis.Response>((resolve, reject) => {
    let code = 200;
    const res: Response = {
      status(c) { code = c; return this; },
      json(d) { resolve(new window.Response(JSON.stringify(d), { status: code, headers: { 'Content-Type': 'application/json' } })); },
    };
    if (!handler) return res.status(404).json({ error: 'Недоступно в приложении.' });
    Promise.resolve(handler({ ip: 'device', body: init?.body ? JSON.parse(String(init.body)) : {} }, res)).catch(reject);
  });
};
