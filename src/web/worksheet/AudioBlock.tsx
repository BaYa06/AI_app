/**
 * Блок «Аудио» у задания (plan/new/test_builder.md, Tests 61, макеты LT1/LT2).
 * Нет аудио — «Загрузить файл» (MP3 / M4A до 10 МБ и 10 минут) или «Озвучить текст» (голос на
 * каждого говорящего). Есть — плеер, «Заменить», «Убрать» и настройки: сколько раз слушать,
 * текст аудио в разборе, «На уроке включаю сам».
 * Длительность файла читает браузер. Байты идут прямо в R2 по подписанной ссылке.
 */
import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AudioLines, Headphones, Trash2, Upload } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Chip, Switch } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { WebApiError } from '../api';
import { WorksheetData } from '../data/worksheet';
import {
  AUDIO_ACCEPT,
  audioErrorText,
  audioFileProblem,
  audioFileType,
  audioUrl,
  defaultVoices,
  formatDuration,
  nextAudio,
  patchAudio,
  playsCaption,
  PLAYS_OPTIONS,
  scriptSpeakers,
  voiceOptions,
} from './audioLogic';
import { LIMITS, type ExerciseAudio, type Lang } from './model';

/** Длительность файла из браузера; null — не прочитали */
function readDuration(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = new Audio();
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

function errorText(e: unknown): string {
  return e instanceof WebApiError
    ? audioErrorText(e.serverError, e.status)
    : audioErrorText(undefined, -1);
}

export function AudioBlock({
  audio,
  worksheetId,
  mediaBaseUrl,
  lang,
  onChange,
}: {
  audio: ExerciseAudio | undefined;
  worksheetId: string;
  mediaBaseUrl: string | null;
  lang: Lang;
  onChange: (audio: ExerciseAudio | undefined) => void;
}) {
  const colors = useThemeColors();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<'upload' | 'tts' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Озвучка: открыта форма, текст и выбранные голоса говорящих
  const [tts, setTts] = useState<{ text: string; voices: Record<string, string> } | null>(null);
  // Ссылки на только что загруженные файлы (адрес R2 мог не прийти с тестом)
  const [fresh, setFresh] = useState<Record<string, string>>({});

  const upload = async (file: File) => {
    setError(null);
    const duration = await readDuration(file);
    const problem = audioFileProblem(file, duration);
    const type = audioFileType(file);
    if (problem || !type || duration === null) {
      setError(problem);
      return;
    }
    setBusy('upload');
    try {
      const t = await WorksheetData.uploadAudio(worksheetId, file, type);
      if (t.publicUrl) setFresh((f) => ({ ...f, [t.key]: t.publicUrl as string }));
      onChange(nextAudio(audio, { key: t.key, durationSec: duration }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const speak = async () => {
    if (!tts) return;
    setError(null);
    setBusy('tts');
    try {
      const r = await WorksheetData.tts({
        worksheetId,
        lang,
        text: tts.text,
        voices: tts.voices,
      });
      if (r.publicUrl) setFresh((f) => ({ ...f, [r.key]: r.publicUrl as string }));
      onChange(nextAudio(audio, r, tts.text));
      setTts(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const openTts = () => {
    const text = audio?.script ?? '';
    setTts({ text, voices: defaultVoices(lang, scriptSpeakers(text)) });
    setError(null);
  };

  const src = audio ? (fresh[audio.key] ?? audioUrl(mediaBaseUrl, audio.key)) : null;
  const speakers = tts ? scriptSpeakers(tts.text) : [];
  const voices = voiceOptions(lang);

  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <View style={styles.head}>
        <Headphones size={18} color={colors.textSecondary} />
        <Text variant="label">Аудио</Text>
        {audio ? (
          <Text variant="caption" color="secondary">
            {formatDuration(audio.durationSec)}
          </Text>
        ) : null}
      </View>

      {audio && !tts ? (
        <>
          {src
            ? React.createElement('audio', {
                src,
                controls: true,
                preload: 'none',
                style: { width: '100%' },
                'aria-label': 'Прослушать аудио задания',
              })
            : null}
          <View style={styles.row}>
            <Button
              variant="secondary"
              size="s"
              icon={Upload}
              title="Заменить файлом"
              loading={busy === 'upload'}
              disabled={!!busy}
              onPress={() => input.current?.click()}
            />
            <Button
              variant="secondary"
              size="s"
              icon={AudioLines}
              title={audio.script ? 'Озвучить заново' : 'Озвучить текст'}
              disabled={!!busy}
              onPress={openTts}
            />
            <Button
              variant="icon"
              icon={Trash2}
              background="none"
              accessibilityLabel="Убрать аудио"
              disabled={!!busy}
              onPress={() => onChange(undefined)}
            />
          </View>

          <Text variant="caption" color="secondary">
            Сколько раз можно слушать
          </Text>
          <View style={styles.row}>
            {PLAYS_OPTIONS.map((o) => (
              <Chip
                key={String(o.value)}
                label={o.label}
                selected={audio.plays === o.value}
                onPress={() => onChange(patchAudio(audio, { plays: o.value }))}
              />
            ))}
          </View>
          <Text variant="caption" color="secondary">
            {playsCaption(audio.plays)}. Перемотки нет; пауза не тратит прослушивание.
          </Text>

          <TextField
            label="Текст аудио"
            value={audio.script ?? ''}
            onChangeText={(script) => onChange(patchAudio(audio, { script }))}
            multiline
            maxLength={LIMITS.audioScript}
            placeholder="Что звучит в аудио — для разбора после сдачи"
            hint="Ученик до сдачи текст не видит"
          />
          <SettingRow
            label="Текст аудио в разборе"
            caption={
              audio.script?.trim()
                ? 'После сдачи ученик видит текст под аудио'
                : 'Сначала напиши текст аудио'
            }
            value={!!audio.showScript}
            disabled={!audio.script?.trim()}
            onChange={(v) => onChange(patchAudio(audio, { showScript: v }))}
          />
          <SettingRow
            label="На уроке включаю сам"
            caption="Аудио звучит из колонки на экране «Урок идёт». Такой тест выдаётся только «На уроке»"
            value={!!audio.liveOnly}
            onChange={(v) => onChange(patchAudio(audio, { liveOnly: v }))}
          />
        </>
      ) : null}

      {!audio && !tts ? (
        <View style={styles.row}>
          <Button
            variant="secondary"
            size="s"
            icon={Upload}
            title="Загрузить файл"
            loading={busy === 'upload'}
            disabled={!!busy}
            onPress={() => input.current?.click()}
          />
          <Button
            variant="secondary"
            size="s"
            icon={AudioLines}
            title="Озвучить текст"
            disabled={!!busy}
            onPress={openTts}
          />
          <Text variant="caption" color="secondary" style={{ flexBasis: '100%' }}>
            MP3 или M4A, до 10 МБ и 10 минут
          </Text>
        </View>
      ) : null}

      {tts ? (
        <View style={{ gap: spacing.s }}>
          <TextField
            label="Текст для озвучки"
            value={tts.text}
            onChangeText={(text) =>
              setTts((t) => {
                if (!t) return t;
                const names = scriptSpeakers(text);
                const auto = defaultVoices(lang, names);
                const kept: Record<string, string> = {};
                for (const n of names) kept[n] = t.voices[n] ?? auto[n];
                return { text, voices: kept };
              })
            }
            multiline
            maxLength={LIMITS.audioScript}
            placeholder={'Текст или диалог:\nKellner: Guten Tag!\nGast: Einen Kaffee, bitte.'}
            hint={`${tts.text.length} / ${LIMITS.audioScript}. Диалог — «Имя: реплика», у каждого свой голос`}
          />
          {voices.length === 0 ? (
            <Text variant="bodySmall" style={{ color: colors.warningText }}>
              Для языка теста озвучки нет. Загрузи готовый файл.
            </Text>
          ) : null}
          {speakers.map((name) => (
            <View key={name} style={styles.row}>
              <Text variant="bodySmall" style={{ minWidth: 90 }}>
                {name}
              </Text>
              {voices.map((v) => (
                <Chip
                  key={v.id}
                  label={v.label}
                  selected={tts.voices[name] === v.id}
                  onPress={() =>
                    setTts((t) => (t ? { ...t, voices: { ...t.voices, [name]: v.id } } : t))
                  }
                />
              ))}
            </View>
          ))}
          {speakers.length === 0 && voices.length ? (
            <Text variant="caption" color="secondary">
              {`Читает ${voices[0].label.split(',')[0]}. Для диалога начни строки с имени: «Anna: …»`}
            </Text>
          ) : null}
          <View style={styles.row}>
            <Button
              variant="quiet"
              tone="secondary"
              size="s"
              title="Отмена"
              disabled={busy === 'tts'}
              onPress={() => setTts(null)}
            />
            <Button
              size="s"
              title={busy === 'tts' ? 'Озвучиваем…' : 'Озвучить'}
              loading={busy === 'tts'}
              disabled={!tts.text.trim() || !voices.length || !!busy}
              onPress={speak}
            />
          </View>
        </View>
      ) : null}

      {error ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      {React.createElement('input', {
        ref: input,
        type: 'file',
        accept: AUDIO_ACCEPT,
        style: { display: 'none' },
        onChange: (e: { target: HTMLInputElement }) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) upload(file).catch(() => undefined);
        },
      })}
    </View>
  );
}

function SettingRow({
  label,
  caption,
  value,
  disabled,
  onChange,
}: {
  label: string;
  caption: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.setting}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body">{label}</Text>
        <Text variant="caption" color="secondary">
          {caption}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.m,
    padding: spacing.m,
    gap: spacing.s,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.s },
  setting: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
});
