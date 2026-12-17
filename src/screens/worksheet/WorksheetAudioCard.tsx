/**
 * Плеер аудио задания (plan/new/test_builder.md, Tests 62, макеты L1–L3): play / пауза, полоса
 * времени без перемотки, «осталось N прослушиваний». Прослушивание засчитывается при play
 * с начала (onStart → worksheet-play); продолжение после паузы — то же прослушивание.
 * Уход из приложения и смена задания — пауза. Звучит только один плеер: новый ставит прежний на паузу.
 * liveOnly — плеера нет, «Аудио включит учитель».
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Headphones, Pause, Play, RotateCcw } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Button, ProgressBar } from '@/components/ui';
import { borderRadius, iconSize, spacing } from '@/constants';
import {
  audioA11yLabel,
  audioClock,
  audioLeft,
  audioLeftText,
  canStartAudio,
  type ViewAudio,
} from '@/services/worksheet';
import { loadAudioPlayer, type AudioPlayer } from '@/services/worksheetAudio';
import { log } from '@/utils/logger';

type State = 'idle' | 'loading' | 'playing' | 'paused';
type StartAudio = { (): Promise<boolean> };

/** Звучащий сейчас плеер — чтобы второй не играл поверх */
let current: { pause: () => void } | null = null;

export function WorksheetAudioCard({
  audio,
  played,
  src,
  onStart,
}: {
  audio: ViewAudio;
  /** Сколько раз уже включали (сервер + телефон) */
  played: number;
  /** Путь к скачанному файлу (или адрес в вебе); нет — файл не скачан */
  src: string | undefined;
  /** Новое прослушивание: false — сервер сказал, что их не осталось */
  onStart: StartAudio;
}) {
  const colors = useThemeColors();
  const [state, setState] = useState<State>('idle');
  const [pos, setPos] = useState(0);
  const player = useRef<AudioPlayer | null>(null);
  const me = useRef({ pause: () => {} });

  const pause = useCallback(() => {
    player.current?.pause();
    setState((s) => (s === 'playing' ? 'paused' : s));
  }, []);
  me.current.pause = pause;

  // Пауза при уходе из приложения; выгрузка при уходе со страницы
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') pause();
    });
    const self = me.current;
    return () => {
      sub.remove();
      if (current === self) current = null;
      player.current?.release();
      player.current = null;
    };
  }, [pause]);

  // Полоса времени, пока играет
  useEffect(() => {
    if (state !== 'playing') return undefined;
    const t = setInterval(() => {
      player.current
        ?.position()
        .then(setPos)
        .catch(() => undefined);
    }, 250);
    return () => clearInterval(t);
  }, [state]);

  const ended = useCallback(() => {
    setState('idle');
    setPos(0);
    if (current === me.current) current = null;
  }, []);

  const takeOver = () => {
    if (current && current !== me.current) current.pause();
    current = me.current;
  };

  const start = async () => {
    if (!src || !canStartAudio(audio, played)) return;
    setState('loading');
    try {
      if (!player.current) player.current = await loadAudioPlayer(src);
      const allowed = await onStart();
      if (!allowed) {
        setState('idle');
        return;
      }
      takeOver();
      setPos(0);
      player.current.restart(ended);
      setState('playing');
    } catch (e) {
      log.warn('Worksheet', 'audio play failed', e);
      setState('idle');
    }
  };

  const resume = () => {
    if (!player.current) return;
    takeOver();
    player.current.play(ended);
    setState('playing');
  };

  const label = audioA11yLabel(audio, played);
  const progress = audio.durationSec > 0 ? Math.min(100, (pos / audio.durationSec) * 100) : 0;

  if (audio.liveOnly) {
    return (
      <View
        style={[st.card, { backgroundColor: colors.surfaceMuted }]}
        accessible
        accessibilityLabel={label}
      >
        <View style={st.row}>
          <Headphones size={iconSize.s} color={colors.primary} />
          <Text variant="label" style={{ flex: 1 }}>
            Аудио включит учитель
          </Text>
          <Text variant="caption" color="secondary">
            {audioClock(audio.durationSec)}
          </Text>
        </View>
      </View>
    );
  }

  const left = audioLeft(audio, played);
  const canStart = canStartAudio(audio, played) && !!src;
  const startTitle =
    played === 0
      ? 'Слушать'
      : left === null
        ? 'Послушать ещё раз'
        : `Послушать ещё раз · осталось ${left}`;

  return (
    <View style={[st.card, { backgroundColor: colors.surfaceMuted }]} accessibilityLabel={label}>
      <View style={st.row}>
        <Headphones size={iconSize.s} color={colors.primary} />
        <Text variant="label" style={{ flex: 1 }}>
          Аудио
        </Text>
        <Text variant="caption" color="secondary">
          {`${audioClock(pos)} / ${audioClock(audio.durationSec)}`}
        </Text>
      </View>
      <ProgressBar progress={progress} />
      <View style={st.row}>
        {state === 'playing' ? (
          <Button
            title="Пауза"
            icon={Pause}
            variant="secondary"
            size="s"
            onPress={pause}
            accessibilityLabel="Пауза"
          />
        ) : state === 'paused' ? (
          <Button
            title="Продолжить"
            icon={Play}
            size="s"
            onPress={resume}
            accessibilityLabel="Продолжить аудио"
          />
        ) : (
          <Button
            title={canStart || !src ? startTitle : 'Прослушивания закончились'}
            icon={played === 0 ? Play : RotateCcw}
            size="s"
            variant={played === 0 ? 'primary' : 'secondary'}
            loading={state === 'loading'}
            disabled={!canStart}
            onPress={start}
            accessibilityLabel={label}
            accessibilityHint={
              played === 0 ? 'Прослушивание засчитается, перемотки нет' : undefined
            }
          />
        )}
        <Text variant="caption" color="secondary" style={{ flex: 1 }}>
          {!src ? 'Загружаем аудио…' : audioLeftText(audio, played)}
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: borderRadius.m, padding: spacing.m, gap: spacing.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
});
