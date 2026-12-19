/**
 * Галерея компонентов (только в разработке, адрес /_ui): проверить глазами, что компоненты брендбука
 * выглядят в кабинете так, как описано в DESIGN.md.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Bell, ClipboardCheck, Home, Library, Plus, Timer } from 'lucide-react-native';
import { spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card, ListGroup, ListRow } from '@/components/ui/Card';
import { Chip, Badge, ProgressBar, Switch } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { SkeletonList } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { Banner } from '../ui/states';
import { Avatar, CourseDot, IconSquare, SectionLabel, TabBar } from '../ui/kit';
import { courseColor } from '../theme';

export function UiGalleryPage() {
  const [chip, setChip] = useState(true);
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState<'my' | 'history' | 'library'>('my');
  return (
    <View style={{ gap: spacing.l }}>
      <Text variant="h2">Компоненты</Text>
      <Card>
        <View style={{ gap: spacing.s }}>
          <SectionLabel>Кнопки</SectionLabel>
          <View style={{ flexDirection: 'row', gap: spacing.s, alignItems: 'center' }}>
            <Button title="Главная" icon={Plus} />
            <Button variant="secondary" title="Вторая" />
            <Button variant="quiet" title="Тихая" />
            <Button variant="danger" title="Удалить" />
            <Button title="Малая" size="s" />
            <Button title="Загрузка" loading />
          </View>
        </View>
      </Card>
      <Card>
        <View style={{ gap: spacing.s }}>
          <SectionLabel>Фильтры, бейджи, переключатель</SectionLabel>
          <View style={{ flexDirection: 'row', gap: spacing.s, alignItems: 'center' }}>
            <Chip label="Выбран" selected={chip} onPress={() => setChip(!chip)} />
            <Chip label="Обычный" />
            <Badge label="Идёт тест" tone="primary" />
            <Badge label="Готово" tone="success" />
            <Badge label="Скоро" tone="warning" />
            <Switch value={on} onValueChange={setOn} accessibilityLabel="Пример" />
          </View>
          <ProgressBar progress={62} />
        </View>
      </Card>
      <Card>
        <View style={{ gap: spacing.s }}>
          <SectionLabel>Вкладки, цвет со смыслом, аватар</SectionLabel>
          <TabBar
            tabs={[
              { key: 'my', label: 'Мои тесты' },
              { key: 'history', label: 'История' },
              { key: 'library', label: 'Библиотека' },
            ]}
            active={tab}
            onChange={setTab}
          />
          <View style={{ flexDirection: 'row', gap: spacing.s, alignItems: 'center' }}>
            <IconSquare icon={Home} color={teachAccents.nav.today} />
            <IconSquare icon={Library} color={teachAccents.nav.library} />
            <IconSquare icon={ClipboardCheck} color={teachAccents.nav.tests} />
            <IconSquare icon={Timer} color={teachAccents.nav.exams} />
            <IconSquare icon={Bell} color={teachAccents.nav.notifications} />
            <IconSquare icon={ClipboardCheck} color={teachAccents.question.gaps} size={36} />
            {[0, 1, 2, 3].map((i) => (
              <CourseDot key={i} color={courseColor(i)} />
            ))}
            <Avatar name="Айгуль Каримова" size={32} />
          </View>
        </View>
      </Card>
      <ListGroup title="Список как в Настройках" footer="Линии с отступом, без рамки">
        <ListRow title="7Б · Английский" subtitle="28 учеников" onPress={() => undefined} />
        <ListRow title="8А · Английский" subtitle="14 учеников" onPress={() => undefined} />
      </ListGroup>
      <Card>
        <View style={{ gap: spacing.s, maxWidth: 360 }}>
          <TextField label="Название курса" hint="Как его увидят ученики" />
          <TextField label="С ошибкой" error="Введи название" />
          <TextField variant="search" placeholder="Поиск по ученикам" />
        </View>
      </Card>
      <Card>
        <View style={{ gap: spacing.s }}>
          <Button
            title="Показать тост"
            variant="secondary"
            onPress={() => toast.success('Сохранено')}
          />
          <Banner text="Нет связи. Пробуем снова." />
          <SkeletonList />
        </View>
      </Card>
    </View>
  );
}
