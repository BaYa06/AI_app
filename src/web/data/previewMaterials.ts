/**
 * Вымышленные материалы курса для предпросмотра без сервера (только dev, `?preview=teacher`).
 * c1 — учебник и свои наборы (один скрыт), c2 — только учебник, c3 — пусто.
 */
import type { CoursePlan, CoursePlanBook } from '@/types/books';
import type { OwnSet, SetStat } from './materials';

const wait = <T>(value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), 200));

const MODULES = [
  'Lifestyles',
  'Tale time',
  'Profiles',
  'In the news',
  'What the future holds',
  'Safety',
  'Time off',
  'Fun time',
];

function book(id: string, title: string, level: string, open: number): CoursePlanBook {
  return {
    id,
    title,
    edition: '',
    level,
    subject: 'english',
    languageFrom: 'en',
    languageTo: 'ru',
    publisher: 'Express Publishing',
    isPublished: true,
    units: MODULES.map((name, i) => ({
      id: `${id}-u${i + 1}`,
      number: i + 1,
      title: name,
      pages: `${10 + i * 12}–${21 + i * 12}`,
      isOpen: i < open,
      openedAt: i < open ? new Date(Date.now() - (open - i) * 7 * 86_400_000).toISOString() : null,
      set: { id: `${id}-set${i + 1}`, title: `Module ${i + 1}. ${name}`, totalCards: 24 + i * 3 },
      progress: { startedCards: 0 },
    })),
  };
}

const PLANS: Record<string, CoursePlan> = {
  c1: { isOwner: true, books: [book('b1', 'Spotlight 7', 'A2', 5)] },
  c2: { isOwner: true, books: [book('b2', 'Spotlight 8', 'B1', 2)] },
};

const now = Date.now();
const SETS: Record<string, OwnSet[]> = {
  c1: [
    {
      id: 'own1',
      title: 'Module 6 — Safety (свои слова)',
      totalCards: 18,
      hidden: false,
      createdAt: now - 2 * 86_400_000,
    },
    {
      id: 'own2',
      title: 'Irregular verbs 1–50',
      totalCards: 50,
      hidden: false,
      createdAt: now - 20 * 86_400_000,
    },
    {
      id: 'own3',
      title: 'Контрольная — подготовка',
      totalCards: 30,
      hidden: true,
      createdAt: now - 1 * 86_400_000,
    },
  ],
};

const STATS: Record<string, SetStat[]> = {
  c1: [
    {
      setId: 'b1-set1',
      totalCards: 24,
      studentsStarted: 38,
      studentsCompleted: 31,
      progressPct: 88,
    },
    {
      setId: 'b1-set2',
      totalCards: 27,
      studentsStarted: 36,
      studentsCompleted: 22,
      progressPct: 71,
    },
    {
      setId: 'b1-set3',
      totalCards: 30,
      studentsStarted: 33,
      studentsCompleted: 14,
      progressPct: 52,
    },
    {
      setId: 'b1-set4',
      totalCards: 33,
      studentsStarted: 25,
      studentsCompleted: 6,
      progressPct: 31,
    },
    { setId: 'b1-set5', totalCards: 36, studentsStarted: 9, studentsCompleted: 0, progressPct: 8 },
    { setId: 'own1', totalCards: 18, studentsStarted: 21, studentsCompleted: 12, progressPct: 58 },
    { setId: 'own2', totalCards: 50, studentsStarted: 30, studentsCompleted: 19, progressPct: 64 },
  ],
  c2: [
    {
      setId: 'b2-set1',
      totalCards: 24,
      studentsStarted: 11,
      studentsCompleted: 9,
      progressPct: 82,
    },
    { setId: 'b2-set2', totalCards: 27, studentsStarted: 4, studentsCompleted: 0, progressPct: 12 },
  ],
};

export const PreviewMaterials = {
  plan: (courseId: string) => wait(PLANS[courseId] ?? { isOwner: true, books: [] }),
  ownSets: (courseId: string) => wait(SETS[courseId] ?? []),
  stats: (courseId: string) => wait(STATS[courseId] ?? []),
};
