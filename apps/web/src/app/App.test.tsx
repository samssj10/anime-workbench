import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { App } from "./App";

// Tells React that act() is available so it does not warn in this test environment.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("App shell", () => {
  it("renders the title and a workspace landmark", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(<App />);
    });

    expect(container.querySelector("h1")?.textContent).toBe("Anime Character Asset Workbench");
    expect(container.querySelector("main[aria-label='Workspace']")).not.toBeNull();

    act(() => {
      root.unmount();
    });
  });
});
