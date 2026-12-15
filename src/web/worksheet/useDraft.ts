/**
 * Черновик теста в редакторе (plan/new/test_builder.md, Tests 10): правки живут в памяти и уходят
 * на сервер через 1 с после последней. Каждое сохранение несёт версию, с которой начали; чужая
 * версия (тест правят в другой вкладке) — состояние conflict, дальше не сохраняем, пока учитель
 * не загрузит тест заново. Нет связи — повтор через 5 с. Закрыть вкладку с несохранённым нельзя
 * без вопроса браузера; переход внутри кабинета дожидается сохранения сам (запрос живёт и после ухода).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WebApiError, handleUnauthorized } from '../api';
import { setNavigationGuard } from '../router';
import { WorksheetData, isConflict, type Worksheet } from '../data/worksheet';
import { validate, type Content } from './model';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

const SAVE_DELAY = 1000;
const RETRY_DELAY = 5000;
export const MAX_TITLE = 80;

export function useDraft(initial: Worksheet) {
  const [content, setContentState] = useState<Content>(initial.content);
  const [title, setTitleState] = useState(initial.title);
  const [tags, setTagsState] = useState<string[]>(initial.tags ?? []);
  const [state, setState] = useState<SaveState>('saved');

  const latest = useRef({
    content: initial.content,
    title: initial.title,
    tags: initial.tags ?? [],
  });
  const version = useRef(initial.version);
  const seq = useRef(0); // номер последней правки
  const savedSeq = useRef(0); // номер правки, которая точно на сервере
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopped = useRef(false);

  const flush = useCallback((): Promise<void> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (stopped.current) return Promise.resolve();
    if (inFlight.current) return inFlight.current.then(() => flush());
    if (seq.current === savedSeq.current) return Promise.resolve();

    const sent = seq.current;
    const { content: c, title: t, tags: tg } = latest.current;
    const cleanTitle = t.trim().slice(0, MAX_TITLE);
    setState('saving');
    const run = (async () => {
      try {
        const res = await WorksheetData.save({
          id: initial.id,
          version: version.current,
          content: c,
          tags: tg,
          ...(cleanTitle ? { title: cleanTitle } : {}),
        });
        version.current = res.version;
        savedSeq.current = sent;
        setState(seq.current === sent ? 'saved' : 'dirty');
      } catch (e) {
        if (isConflict(e)) {
          stopped.current = true;
          setState('conflict');
          return;
        }
        if (e instanceof WebApiError && e.kind === 'unauthorized')
          handleUnauthorized().catch(() => undefined);
        setState('error');
        timer.current = setTimeout(() => flush().catch(() => undefined), RETRY_DELAY);
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run.then(() => {
      if (!stopped.current && seq.current !== savedSeq.current && !timer.current) {
        return flush();
      }
      return undefined;
    });
  }, [initial.id]);

  const touch = useCallback(() => {
    seq.current++;
    if (stopped.current) return;
    setState('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush().catch(() => undefined), SAVE_DELAY);
  }, [flush]);

  const setContent = useCallback(
    (fn: (c: Content) => Content) => {
      const next = fn(latest.current.content);
      if (next === latest.current.content) return;
      latest.current = { ...latest.current, content: next };
      setContentState(next);
      touch();
    },
    [touch]
  );

  const setTitle = useCallback(
    (t: string) => {
      latest.current = { ...latest.current, title: t };
      setTitleState(t);
      touch();
    },
    [touch]
  );

  /** Метки (Tests 25) уходят на сервер вместе с документом */
  const setTags = useCallback(
    (next: string[]) => {
      latest.current = { ...latest.current, tags: next };
      setTagsState(next);
      touch();
    },
    [touch]
  );

  // Несохранённое: вопрос браузера при закрытии вкладки; переход внутри кабинета — сохраняем и уходим
  const unsaved = state === 'dirty' || state === 'saving' || state === 'error';
  useEffect(() => {
    if (!unsaved) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const off = setNavigationGuard(() => {
      flush().catch(() => undefined);
      return true;
    });
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      off();
    };
  }, [unsaved, flush]);

  // Ушли со страницы — досохранить последнее
  useEffect(
    () => () => {
      flush().catch(() => undefined);
    },
    [flush]
  );

  const errors = useMemo(() => validate(content), [content]);

  return { content, title, tags, setContent, setTitle, setTags, state, errors, flush, version };
}
