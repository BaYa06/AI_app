// Какая это база: прод, staging или другая (plan/new/azure_postgres.md, AzureProd).
//
// Neon: база узнаётся по хосту (у прода и staging разные endpoint'ы).
// Azure: прод и staging на ОДНОМ сервере flashly-database — хост их не различает,
// решает имя базы: flashly — прод, flashly_staging — staging. Любое другое имя на этом
// сервере (postgres, временные копии) — «другая», в неё скрипты staging не пишут.

const NEON_PROD = 'ep-misty-scene-ahkv29p5';
const NEON_STAGING = 'ep-wild-king-ah80ir3s';
const AZURE_HOST = 'flashly-database';
const AZURE_PROD_DB = 'flashly';
const AZURE_STAGING_DB = 'flashly_staging';

/** Хост и имя базы из строки подключения; пустые строки, если адрес не разобрать. */
export function parseDbUrl(url) {
  try {
    const u = new URL(url);
    return { host: u.hostname, database: decodeURIComponent(u.pathname.replace(/^\//, '')) };
  } catch {
    return { host: '', database: '' };
  }
}

/** 'prod' | 'staging' | 'other' */
export function classifyDatabase(url) {
  const { host, database } = parseDbUrl(url || '');
  if (host.startsWith(NEON_PROD)) return 'prod';
  if (host.startsWith(NEON_STAGING)) return 'staging';
  if (host.startsWith(AZURE_HOST)) {
    if (database === AZURE_PROD_DB) return 'prod';
    if (database === AZURE_STAGING_DB) return 'staging';
  }
  return 'other';
}

/** Для сообщений: хост/база, без логина и пароля. */
export function describeDbUrl(url) {
  const { host, database } = parseDbUrl(url || '');
  return host ? `${host}/${database}` : 'не разобрать адрес';
}

export const STAGING_HINT = `${NEON_STAGING} (Neon) или ${AZURE_HOST}/${AZURE_STAGING_DB} (Azure)`;
