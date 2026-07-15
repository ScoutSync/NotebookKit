import { createNotebookTheme, type NotebookTheme } from "./view";

export interface HostDesignTokens {
  colors?: Partial<NotebookTheme["colors"]>;
  typography?: {
    fontFamily?: string;
  };
  spacing?: {
    unit?: number;
  };
  icons?: Record<string, string>;
}

export interface NotebookThemeBridge {
  theme: NotebookTheme;
  spacing(multiplier: number): string;
  icon(name: string): string | undefined;
}

export function createNotebookThemeBridge(tokens: HostDesignTokens = {}): NotebookThemeBridge {
  const unit = tokens.spacing?.unit ?? 8;
  const icons = { ...(tokens.icons ?? {}) };

  return {
    theme: createNotebookTheme({
      colors: {
        ...tokens.colors
      },
      fontFamily: tokens.typography?.fontFamily
    }),
    spacing(multiplier) {
      return `${Math.max(0, multiplier) * unit}px`;
    },
    icon(name) {
      return icons[name];
    }
  };
}
