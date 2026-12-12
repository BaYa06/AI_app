/**
 * Платформа запроса по User-Agent — для админки (активные по Android / iPhone).
 * Приложение заголовок не задаёт, поэтому приходит стандартный от React Native:
 *   iPhone  — «Flashly/<сборка> CFNetwork/… Darwin/…» (NSURLSession);
 *   Android — «okhttp/4.x»;
 *   браузер — «Mozilla/…» (веб, в том числе Safari на iPhone).
 * Работает и на старых версиях приложения — релиз не нужен. Не узнали — null («неизвестно»).
 */
export function platformFromUserAgent(userAgent) {
  const ua = String(userAgent || '');
  if (/CFNetwork|Darwin\//i.test(ua)) return 'ios';
  if (/okhttp/i.test(ua)) return 'android';
  if (/Mozilla\//i.test(ua)) return 'web';
  return null;
}

export function platformFromRequest(req) {
  return platformFromUserAgent(req?.headers?.['user-agent']);
}
