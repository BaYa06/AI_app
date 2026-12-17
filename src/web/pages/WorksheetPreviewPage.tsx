/**
 * «Как у ученика» (plan/new/test_builder.md, Tests 11): весь тест в рамке телефона. Можно заполнить,
 * нажать «Проверить» и увидеть баллы — проверка в браузере теми же правилами, что у сервера,
 * ничего не сохраняется. «Другой ученик» — другой порядок вариантов A–D.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RotateCcw, Shuffle } from 'lucide-react-native';
import { spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { useQuery, navigate } from '../router';
import { WorksheetData } from '../data/worksheet';
import { useLoad } from '../useLoad';
import { ErrorPage, LoadingPage } from '../ui/states';
import { PageHeader, StatTile } from '../ui/kit';
import { StudentPhone, type Answers, type OrderRefs } from '../worksheet/StudentPhone';
import {
  listGaps,
  listUnits,
  questionsText,
  recommendedMinutes,
  scoreAnswers,
  studentView,
  type Gap,
} from '../worksheet/model';

export function WorksheetPreviewPage({ worksheetId }: { worksheetId: string }) {
  const query = useQuery();
  const ws = useLoad(() => WorksheetData.get(worksheetId), [worksheetId]);
  const [variantId, setVariantId] = useState(query.get('variant') ?? 'A');
  const [seed, setSeed] = useState(1);
  const [answers, setAnswers] = useState<Answers>({});
  const [checked, setChecked] = useState(false);

  const content = ws.data?.content;
  const variant = content?.variants.find((v) => v.id === variantId) ?? content?.variants[0];
  const view = useMemo(() => (variant ? studentView(variant, seed) : null), [variant, seed]);
  const gaps = useMemo(() => {
    const m = new Map<string, Gap>();
    for (const g of listGaps(variant)) m.set(g.gap.gap, g.gap);
    return m;
  }, [variant]);
  const orders = useMemo(() => {
    const m: OrderRefs = new Map();
    for (const u of listUnits(variant)) {
      if (u.order) m.set(u.id, { item: u.order, strict: !!u.ex.strict });
    }
    return m;
  }, [variant]);

  if (ws.error && !ws.data) return <ErrorPage error={ws.error} onRetry={ws.reload} />;
  if (!ws.data || !content || !variant || !view) return <LoadingPage />;

  const total = gaps.size + orders.size;
  const filled = [...gaps.keys(), ...orders.keys()].filter((id) => {
    const a = answers[id];
    return a && typeof a === 'object' ? a.w.length > 0 : String(a ?? '').trim() !== '';
  }).length;
  const score = checked ? scoreAnswers(variant, answers, content.lang) : null;
  const reset = () => {
    setAnswers({});
    setChecked(false);
  };

  return (
    <View>
      <PageHeader
        title="Как у ученика"
        subtitle={ws.data.title}
        back={{ label: 'Редактор', path: `/worksheets/${worksheetId}` }}
      />
      <View style={styles.layout}>
        <StudentPhone
          title={ws.data.title}
          mediaBaseUrl={ws.data.mediaBaseUrl ?? null}
          view={view}
          gaps={gaps}
          orders={orders}
          lang={content.lang}
          answers={answers}
          checked={checked}
          onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))}
        />
        <View style={styles.side}>
          {content.variants.length > 1 ? (
            <View style={styles.chips}>
              {content.variants.map((v) => (
                <Chip
                  key={v.id}
                  label={`Вариант ${v.id}`}
                  selected={v.id === variant.id}
                  onPress={() => {
                    setVariantId(v.id);
                    reset();
                  }}
                />
              ))}
            </View>
          ) : null}
          <Card style={{ gap: spacing.s }}>
            <Text variant="body" color="secondary">
              Так тест увидит ученик в приложении Flashly. Ответы здесь никуда не уходят — это
              проверка самого теста.
            </Text>
            <Text variant="body" color="secondary">
              {`${questionsText(gaps.size, orders.size)} · советуем ${recommendedMinutes(variant)} мин`}
            </Text>
            <Text variant="body" color="secondary">{`Заполнено ${filled} из ${total}`}</Text>
            <View style={styles.buttons}>
              {checked ? (
                <Button size="s" icon={RotateCcw} title="Заново" onPress={reset} />
              ) : (
                <Button size="s" title="Проверить" onPress={() => setChecked(true)} />
              )}
              <Button
                size="s"
                variant="secondary"
                icon={Shuffle}
                title="Другой ученик"
                onPress={() => {
                  setSeed((n) => n + 1);
                  reset();
                }}
              />
            </View>
            <Text variant="caption" color="secondary">
              «Другой ученик» — варианты A–D в другом порядке, как у соседа по парте.
            </Text>
          </Card>
          {score ? (
            <View style={styles.tiles}>
              <StatTile
                value={`${score.score}%`}
                label="Балл"
                tone={score.score >= 80 ? 'success' : score.score < 50 ? 'warning' : 'neutral'}
              />
              <StatTile
                value={`${String(score.points).replace('.', ',')} из ${score.maxPoints}`}
                label="Баллов за пропуски"
              />
            </View>
          ) : null}
          <Button
            variant="quiet"
            size="s"
            title="Вернуться в редактор"
            onPress={() => navigate(`/worksheets/${worksheetId}`)}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', gap: spacing.xl, alignItems: 'flex-start' },
  side: { flex: 1, maxWidth: 420, gap: spacing.m, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  buttons: { flexDirection: 'row', gap: spacing.s, flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', gap: spacing.s, alignSelf: 'stretch' },
});
