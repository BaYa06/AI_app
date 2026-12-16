/**
 * Флаги функций.
 */

/**
 * Библиотека наборов во вкладке «Библиотека» (рядом с учебниками). Публикуют только админы —
 * сервер отвечает canPublish (api/library.js), блок публикации и «Мои публикации» видны только им.
 * Весь контент от команды, поэтому App Review 1.2 не применяется (plan/done/community_library.md).
 * false — во вкладке только учебники.
 */
export const COMMUNITY_LIBRARY_ENABLED = true;

/**
 * Новая библиотека-каталог: предмет → подборка → набор (plan/done/library_catalog.md, Catalog 6–8).
 * true — во вкладке каталог (LibraryCatalogScreen), экраны «Предмет» и «Подборка» зарегистрированы.
 * false — прежний экран с полками (LibraryScreen), откат одной строкой. Прежний экран удаляется в Catalog 10.
 */
export const LIBRARY_CATALOG_ENABLED = true;

/**
 * Кабинет учителя, этап 1 (plan/done/teacher_cabinet.md): главная и страница курса учителя.
 * false — всё как раньше, откат одной строкой.
 */
export const TEACHER_CABINET_ENABLED = true;

/**
 * Задания (этап 2): блоки у учителя, карточка и экраны задания у ученика, пуши.
 * true — для проверки на staging (Teacher 30). Сервер заданий есть только на staging:
 * в прод-сборку с true не выпускать, пока этап 2 не выкатан на прод.
 */
export const TEACHER_HOMEWORK_ENABLED = true;

/**
 * «Подготовка к уроку» у учителя (этап 3). true — для проверки на TestFlight/staging: сервер этапа 3
 * есть только на staging, в прод-сборку с true не выпускать, пока сервер не выкатан на прод.
 */
export const TEACHER_LESSON_PREP_ENABLED = true;

/**
 * Этап 4 кабинета учителя: колокольчик с уведомлениями, новый экран ученика, отчёты.
 * false — экран ученика прежний, колокольчика и отчётов нет. true — для проверки на TestFlight/staging:
 * в прод-сборку с true не выпускать, пока сервер этапа 4 не выкатан на прод.
 */
export const TEACHER_INSIGHTS_ENABLED = true;

/**
 * Веб-кабинет учителя (plan/new/web_cabinet.md, Web 3): кнопка «Войти через Apple».
 * false, пока в Apple Developer и Supabase не настроен веб-вход Apple (Services ID, ключ, Return URL).
 */
export const TEACH_APPLE_SIGNIN = false;

/**
 * Фото на карточках (plan/new/card_photos.md). true — поле «Фото» в редакторе и фото в режимах.
 * true — только для TestFlight/staging (Photo 19): в прод-сборку с true не выпускать, пока сервер
 * (миграция 058, R2_* в Production) не выкатан на прод (Photo 21).
 * false — фото нигде не показываются и не добавляются, всё как раньше.
 */
export const CARD_PHOTOS_ENABLED = true;

/**
 * Своя аватарка (plan/new/avatar.md). true — в «Личных данных» можно поставить/убрать фото.
 * Только TestFlight/staging, пока сервер (миграция 063, avatarUploadUrl/setAvatar) не на проде.
 * false — аватарку не поставить; уже поставленные всё равно показываются.
 */
export const AVATAR_ENABLED = true;

/**
 * Тесты с пропусками у ученика (plan/new/test_builder.md, этап 4): список заданий просит их у сервера
 * (my-homework?worksheets=1), карточка «Тест», экран теста. true — для проверки на TestFlight/staging:
 * в прод-сборку с true не выпускать, пока сервер тестов не выкатан на прод.
 */
export const WORKSHEETS_ENABLED = true;
