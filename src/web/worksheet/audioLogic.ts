/**
 * Блок «Аудио» у задания в веб-редакторе (plan/new/test_builder.md, Tests 61, макеты LT1/LT2):
 * проверка файла, подписи, ошибки сервера, голоса говорящих. Без DOM — для тестов.
 */
import { pluralize } from '@/utils';
import * as V from '../../../api/_worksheet/voices.js';
import { LIMITS, splitSpeaker, type ExerciseAudio, type Lang } from './model';

export type AudioType = 'audio/mpeg' | 'audio/mp4';
export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export const AUDIO_ACCEPT = '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a';

/** Тип для подписанной ссылки: по типу файла из браузера, иначе по расширению */
export function audioFileType(file: { name: string; type: string }): AudioType | null {
  const t = (file.type || '').toLowerCase();
  if (t === 'audio/mpeg' || t === 'audio/mp3') return 'audio/mpeg';
  if (t === 'audio/mp4' || t === 'audio/x-m4a' || t === 'audio/m4a') return 'audio/mp4';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'm4a') return 'audio/mp4';
  return null;
}

/** Почему файл не подходит (null — подходит). durationSec — из браузера, null — не прочитали */
export function audioFileProblem(
  file: { name: string; type: string; size: number },
  durationSec: number | null
): string | null {
  if (!audioFileType(file)) return 'Нужен файл MP3 или M4A.';
  if (file.size > AUDIO_MAX_BYTES) return 'Файл больше 10 МБ. Сожми его или обрежь.';
  if (durationSec === null) return 'Не удалось прочитать файл. Попробуй другой MP3 или M4A.';
  if (durationSec > LIMITS.audioSec) {
    return `Аудио длиннее ${LIMITS.audioSec / 60} минут. Обрежь его.`;
  }
  return null;
}

/** 134 → «2:14» */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const PLAYS_OPTIONS: { value: ExerciseAudio['plays']; label: string }[] = [
  { value: 1, label: '1 раз' },
  { value: 2, label: '2 раза' },
  { value: null, label: 'Без ограничений' },
];

/** «Ученик слушает 2 раза» — подпись под плеером */
export function playsCaption(plays: ExerciseAudio['plays']): string {
  return plays === null
    ? 'Ученик слушает сколько угодно'
    : `Ученик слушает ${plays} ${pluralize(plays, 'раз', 'раза', 'раз')}`;
}

/** Подпись аудио у ученика («Как у ученика»): «2:14 · можно прослушать 2 раза» */
export function studentAudioCaption(a: {
  durationSec: number;
  plays: ExerciseAudio['plays'];
  liveOnly?: boolean;
}): string {
  const time = formatDuration(a.durationSec);
  if (a.liveOnly) return `${time} · аудио включит учитель`;
  if (a.plays === null) return `${time} · можно слушать сколько угодно`;
  return `${time} · можно прослушать ${a.plays} ${pluralize(a.plays, 'раз', 'раза', 'раз')}`;
}

/** Новое аудио на месте старого: настройки учителя сохраняем. script — текст озвучки */
export function nextAudio(
  prev: ExerciseAudio | undefined,
  file: { key: string; durationSec: number },
  script?: string
): ExerciseAudio {
  const out: ExerciseAudio = {
    key: file.key,
    durationSec: Math.max(1, Math.round(file.durationSec)),
    plays: prev ? prev.plays : 2,
  };
  const text = script ?? prev?.script;
  if (text?.trim()) out.script = text.trim().slice(0, LIMITS.audioScript);
  if (prev?.showScript && out.script) out.showScript = true;
  if (prev?.liveOnly) out.liveOnly = true;
  return out;
}

/** Правка настроек: пустой текст убирает и «текст в разборе» */
export function patchAudio(audio: ExerciseAudio, patch: Partial<ExerciseAudio>): ExerciseAudio {
  const out: ExerciseAudio = { ...audio, ...patch };
  if (!out.script?.trim()) {
    delete out.script;
    delete out.showScript;
  }
  if (!out.showScript) delete out.showScript;
  if (!out.liveOnly) delete out.liveOnly;
  return out;
}

export function audioUrl(base: string | null | undefined, key: string): string | null {
  return base ? `${base.replace(/\/+$/, '')}/${key}` : null;
}

/** Говорящие в тексте озвучки — по порядку появления */
export function scriptSpeakers(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const sp = splitSpeaker(line.trim());
    if (sp && !out.includes(sp.name)) out.push(sp.name);
  }
  return out;
}

export type VoiceOption = { id: string; label: string };

/** Голоса языка для выбора: «Katja, жен.» */
export function voiceOptions(lang: Lang): VoiceOption[] {
  const list = (V.voicesFor(lang) as string[] | null) ?? [];
  return list.map((id) => ({
    id,
    label: `${V.voiceName(id)}, ${V.MALE_VOICES.has(id) ? 'муж.' : 'жен.'}`,
  }));
}

/** Голоса по умолчанию — как раздаст сервер: говорящим со второго по кругу */
export function defaultVoices(lang: Lang, speakers: string[]): Record<string, string> {
  const list = (V.voicesFor(lang) as string[] | null) ?? [];
  const out: Record<string, string> = {};
  if (!list.length) return out;
  speakers.forEach((name, i) => {
    out[name] = list[(i + 1) % list.length];
  });
  return out;
}

/** Ошибка загрузки или озвучки → текст для учителя */
export function audioErrorText(serverError: string | undefined, status: number): string {
  switch (serverError) {
    case 'audio_limit':
      return 'Сегодня загружено уже 50 аудио — это предел на сутки. Попробуй завтра.';
    case 'audio_too_large':
      return 'Файл больше 10 МБ. Сожми его или обрежь.';
    case 'audio_type':
      return 'Нужен файл MP3 или M4A.';
    case 'tts_limit':
      return 'Лимит озвучки на этот месяц исчерпан. Загрузи готовый файл.';
    case 'azure_limit':
      return 'Лимит озвучки исчерпан. Загрузи готовый файл.';
    case 'text_too_long':
      return `Текст длиннее ${LIMITS.audioScript} знаков. Раздели его на два задания.`;
    case 'audio_too_long':
      return `Озвучка вышла длиннее ${LIMITS.audioSec / 60} минут. Сократи текст.`;
    case 'too_many_voices':
      return 'Слишком много смен голоса (больше 50). Раздели диалог на два задания.';
    case 'unsupported_lang':
      return 'Для языка теста озвучки нет. Загрузи готовый файл.';
    case 'empty_text':
      return 'Напиши текст, который нужно озвучить.';
    case 'upload_failed':
      return 'Файл не загрузился. Проверь интернет и попробуй ещё раз.';
    case 'tts_timeout':
      return 'Озвучка не успела. Попробуй ещё раз или сократи текст.';
    case 'audio_unavailable':
    case 'tts_not_configured':
      return 'Аудио сейчас недоступно. Попробуй позже.';
    default:
      return status === 0
        ? 'Нет связи с сервером. Проверь интернет.'
        : 'Не получилось. Попробуй ещё раз.';
  }
}

/** «Урок идёт» (Tests 63): «Задание 2 · Hören (вариант A, B)»; варианты — если их несколько */
export function liveAudioTitle(
  a: { exercise: number; title: string; variants: string[] },
  manyVariants: boolean
): string {
  const name = a.title ? ` · ${a.title}` : '';
  const vars = manyVariants ? ` (вариант ${a.variants.join(', ')})` : '';
  return `Задание ${a.exercise}${name}${vars}`;
}
