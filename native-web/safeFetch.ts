// safeFetch: запросы идут нативно (без ограничений CORS), прямо с телефона
async function safeFetchText(
  initialUrl: string,
  options: { accept?: string; bearerToken?: string } = {},
): Promise<{ text: string; finalUrl: string; status: number }> {
  let current = await assertSafeExternalUrl(initialUrl);
  const startOrigin = current.origin;
  for (let hop = 0; hop <= 3; hop++) {
    const headers: Record<string, string> = { 'User-Agent': 'TverSUPulse/2.1 (+https://lms.tversu.ru)', Accept: options.accept || 'application/json, text/calendar, text/plain;q=0.9' };
    // маркер доступа не уходит по незашифрованному каналу и на чужой сайт
    if (options.bearerToken) {
      if (current.protocol !== 'https:') throw new Error('Для ЛМС нужна ссылка https://.');
      if (current.origin === startOrigin) headers.Authorization = `Bearer ${options.bearerToken}`;
    }
    const r = await nativeGet(current.toString(), headers);
    if (r.error) throw new Error(r.error);
    if (r.status >= 300 && r.status < 400 && r.location) {
      current = await assertSafeExternalUrl(new URL(r.location, current).toString());
      continue;
    }
    return { text: r.text, finalUrl: current.toString(), status: r.status };
  }
  throw new Error('Слишком много перенаправлений при загрузке ссылки.');
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let u: URL;
  try { u = new URL(rawUrl); } catch { throw new Error('Некорректный формат ссылки.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Разрешены только ссылки http:// или https://.');
  return u;
}

