/**
 * Поля редактора теста (Tests 10). Обычные элементы браузера, а не TextInput: редактору нужны
 * выделение (selectionStart/End), клавиши и высота по тексту. Только в вебе — кабинет живёт в браузере.
 */
import React, { forwardRef, useLayoutEffect, useRef } from 'react';
import { useThemeColors } from '@/store';
import { borderRadius, spacing, typography } from '@/constants';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/** Строка без рамки (название упражнения, задание): рамка появляется при наведении и фокусе */
export function InlineInput({
  value,
  onChange,
  placeholder,
  label,
  maxLength,
  variant = 'body',
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  maxLength?: number;
  variant?: 'title' | 'body' | 'small';
  invalid?: boolean;
}) {
  const colors = useThemeColors();
  const t =
    variant === 'title'
      ? typography.h3
      : variant === 'small'
        ? typography.bodySmall
        : typography.body;
  return (
    <input
      className="ws-inline"
      value={value}
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => onChange(e.currentTarget.value)}
      style={{
        font: 'inherit',
        fontSize: t.fontSize,
        fontWeight: (t as { fontWeight?: string }).fontWeight ?? '400',
        lineHeight: `${t.lineHeight ?? (t.fontSize ?? 16) * 1.4}px`,
        color: variant === 'small' ? colors.textSecondary : colors.textPrimary,
        background: 'transparent',
        border: `1px solid ${invalid ? colors.error : 'transparent'}`,
        borderRadius: borderRadius.s,
        padding: `${spacing.xxs}px ${spacing.xs}px`,
        margin: `0 -${spacing.xs}px`,
        width: '100%',
        minWidth: 0,
        outline: 'none',
      }}
    />
  );
}

/** Поле предложения в разметке: моноширинный шрифт, высота по тексту */
export const SentenceArea = forwardRef<
  HTMLTextAreaElement,
  {
    value: string;
    onChange: (v: string) => void;
    onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
    placeholder?: string;
    label: string;
    autoFocus?: boolean;
  }
>(function SentenceArea({ value, onChange, onKeyDown, placeholder, label, autoFocus }, ref) {
  const colors = useThemeColors();
  const own = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={(el) => {
        own.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={autoFocus}
      rows={1}
      spellCheck={false}
      onChange={(e) => onChange(e.currentTarget.value)}
      onKeyDown={onKeyDown}
      style={{
        fontFamily: MONO,
        fontSize: 14,
        lineHeight: '22px',
        color: colors.textPrimary,
        background: colors.surface,
        border: `1px solid ${colors.primary}`,
        borderRadius: borderRadius.s,
        padding: `${spacing.xs}px ${spacing.s}px`,
        width: '100%',
        resize: 'none',
        overflow: 'hidden',
        outline: 'none',
        boxSizing: 'border-box',
      }}
    />
  );
});

/** Рамка у InlineInput при наведении и фокусе — один раз на страницу */
export function InlineInputStyles() {
  const colors = useThemeColors();
  return (
    <style>{`.ws-inline:hover{border-color:${colors.border}!important}.ws-inline:focus{border-color:${colors.primary}!important;background:${colors.surface}!important}.ws-inline::placeholder{color:${colors.textTertiary}}`}</style>
  );
}
