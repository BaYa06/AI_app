/**
 * «Кожа» общих компонентов (plan/new/web_redesign.md, WebUI 1–2).
 * Приложение — `touch` (как в брендбуке). Веб-кабинет ставит `desktop` один раз до первой отрисовки:
 * кнопки-капсулы ниже ростом и вторичная кнопка серой заливкой, карточки без рамки с тенью,
 * выбранный фильтр — тёмная капсула, подписи разделов без заглавных.
 * Компоненты читают значения при отрисовке, а не в StyleSheet, поэтому порядок импорта не важен.
 */
export type Skin = {
  kind: 'touch' | 'desktop';
};

export const skin: Skin = { kind: 'touch' };

export function setSkin(next: Partial<Skin>): void {
  Object.assign(skin, next);
}

export const isDesktopSkin = (): boolean => skin.kind === 'desktop';
