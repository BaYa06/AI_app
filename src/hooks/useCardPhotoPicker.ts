/**
 * Выбор фото для стороны карточки (plan/new/card_editor.md, Editor 7; вынесено из CardPhotoField).
 *
 * pick('camera' | 'gallery') → onChange(локальный адрес); нет доступа — предложить настройки;
 * remove() → onChange(null). Загрузку в R2 делает очередь после сохранения карточки.
 */
import { useCallback, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { confirmDialog, toast } from '@/components/ui';
import { pickCardPhoto, PhotoPickError, type PhotoSource } from '@/utils/photoPicker';
import { Analytics } from '@/services';

export type CardSide = 'front' | 'back';

interface Options {
  side: CardSide;
  value: string | null;
  onChange: (value: string | null) => void;
}

export function useCardPhotoPicker({ side, value, onChange }: Options) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const pick = useCallback(
    async (source: PhotoSource) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const photo = await pickCardPhoto(source);
        if (photo) {
          onChange(photo.uri);
          Analytics.cardPhotoAdded({ source, replaced: value !== null, side });
        }
      } catch (e) {
        if (e instanceof PhotoPickError && e.reason === 'permission') {
          const open = await confirmDialog({
            title: source === 'camera' ? 'Нет доступа к камере' : 'Нет доступа к фото',
            message: 'Разреши доступ в настройках телефона, чтобы добавить фото к карточке',
            confirmText: 'Открыть настройки',
          });
          if (open) Linking.openSettings().catch(() => {});
        } else {
          toast.error('Не удалось открыть фото. Попробуй другое');
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [onChange, value, side]
  );

  const remove = useCallback(() => {
    onChange(null);
    Analytics.cardPhotoRemoved({ side });
  }, [onChange, side]);

  return { busy, pick, remove };
}
