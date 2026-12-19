/**
 * Тема веб-кабинета в духе Apple (plan/new/web_redesign.md, WebUI 1).
 * Импортируется первой строкой entry `teach` (index.teach.jsx): меняет палитру и «кожу» общих
 * компонентов до первой отрисовки. В приложение этот файл не попадает — там своя палитра.
 */
import { applyPalette, teachAccents, teachColors } from '@/constants/colors';
import { setSkin } from '@/constants/skin';

export function installTeachTheme(): void {
  applyPalette('light', teachColors.light);
  applyPalette('dark', teachColors.dark);
  setSkin({ kind: 'desktop' });
}

/** Цвет курса по его месту в меню — как списки в Напоминаниях, дальше по кругу */
export function courseColor(index: number): string {
  const list = teachAccents.course;
  const i = Number.isFinite(index) && index >= 0 ? Math.floor(index) : 0;
  return list[i % list.length];
}

installTeachTheme();
