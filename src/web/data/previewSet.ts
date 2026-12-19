/** Данные страницы набора для ?preview=teacher (только dev) */
import type { HardCard, SetCard, SetInfo, SetStudent } from '../courses/setLogic';

const WORDS: [string, string, string | null][] = [
  ['fire extinguisher', 'огнетушитель', 'There is a fire extinguisher in the kitchen.'],
  ['first aid kit', 'аптечка', null],
  ['smoke alarm', 'датчик дыма', 'Test your smoke alarm every month.'],
  ['emergency exit', 'запасной выход', null],
  ['to injure', 'ранить, травмировать', 'He injured his leg while skiing.'],
  ['careless', 'небрежный, неосторожный', null],
  ['to trip over', 'споткнуться о', 'Don’t trip over the cable!'],
  ['sharp', 'острый', null],
  ['to burn', 'обжечь', 'Be careful not to burn yourself.'],
  ['dangerous', 'опасный', null],
  ['safety rules', 'правила безопасности', null],
  ['to slip', 'поскользнуться', 'I slipped on the ice.'],
];

const TITLES: Record<string, string> = {
  own1: 'Module 6 — Safety (свои слова)',
  own2: 'Irregular verbs 1–50',
  own3: 'Контрольная — подготовка',
};

const NAMES = [
  'Айгерим Садыкова',
  'Бекзат Омуров',
  'Дана Ким',
  'Эмир Асанов',
  'Нурай Токтогулова',
  'Тимур Ли',
  'Алина Петрова',
  'Мирлан Жумабеков',
];

export const PreviewSet = {
  info: async (setId: string): Promise<SetInfo> => ({
    id: setId,
    title: TITLES[setId] ?? 'Набор',
    courseId: 'c1',
    hidden: setId === 'own3',
    languageFrom: 'en',
    languageTo: 'ru',
    kind: 'language',
  }),
  cards: async (setId: string): Promise<SetCard[]> =>
    (setId === 'own3' ? [] : WORDS).map(([front, back, example], i) => ({
      id: `${setId}-card${i}`,
      front,
      back,
      example,
      image: null,
      backImage: null,
    })),
  students: async (): Promise<SetStudent[]> =>
    NAMES.map((name, i) => ({
      id: `s0-${i}`,
      name,
      avatarKey: null,
      status: i < 3 ? 'completed' : i < 5 ? 'started' : 'not_opened',
    })),
  hard: async (setId: string): Promise<HardCard[]> =>
    setId === 'own3'
      ? []
      : [
          {
            cardId: `${setId}-card4`,
            front: 'to injure',
            back: 'ранить, травмировать',
            attempts: 23,
          },
          { cardId: `${setId}-card6`, front: 'to trip over', back: 'споткнуться о', attempts: 17 },
          {
            cardId: `${setId}-card5`,
            front: 'careless',
            back: 'небрежный, неосторожный',
            attempts: 12,
          },
        ],
};
