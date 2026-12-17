/**
 * Голоса Azure Neural для озвучки аудио в тесте (plan/new/test_builder.md, Tests 60–61). Общий для
 * сервера (api/_ai/worksheet-tts.js) и веб-редактора (выбор голоса говорящему).
 * Первый — рассказчик; дальше чередуем женский и мужской, чтобы говорящих было легко различить.
 */
export const WORKSHEET_VOICES = {
  en: ['en-US-AvaNeural', 'en-US-AndrewNeural', 'en-US-EmmaNeural', 'en-US-BrianNeural'],
  de: ['de-DE-KatjaNeural', 'de-DE-ConradNeural', 'de-DE-AmalaNeural', 'de-DE-KillianNeural'],
  ru: ['ru-RU-SvetlanaNeural', 'ru-RU-DmitryNeural', 'ru-RU-DariyaNeural'],
  es: ['es-ES-ElviraNeural', 'es-ES-AlvaroNeural'],
  fr: ['fr-FR-DeniseNeural', 'fr-FR-HenriNeural'],
  it: ['it-IT-ElsaNeural', 'it-IT-DiegoNeural'],
  zh: ['zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural'],
  ja: ['ja-JP-NanamiNeural', 'ja-JP-KeitaNeural'],
  ko: ['ko-KR-SunHiNeural', 'ko-KR-InJoonNeural'],
  tr: ['tr-TR-EmelNeural', 'tr-TR-AhmetNeural'],
};

/** Мужские голоса — для подписи «муж.» в редакторе */
export const MALE_VOICES = new Set([
  'en-US-AndrewNeural',
  'en-US-BrianNeural',
  'de-DE-ConradNeural',
  'de-DE-KillianNeural',
  'ru-RU-DmitryNeural',
  'es-ES-AlvaroNeural',
  'fr-FR-HenriNeural',
  'it-IT-DiegoNeural',
  'zh-CN-YunxiNeural',
  'ja-JP-KeitaNeural',
  'ko-KR-InJoonNeural',
  'tr-TR-AhmetNeural',
]);

export function voicesFor(lang) {
  const base = String(lang || '')
    .toLowerCase()
    .split('-')[0];
  return WORKSHEET_VOICES[base] || null;
}

/** «de-DE-KatjaNeural» → «Katja» */
export function voiceName(voice) {
  return String(voice)
    .split('-')
    .slice(2)
    .join('-')
    .replace(/Neural$/, '');
}
