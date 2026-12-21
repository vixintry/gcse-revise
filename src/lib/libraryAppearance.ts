export const LIBRARY_COLOURS = [
  ['auto', 'Default'], ['slate', 'Slate'], ['blue', 'Blue'], ['indigo', 'Indigo'],
  ['violet', 'Violet'], ['pink', 'Pink'], ['red', 'Red'], ['orange', 'Orange'],
  ['amber', 'Amber'], ['green', 'Green'], ['teal', 'Teal'], ['cyan', 'Cyan'],
] as const;
export const LIBRARY_TEXT_STYLES = [
  ['auto', 'Default'], ['regular', 'Regular'], ['bold', 'Bold'],
  ['heading', 'Large heading'], ['uppercase', 'Uppercase'], ['italic', 'Italic'],
] as const;
export type LibraryColour = typeof LIBRARY_COLOURS[number][0];
export type LibraryTextStyle = typeof LIBRARY_TEXT_STYLES[number][0];
export interface LibraryAppearance { colour?: LibraryColour; textStyle?: LibraryTextStyle }

export function libraryColour(value: unknown): LibraryColour {
  return LIBRARY_COLOURS.find(([id]) => id === value)?.[0] ?? 'auto';
}
export function libraryTextStyle(value: unknown): LibraryTextStyle {
  return LIBRARY_TEXT_STYLES.find(([id]) => id === value)?.[0] ?? 'auto';
}
export function normaliseAppearance(value?: LibraryAppearance): LibraryAppearance {
  return { colour: libraryColour(value?.colour), textStyle: libraryTextStyle(value?.textStyle) };
}
