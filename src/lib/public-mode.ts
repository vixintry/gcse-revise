/** Build-time flag, deliberately off for existing local installations. */
export const PUBLIC_MODE = process.env.NEXT_PUBLIC_RETAIN_PUBLIC === '1';
