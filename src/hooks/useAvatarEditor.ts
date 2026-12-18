/**
 * Поставить / убрать свою аватарку (plan/new/avatar.md, Avatar 6).
 *
 * openMenu(): iOS — системный лист действий; Android и веб — menuVisible → экран показывает Sheet.
 * Снимок сразу виден (useMyAvatar.localUri), загрузка идёт в фоне; ошибка — тост и прежняя аватарка.
 */
import { useCallback, useRef, useState } from 'react';
import { ActionSheetIOS, Linking, Platform } from 'react-native';
import { confirmDialog, toast } from '@/components/ui';
import { pickAvatarPhoto, PhotoPickError, type PhotoSource } from '@/utils/photoPicker';
import { getMyAvatar, removeMyAvatar, uploadMyAvatar } from '@/services/avatar';
import { PhotoUploadError } from '@/services/photos';
import { Analytics } from '@/services';
import { triggerHaptic } from '@/utils/haptic';

const UPLOAD_ERRORS: Record<PhotoUploadError['reason'], string> = {
  network: 'Нет связи — фото не сохранилось. Попробуй ещё раз',
  missing: 'Не удалось прочитать фото. Попробуй другое',
  too_large: 'Фото слишком большое. Попробуй другое',
  limit: 'Сегодня фото меняли слишком часто. Попробуй завтра',
  unavailable: 'Фото профиля пока недоступно. Попробуй позже',
  blocked: 'Хранилище не приняло фото с этого адреса сайта. Открой Flashly в приложении',
};

export function useAvatarEditor(hasAvatar: boolean) {
  const [busy, setBusy] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const busyRef = useRef(false);

  const choose = useCallback(async (source: PhotoSource) => {
    setMenuVisible(false);
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      let photo;
      try {
        photo = await pickAvatarPhoto(source);
      } catch (e) {
        if (e instanceof PhotoPickError && e.reason === 'permission') {
          const open = await confirmDialog({
            title: source === 'camera' ? 'Нет доступа к камере' : 'Нет доступа к фото',
            message: 'Разреши доступ в настройках телефона, чтобы поставить фото профиля',
            confirmText: 'Открыть настройки',
          });
          if (open) Linking.openSettings().catch(() => {});
        } else {
          toast.error('Не удалось открыть фото. Попробуй другое');
        }
        return;
      }
      if (!photo) return;
      const replaced = getMyAvatar().key !== null;
      try {
        await uploadMyAvatar(photo.uri);
        Analytics.avatarSet({ source, replaced });
        toast.success('Фото профиля обновлено');
      } catch (e) {
        const reason = e instanceof PhotoUploadError ? e.reason : 'network';
        Analytics.avatarUploadFailed(reason);
        toast.error(UPLOAD_ERRORS[reason]);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const remove = useCallback(async () => {
    setMenuVisible(false);
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (await removeMyAvatar()) {
        Analytics.avatarRemoved();
      } else {
        toast.error('Нет связи — фото не удалилось. Попробуй ещё раз');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const openMenu = useCallback(() => {
    if (busyRef.current) return;
    if (Platform.OS !== 'ios') {
      setMenuVisible(true);
      return;
    }
    triggerHaptic('impactLight');
    const options = ['Выбрать фото', 'Снять фото'];
    if (hasAvatar) options.push('Удалить фото');
    options.push('Отмена');
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Фото профиля',
        options,
        cancelButtonIndex: options.length - 1,
        ...(hasAvatar ? { destructiveButtonIndex: 2 } : {}),
      },
      (index) => {
        if (index === 0) choose('gallery');
        else if (index === 1) choose('camera');
        else if (hasAvatar && index === 2) remove();
      }
    );
  }, [hasAvatar, choose, remove]);

  const closeMenu = useCallback(() => setMenuVisible(false), []);

  return { busy, menuVisible, openMenu, closeMenu, choose, remove };
}
