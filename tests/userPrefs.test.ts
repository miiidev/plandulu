import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_USER_PREFS,
  USER_PREFS_KEY,
  loadUserPrefs,
  saveUserPrefs,
  updateUserPrefs,
  userPrefsSchema,
} from "@/lib/userPrefs";

function stubLocalStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    matchMedia: () => ({ matches: false }),
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("userPrefs", () => {
  it("defaults parse to the specified values", () => {
    expect(DEFAULT_USER_PREFS).toEqual({
      defaultBufferDays: 1,
      defaultFocusPreset: "50/10",
      weekMobileSpan: "week",
      weekDimClasses: false,
      weekDensity: "compact",
      animations: true,
    });
  });

  it("returns defaults without window (SSR-safe)", () => {
    expect(loadUserPrefs()).toEqual(DEFAULT_USER_PREFS);
  });

  it("returns defaults for missing, corrupt, or partial data and strips legacy theme keys", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => "{not json",
        setItem: () => {},
      },
    });
    expect(loadUserPrefs()).toEqual(DEFAULT_USER_PREFS);

    vi.unstubAllGlobals();
    const store = stubLocalStorage();
    // Legacy saved dark-mode preference is stripped cleanly without breaking valid fields.
    store.set(
      USER_PREFS_KEY,
      JSON.stringify({ theme: "dark", defaultBufferDays: 2 }),
    );
    const prefs = loadUserPrefs();
    expect(prefs.defaultBufferDays).toBe(2);
    expect(prefs.weekDensity).toBe("compact");
    expect(Object.keys(prefs)).toEqual(Object.keys(DEFAULT_USER_PREFS));

    store.set(USER_PREFS_KEY, JSON.stringify({ weekDensity: "invalid" }));
    expect(loadUserPrefs().weekDensity).toBe("compact");
  });

  it("roundtrips through localStorage and merges patches", () => {
    const store = stubLocalStorage();
    const next = updateUserPrefs({
      weekDensity: "spacious",
      defaultBufferDays: 2,
    });
    expect(next.weekDensity).toBe("spacious");
    expect(next.defaultBufferDays).toBe(2);
    // Everything else kept the defaults.
    expect(next.defaultFocusPreset).toBe("50/10");

    const reloaded = loadUserPrefs();
    expect(reloaded).toEqual(next);
    expect(store.get(USER_PREFS_KEY)).toBeDefined();
  });

  it("the schema rejects invalid values", () => {
    expect(userPrefsSchema.safeParse({ defaultBufferDays: 4 }).success).toBe(
      false,
    );
    expect(userPrefsSchema.safeParse({ weekDensity: "cozy" }).success).toBe(
      false,
    );
    expect(
      userPrefsSchema.safeParse({ defaultFocusPreset: "90/20" }).success,
    ).toBe(false);
  });

  it("saveUserPrefs never throws without storage", () => {
    vi.stubGlobal("window", undefined);
    expect(() => saveUserPrefs(DEFAULT_USER_PREFS)).not.toThrow();
  });
});
