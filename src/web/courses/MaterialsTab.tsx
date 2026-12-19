/**
 * Курс → «Материалы» (plan/new/web_redesign.md, WebUI 6): что есть у курса и кто это учит.
 * Учебник курса — модули с переключателем «Открыт / Закрыт» (ученики видят только открытые);
 * свои наборы курса — с переключателем «Видят / Скрыт». У каждого — «учат N из M · прошли K».
 * Изменения сразу на экране, при ошибке возвращаются назад с понятным сообщением.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BookOpen, FolderOpen, Layers, Library } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar, Switch } from '@/components/ui/Controls';
import { EmptyState } from '@/components/ui/EmptyState';
import { toast } from '@/components/ui/Toast';
import type { CoursePlanBook, CoursePlanUnit } from '@/types/books';
import { MaterialsData, type OwnSet, type SetStat } from '../data/materials';
import { useLoad } from '../useLoad';
import { navigate } from '../router';
import { describeApiError } from '../api';
import { ErrorPage, LoadingPage, Centered } from '../ui/states';
import { ConfirmDialog } from '../ui/dialogs';
import { IconSquare, SectionLabel } from '../ui/kit';
import { openUnitsLabel, startedPct, studyLine, wordsLabel } from './materialsLogic';

type Props = { courseId: string; courseTitle: string; studentsTotal: number | null };

export function MaterialsTab({ courseId, courseTitle, studentsTotal }: Props) {
  const plan = useLoad(() => MaterialsData.plan(courseId), [courseId]);
  const own = useLoad(() => MaterialsData.ownSets(courseId), [courseId]);
  const stats = useLoad(() => MaterialsData.stats(courseId), [courseId]);

  // Переключатели меняем сразу, сервер догоняет; при ошибке возвращаем как было
  const [unitOpen, setUnitOpen] = useState<Record<string, boolean>>({});
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [detaching, setDetaching] = useState<CoursePlanBook | null>(null);
  const [detachBusy, setDetachBusy] = useState(false);

  const error = plan.error || own.error;
  if (error && !(plan.data && own.data)) {
    return (
      <ErrorPage
        error={error}
        onRetry={() => {
          plan.reload();
          own.reload();
        }}
      />
    );
  }
  if (!plan.data || !own.data) return <LoadingPage />;

  const statOf = new Map<string, SetStat>((stats.data ?? []).map((s) => [s.setId, s]));
  const books = plan.data.books;
  const sets = own.data;

  const toggleUnit = async (unit: CoursePlanUnit, next: boolean) => {
    if (pending[unit.id]) return;
    setPending((p) => ({ ...p, [unit.id]: true }));
    setUnitOpen((u) => ({ ...u, [unit.id]: next }));
    try {
      const saved = await MaterialsData.setUnitOpen(courseId, unit.id, next);
      setUnitOpen((u) => ({ ...u, [unit.id]: saved }));
      if (next) stats.reload();
    } catch (e) {
      setUnitOpen((u) => ({ ...u, [unit.id]: !next }));
      toast.error(`Не удалось сохранить. ${describeApiError(e)}`);
    } finally {
      setPending((p) => ({ ...p, [unit.id]: false }));
    }
  };

  const toggleSet = async (set: OwnSet, nextHidden: boolean) => {
    if (pending[set.id]) return;
    setPending((p) => ({ ...p, [set.id]: true }));
    setHidden((h) => ({ ...h, [set.id]: nextHidden }));
    try {
      await MaterialsData.setHidden(set.id, nextHidden);
      toast.success(nextHidden ? 'Набор скрыт от учеников' : 'Ученики видят набор');
      stats.reload();
    } catch (e) {
      setHidden((h) => ({ ...h, [set.id]: !nextHidden }));
      toast.error(`Не удалось сохранить. ${describeApiError(e)}`);
    } finally {
      setPending((p) => ({ ...p, [set.id]: false }));
    }
  };

  const detach = async () => {
    if (!detaching) return;
    setDetachBusy(true);
    try {
      await MaterialsData.detachBook(detaching.id, courseId);
      toast.success('Учебник отключён');
      setDetaching(null);
      plan.reload();
    } catch (e) {
      toast.error(`Не удалось отключить. ${describeApiError(e)}`);
    } finally {
      setDetachBusy(false);
    }
  };

  const openLibrary = () => navigate(`/library?course=${encodeURIComponent(courseId)}`);

  if (books.length === 0 && sets.length === 0) {
    return (
      <Centered>
        <EmptyState
          icon={FolderOpen}
          title="В курсе пока нет материалов"
          description="Подключите учебник или добавьте готовые наборы из библиотеки. Свои наборы, созданные в приложении Flashly, тоже появятся здесь."
          action={{ label: 'Открыть библиотеку', icon: Library, onPress: openLibrary }}
        />
      </Centered>
    );
  }

  return (
    <View style={styles.root}>
      {books.map((book) => {
        const isOpen = (u: CoursePlanUnit) => unitOpen[u.id] ?? u.isOpen;
        const openCount = book.units.filter(isOpen).length;
        return (
          <View key={book.id} style={styles.section}>
            <SectionLabel>Учебник курса</SectionLabel>
            <Card padding="none">
              <View style={styles.bookHead}>
                <IconSquare icon={BookOpen} color={teachAccents.nav.library} size={40} />
                <View style={{ flex: 1 }}>
                  <Text variant="h3">{book.title}</Text>
                  <Text variant="bodySmall" color="secondary">
                    {[book.level, openUnitsLabel(openCount, book.units.length)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Button
                  variant="quiet"
                  tone="secondary"
                  size="s"
                  title="Отключить"
                  onPress={() => setDetaching(book)}
                />
              </View>
              {!book.isPublished ? (
                <Text variant="bodySmall" style={styles.note} color="secondary">
                  Учебник снят с публикации — ученики его не видят.
                </Text>
              ) : null}
              {book.units.map((unit) => (
                <MaterialRow
                  key={unit.id}
                  number={unit.number}
                  title={unit.title}
                  meta={[
                    unit.pages ? `стр. ${unit.pages}` : null,
                    unit.set ? wordsLabel(unit.set.totalCards) : null,
                    isOpen(unit) && unit.set
                      ? studyLine(statOf.get(unit.set.id), studentsTotal)
                      : null,
                  ]}
                  pct={
                    isOpen(unit) && unit.set
                      ? startedPct(statOf.get(unit.set.id), studentsTotal)
                      : null
                  }
                  on={isOpen(unit)}
                  onLabel="Открыт"
                  offLabel="Закрыт"
                  switchLabel={`Модуль ${unit.number} открыт для учеников`}
                  busy={!!pending[unit.id]}
                  onToggle={(next) => toggleUnit(unit, next)}
                />
              ))}
            </Card>
            <Text variant="caption" color="secondary" style={styles.footer}>
              Ученики видят только открытые модули — открывайте по мере прохождения.
            </Text>
          </View>
        );
      })}

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <SectionLabel>Свои наборы</SectionLabel>
          <Button
            variant="quiet"
            size="s"
            icon={Library}
            title="Из библиотеки"
            onPress={openLibrary}
          />
        </View>
        {sets.length === 0 ? (
          <Card>
            <Text variant="bodySmall" color="secondary">
              В курсе нет своих наборов. Создать набор пока можно в приложении Flashly.
            </Text>
          </Card>
        ) : (
          <Card padding="none">
            {sets.map((set) => {
              const isHidden = hidden[set.id] ?? set.hidden;
              return (
                <MaterialRow
                  key={set.id}
                  icon
                  title={set.title}
                  meta={[
                    wordsLabel(set.totalCards),
                    isHidden ? 'ученики не видят' : studyLine(statOf.get(set.id), studentsTotal),
                  ]}
                  pct={isHidden ? null : startedPct(statOf.get(set.id), studentsTotal)}
                  on={!isHidden}
                  onLabel="Видят"
                  offLabel="Скрыт"
                  switchLabel={`Ученики видят набор «${set.title}»`}
                  busy={!!pending[set.id]}
                  onToggle={(next) => toggleSet(set, !next)}
                  onOpen={() => navigate(`/courses/${courseId}/sets/${set.id}`)}
                />
              );
            })}
          </Card>
        )}
      </View>

      <ConfirmDialog
        visible={!!detaching}
        title="Отключить учебник?"
        message={
          detaching
            ? `«${detaching.title}» пропадёт из курса «${courseTitle}», ученики перестанут видеть его модули. Их прогресс сохранится.`
            : undefined
        }
        confirmText="Отключить"
        destructive
        busy={detachBusy}
        onConfirm={detach}
        onClose={() => setDetaching(null)}
      />
    </View>
  );
}

/** Строка модуля или набора: номер/иконка, название, подписи, полоска «сколько учат», переключатель */
function MaterialRow({
  number,
  icon,
  title,
  meta,
  pct,
  on,
  onLabel,
  offLabel,
  switchLabel,
  busy,
  onToggle,
  onOpen,
}: {
  number?: number;
  icon?: boolean;
  title: string;
  meta: (string | null)[];
  pct: number | null;
  on: boolean;
  onLabel: string;
  offLabel: string;
  switchLabel: string;
  busy: boolean;
  onToggle: (next: boolean) => void;
  /** Набор открывается своей страницей (WebUI 9); модуль учебника — нет */
  onOpen?: () => void;
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.row, { borderTopColor: colors.borderLight }]}>
      <View
        style={[styles.badge, { backgroundColor: on ? colors.primaryFill : colors.surfaceMuted }]}
      >
        {icon ? (
          <Layers size={16} color={on ? colors.onPrimary : colors.textSecondary} />
        ) : (
          <Text variant="label" style={{ color: on ? colors.onPrimary : colors.textSecondary }}>
            {String(number)}
          </Text>
        )}
      </View>
      <Pressable
        disabled={!onOpen}
        accessibilityRole={onOpen ? 'link' : undefined}
        accessibilityLabel={onOpen ? `Открыть набор «${title}»` : undefined}
        onPress={onOpen}
        style={styles.rowBody}
      >
        {(state) => (
          <>
            <Text
              variant="body"
              numberOfLines={1}
              style={[
                !on && { color: colors.textSecondary },
                onOpen && (state as { hovered?: boolean }).hovered && { color: colors.primary },
              ]}
            >
              {title}
            </Text>
            <Text variant="bodySmall" color="secondary" numberOfLines={1}>
              {meta.filter(Boolean).join(' · ')}
            </Text>
            {pct !== null ? (
              <ProgressBar progress={pct} animated={false} style={styles.bar} />
            ) : null}
          </>
        )}
      </Pressable>
      <Text variant="bodySmall" color="secondary" style={styles.state}>
        {on ? onLabel : offLabel}
      </Text>
      <Switch
        value={on}
        disabled={busy}
        onValueChange={onToggle}
        accessibilityLabel={switchLabel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  root: { gap: spacing.l },
  section: { gap: spacing.xs },
  bookHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    padding: spacing.m,
  },
  note: { paddingHorizontal: spacing.m, paddingBottom: spacing.s },
  footer: { marginHorizontal: spacing.xxs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.m,
    borderTopWidth: 1,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 2, minWidth: 0 },
  bar: { maxWidth: 240, height: 4, marginTop: spacing.xxs },
  state: { width: 64, textAlign: 'right' },
});
