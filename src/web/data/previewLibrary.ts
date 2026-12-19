/**
 * Вымышленная библиотека для предпросмотра без сервера (только dev, `?preview=teacher`).
 */
import type { BookDetail } from '@/types/books';
import type {
  CatalogBook,
  CatalogCollection,
  CatalogCollectionResponse,
  CatalogResponse,
  CatalogSearchResponse,
  CatalogSubjectResponse,
} from '@/types/library';

const wait = <T>(value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), 200));

const BOOKS: CatalogBook[] = [
  {
    id: 'b1',
    title: 'Spotlight 7',
    edition: '',
    level: 'A2',
    subject: 'english',
    languageFrom: 'en',
    languageTo: 'ru',
    publisher: 'Express Publishing',
    unitsCount: 8,
  },
  {
    id: 'b2',
    title: 'Spotlight 8',
    edition: '',
    level: 'B1',
    subject: 'english',
    languageFrom: 'en',
    languageTo: 'ru',
    publisher: 'Express Publishing',
    unitsCount: 8,
  },
  {
    id: 'b3',
    title: 'English File Elementary',
    edition: '4th',
    level: 'A1',
    subject: 'english',
    languageFrom: 'en',
    languageTo: 'ru',
    publisher: 'Oxford',
    unitsCount: 12,
  },
  {
    id: 'b4',
    title: 'Menschen A1',
    edition: '',
    level: 'A1',
    subject: 'german',
    languageFrom: 'de',
    languageTo: 'ru',
    publisher: 'Hueber',
    unitsCount: 12,
  },
];

function coll(
  id: string,
  title: string,
  level: string,
  sets: number,
  cards: number,
  added = 0
): CatalogCollection {
  return {
    id,
    subject: 'english',
    track: 'en',
    trackTitle: null,
    level,
    title,
    description: 'Слова по темам, от простых к сложным',
    icon: null,
    position: 1,
    setsCount: sets,
    cardsCount: cards,
    addedCount: added,
  };
}

const COLLECTIONS: CatalogCollection[] = [
  coll('k1', 'Повседневная жизнь', 'A1', 10, 240, 3),
  coll('k2', 'Путешествия', 'A2', 8, 196),
  coll('k3', 'Неправильные глаголы', 'A2', 4, 150),
  coll('k4', 'Работа и карьера', 'B1', 12, 310),
  coll('k5', 'IELTS: связки и фразы', 'B2', 6, 180),
];

const SET_TITLES = [
  'Семья',
  'Дом',
  'Еда',
  'Город',
  'Погода',
  'Покупки',
  'Время',
  'Здоровье',
  'Хобби',
  'Транспорт',
];

export const PreviewLibrary = {
  catalog: (): Promise<CatalogResponse> =>
    wait({
      subjects: [
        {
          slug: 'english',
          title: 'Английский',
          subtitle: null,
          icon: 'globe',
          collectionsCount: 5,
        },
        { slug: 'german', title: 'Немецкий', subtitle: null, icon: 'globe', collectionsCount: 3 },
        {
          slug: 'history',
          title: 'История',
          subtitle: null,
          icon: 'landmark',
          collectionsCount: 2,
        },
      ],
      continue: null,
      start: null,
      books: BOOKS,
    }),
  subject: (slug: string): Promise<CatalogSubjectResponse> =>
    wait({
      subject: {
        slug,
        title: slug === 'german' ? 'Немецкий' : slug === 'history' ? 'История' : 'Английский',
        subtitle: null,
        icon: null,
        trackLabel: null,
        levelScale: 'cefr',
        setKind: 'language',
      },
      tracks: [{ key: 'en', title: null, levels: ['A1', 'A2', 'B1', 'B2'] }],
      collections: slug === 'english' ? COLLECTIONS : COLLECTIONS.slice(0, 2),
    }),
  collection: (id: string): Promise<CatalogCollectionResponse> => {
    const c = COLLECTIONS.find((x) => x.id === id) ?? COLLECTIONS[0];
    return wait({
      collection: { ...c, subjectTitle: 'Английский', setKind: 'language', levelScale: 'cefr' },
      sets: Array.from({ length: c.setsCount }, (_, i) => ({
        id: `${c.id}-s${i}`,
        title: SET_TITLES[i % SET_TITLES.length],
        description: null,
        position: i + 1,
        cardsCount: 18 + ((i * 7) % 14),
        isImported: i < c.addedCount,
      })),
    });
  },
  search: (q: string): Promise<CatalogSearchResponse> => {
    const low = q.toLowerCase();
    return wait({
      collections: COLLECTIONS.filter((c) => c.title.toLowerCase().includes(low)),
      sets: [],
      books: BOOKS.filter((b) => b.title.toLowerCase().includes(low)),
    });
  },
  book: (bookId: string): Promise<BookDetail> => {
    const b = BOOKS.find((x) => x.id === bookId) ?? BOOKS[0];
    return wait({
      book: {
        id: b.id,
        title: b.title,
        edition: b.edition,
        level: b.level,
        subject: b.subject,
        languageFrom: b.languageFrom,
        languageTo: b.languageTo,
        publisher: b.publisher,
        isPublished: true,
      },
      units: Array.from({ length: b.unitsCount }, (_, i) => ({
        id: `${b.id}-u${i + 1}`,
        number: i + 1,
        title: [
          'Lifestyles',
          'Tale time',
          'Profiles',
          'In the news',
          'What the future holds',
          'Safety',
          'Time off',
          'Fun time',
          'Travel',
          'Food',
          'Sport',
          'Music',
        ][i],
        pages: `${10 + i * 12}–${21 + i * 12}`,
        sets: [{ id: `${b.id}-set${i + 1}`, title: `Module ${i + 1}`, totalCards: 24 + i * 3 }],
      })),
      attachedCourseIds: b.id === 'b1' ? ['c1'] : b.id === 'b2' ? ['c2'] : [],
    });
  },
};
