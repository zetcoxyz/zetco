const PREFIX = "zetco";
export const storageKey = (...parts: string[]) => [PREFIX, ...parts].join(".");
