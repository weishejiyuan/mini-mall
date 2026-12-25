export function safeNext(input: string | null | undefined): string {
  if (typeof input !== 'string' || input.length === 0) return '/';
  if (!input.startsWith('/') || input.startsWith('//') || input.includes('\\')) {
    return '/';
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(input);
  } catch {
    return '/';
  }

  if (!decoded.startsWith('/') || decoded.startsWith('//') || decoded.includes('\\')) {
    return '/';
  }

  const queryIndex = decoded.indexOf('?');
  const hashIndex = decoded.indexOf('#');
  const cutIndexes = [queryIndex, hashIndex].filter((i) => i >= 0);
  const endIndex = cutIndexes.length > 0 ? Math.min(...cutIndexes) : decoded.length;
  const decodedPathname = decoded.slice(0, endIndex);
  if (decodedPathname === '/login' || decodedPathname === '/register') {
    return '/';
  }

  return input;
}
