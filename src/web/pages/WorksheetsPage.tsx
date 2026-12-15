/**
 * «Мои тесты» (plan/new/test_builder.md, Tests 8, 25; макет T1): все тесты учителя — с курсом и без.
 * Один тест выдаётся сколько угодно группам; метки помогают найти нужный.
 */
import React from 'react';
import { View } from 'react-native';
import { PageHeader } from '../ui/kit';
import { NewWorksheetButton, WorksheetList } from '../worksheet/WorksheetList';

export function WorksheetsPage() {
  return (
    <View>
      <PageHeader
        title="Мои тесты"
        subtitle="Собери тест один раз и выдавай любым группам. Ученик пишет ответ сам или выбирает из вариантов"
        actions={<NewWorksheetButton />}
      />
      <WorksheetList />
    </View>
  );
}
