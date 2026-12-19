/** Прогресс курса для ?preview=teacher (только dev) */
import type { MatrixCellRow, ProgressMatrix } from '../courses/progressLogic';

const NAMES = [
  'Айгерим Садыкова',
  'Бекзат Омуров',
  'Дана Ким',
  'Эмир Асанов',
  'Нурай Токтогулова',
  'Тимур Ли',
  'Алина Петрова',
  'Мирлан Жумабеков',
  'Сабина Исаева',
  'Арсен Мамытов',
  'Камила Юсупова',
  'Данияр Абдыкалыков',
];
const UNITS = ['Lifestyles', 'Tale time', 'Profiles', 'In the news', 'What the future holds'];

export const PreviewProgress = {
  matrix: async (courseId: string): Promise<ProgressMatrix> => {
    if (courseId !== 'c1') return { sets: [], students: [], cells: [] };
    const sets = [
      ...UNITS.map((title, i) => ({
        setId: `b1-set${i + 1}`,
        title,
        totalCards: 24 + i * 3,
        isOfficial: true,
        bookTitle: 'Spotlight 7',
        unitNumber: i + 1,
        unitOpen: true,
      })),
      {
        setId: 'own1',
        title: 'Module 6 — Safety (свои слова)',
        totalCards: 12,
        isOfficial: false,
        bookTitle: null,
        unitNumber: null,
        unitOpen: null,
      },
      {
        setId: 'own2',
        title: 'Irregular verbs 1–50',
        totalCards: 50,
        isOfficial: false,
        bookTitle: null,
        unitNumber: null,
        unitOpen: null,
      },
    ];
    const students = NAMES.map((name, i) => ({ id: `s0-${i}`, name, avatarKey: null }));
    const cells: MatrixCellRow[] = [];
    students.forEach((st, si) => {
      sets.forEach((s, ki) => {
        // Сильные проходят всё, слабые застревают на первых модулях
        const strength = 1 - si / students.length;
        const reach = strength * 1.4 - ki * 0.12;
        const seen = Math.max(0, Math.min(s.totalCards, Math.round(reach * s.totalCards)));
        if (seen > 0) cells.push({ studentId: st.id, setId: s.setId, seen });
      });
    });
    return { sets, students, cells };
  },
};
