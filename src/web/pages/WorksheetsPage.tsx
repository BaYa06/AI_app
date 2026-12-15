/**
 * «Тесты» (plan/new/test_builder.md, Tests 8; макет T1): все тесты с пропусками по курсам учителя.
 */
import React from 'react';
import { View } from 'react-native';
import { useCourses } from '../data/CoursesContext';
import { PageHeader } from '../ui/kit';
import { NewWorksheetButton, WorksheetList } from '../worksheet/WorksheetList';

export function WorksheetsPage() {
  const { courses } = useCourses();
  return (
    <View>
      <PageHeader
        title="Тесты"
        subtitle="Предложения с пропусками: ученик пишет ответ сам или выбирает из вариантов"
        actions={courses && courses.length > 0 ? <NewWorksheetButton /> : null}
      />
      <WorksheetList />
    </View>
  );
}
