export const ACCESS_CODE_DIGESTS = Object.freeze({
  gamma: '602ad371b4336bd74a64e35b8815c580338305cd91e8850b0947e22516c3f6fd',
  beta: '148f9477186d5fbeadba642f2473c35754426eedfabdbed6cac5f9eef83fbcad',
  alpha: '96bfbbcdf30d593514bd2237e9222fb44b054c4736b8271d98a183671de9535a'
});

export function getAccessLevelForDigest(digest) {
  return Object.keys(ACCESS_CODE_DIGESTS).find((levelId) => ACCESS_CODE_DIGESTS[levelId] === digest) ?? 'delta';
}

export async function digestAccessCode(input, subtle = globalThis.crypto?.subtle) {
  const code = String(input ?? '').trim();
  if (!code) {
    throw new Error('Код доступа не введён. Введите игровой код или сбросьте уровень до Дельты.');
  }
  if (code.length > 128) {
    throw new Error('Код доступа слишком длинный. Вставьте код целиком из игрового регламента, не добавляя пробелы.');
  }
  if (!subtle) {
    throw new Error('Браузер не предоставил проверку SHA-256. Откройте приложение через HTTPS или localhost и обновите страницу.');
  }

  try {
    const bytes = new TextEncoder().encode(code);
    const buffer = await subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    throw new Error('Не удалось вычислить хэш кода. Обновите браузер и откройте приложение через HTTPS или localhost.');
  }
}

export async function resolveAccessCode(input, subtle = globalThis.crypto?.subtle) {
  const digest = await digestAccessCode(input, subtle);
  const levelId = getAccessLevelForDigest(digest);
  return { levelId, recognized: levelId !== 'delta' };
}
