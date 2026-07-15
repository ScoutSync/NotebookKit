export type CommandSource = "core" | "plugin" | "host" | "user";

export interface CommandDescriptor {
  id: string;
  title: string;
  category: string;
  source: CommandSource;
  keybindings?: string[];
  keywords?: string[];
  enabled?: () => boolean;
}

export interface CommandRegistry {
  register(command: CommandDescriptor): void;
  getById(commandId: string): CommandDescriptor | undefined;
  list(): CommandDescriptor[];
}

export interface ShortcutBinding {
  key: string;
  commandId: string;
  when?: () => boolean;
}

export interface ShortcutResolutionInput {
  host?: ShortcutBinding[];
  user?: ShortcutBinding[];
  plugin?: ShortcutBinding[];
  defaults?: ShortcutBinding[];
}

export interface CommandPaletteSearchResult {
  items: CommandDescriptor[];
  groups: string[];
}

export interface CommandPalette {
  search(query: string): CommandPaletteSearchResult;
  markUsed(commandId: string): void;
  getRecent(): CommandDescriptor[];
}

export function createCommandRegistry(): CommandRegistry {
  const commands = new Map<string, CommandDescriptor>();

  return {
    register(command) {
      commands.set(command.id, command);
    },

    getById(commandId) {
      return commands.get(commandId);
    },

    list() {
      return Array.from(commands.values());
    }
  };
}

function normalizeShortcut(shortcut: string): string {
  return shortcut.trim().toLowerCase();
}

export function createShortcutResolver() {
  return {
    resolve(shortcut: string, input: ShortcutResolutionInput): ShortcutBinding | undefined {
      const normalized = normalizeShortcut(shortcut);

      const candidates = [input.host ?? [], input.user ?? [], input.plugin ?? [], input.defaults ?? []];

      for (const sourceBindings of candidates) {
        const matched = sourceBindings.find((binding) => {
          if (normalizeShortcut(binding.key) !== normalized) {
            return false;
          }

          if (!binding.when) {
            return true;
          }

          return binding.when();
        });

        if (matched) {
          return matched;
        }
      }

      return undefined;
    }
  };
}

interface CreateCommandPaletteOptions {
  registry: CommandRegistry;
  recentLimit?: number;
}

function rankMatch(command: CommandDescriptor, query: string): number {
  const normalizedQuery = query.toLowerCase();
  const fields = [command.title, command.id, command.category, ...(command.keywords ?? [])].map((value) =>
    value.toLowerCase()
  );

  let bestScore = Number.POSITIVE_INFINITY;
  fields.forEach((field) => {
    const index = field.indexOf(normalizedQuery);
    if (index >= 0) {
      bestScore = Math.min(bestScore, index);
    }
  });

  return bestScore;
}

export function createCommandPalette(options: CreateCommandPaletteOptions): CommandPalette {
  const recent: string[] = [];
  const recentLimit = options.recentLimit ?? 10;

  return {
    search(query) {
      const normalizedQuery = query.trim().toLowerCase();
      const all = options.registry.list().filter((command) => command.enabled?.() ?? true);

      const items =
        normalizedQuery.length === 0
          ? all
          : all
              .map((command) => ({ command, score: rankMatch(command, normalizedQuery) }))
              .filter((entry) => Number.isFinite(entry.score))
              .sort((left, right) => {
                if (left.score !== right.score) {
                  return left.score - right.score;
                }

                return left.command.title.localeCompare(right.command.title);
              })
              .map((entry) => entry.command);

      return {
        items,
        groups: Array.from(new Set(items.map((item) => item.category)))
      };
    },

    markUsed(commandId) {
      const existingIndex = recent.indexOf(commandId);
      if (existingIndex >= 0) {
        recent.splice(existingIndex, 1);
      }

      recent.unshift(commandId);
      if (recent.length > recentLimit) {
        recent.splice(recentLimit);
      }
    },

    getRecent() {
      return recent
        .map((commandId) => options.registry.getById(commandId))
        .filter((command): command is CommandDescriptor => Boolean(command));
    }
  };
}
