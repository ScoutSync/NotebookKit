import { describe, expect, it } from "vitest";

import { createNotebookThemeBridge } from "../src";

describe("theme bridge", () => {
  it("maps host design tokens into notebook theme tokens", () => {
    const bridge = createNotebookThemeBridge({
      colors: {
        surface: "#ffffff",
        border: "#111111",
        text: "#222222",
        accent: "#ff6600"
      },
      typography: {
        fontFamily: "'Fraunces', serif"
      },
      spacing: {
        unit: 6
      },
      icons: {
        run: "play-circle"
      }
    });

    expect(bridge.theme.colors.accent).toBe("#ff6600");
    expect(bridge.spacing(2)).toBe("12px");
    expect(bridge.icon("run")).toBe("play-circle");
  });
});
