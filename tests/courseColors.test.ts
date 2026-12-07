import { describe, expect, it } from "vitest";
import {
  COURSE_COLORS,
  COURSE_COLOR_KEYS,
  assignPlanColors,
  classColorKeyFor,
  getCourseColor,
} from "@/lib/courseColors";
import {
  classSchema,
  planDataSchema,
  timetableSchema,
} from "@/lib/schedule/types";

describe("courseColors", () => {
  it("defines the 10-key palette with distinct accent AND bar tokens", () => {
    expect(COURSE_COLOR_KEYS).toEqual([
      "indigo",
      "teal",
      "plum",
      "ocean",
      "forest",
      "slate",
      "rose",
      "cocoa",
      "olive",
      "violet",
    ]);
    const accents = COURSE_COLOR_KEYS.map((k) => COURSE_COLORS[k].accent);
    const bars = COURSE_COLOR_KEYS.map((k) => COURSE_COLORS[k].bar);
    expect(new Set(accents).size).toBe(COURSE_COLOR_KEYS.length);
    expect(new Set(bars).size).toBe(COURSE_COLOR_KEYS.length);
    // None of the course hues collide with earned Amber or destructive Red.
    const all = [...accents, ...bars].map((c) => c.toUpperCase());
    expect(all).not.toContain("#B45309");
    expect(all).not.toContain("#C62828");
    // Every token resolves through the dual-mode CSS custom properties
    // (Pandan system) with a concrete light-hex fallback.
    for (const key of COURSE_COLOR_KEYS) {
      const token = COURSE_COLORS[key];
      expect(token.accent).toMatch(/^var\(--course-\w+-accent, #/);
      expect(token.bar).toMatch(/^var\(--course-\w+-bar, #/);
      expect(token.surface).toMatch(/^var\(--course-\w+-surface, #/);
      expect(token.border).toMatch(/^var\(--course-\w+-border, #/);
      expect(token.label.length).toBeGreaterThan(0);
    }
  });

  it("labels the Pandan course hues (Pandan leads as default)", () => {
    expect(COURSE_COLORS.indigo.label).toBe("Pandan");
    expect(COURSE_COLORS.teal.label).toBe("Lagoon");
    expect(COURSE_COLORS.plum.label).toBe("Berry");
    expect(COURSE_COLORS.ocean.label).toBe("Sky");
    expect(COURSE_COLORS.forest.label).toBe("Leaf");
    expect(COURSE_COLORS.slate.label).toBe("Graphite");
    expect(COURSE_COLORS.rose.label).toBe("Rose");
    expect(COURSE_COLORS.cocoa.label).toBe("Cocoa");
    expect(COURSE_COLORS.olive.label).toBe("Olive");
    expect(COURSE_COLORS.violet.label).toBe("Violet");
    // The default course is Pandan.
    expect(COURSE_COLORS.indigo.bar).toContain("#0E6B53");
  });

  it("falls back to indigo (Pandan) when color is missing or undefined", () => {
    expect(getCourseColor(undefined)).toEqual(COURSE_COLORS.indigo);
    expect(getCourseColor("teal")).toEqual(COURSE_COLORS.teal);
  });

  it("auto-assigns distinct colors for up to 10 plans and respects explicit choices", () => {
    const map = assignPlanColors([
      { id: "p1", data: { color: "plum" } },
      { id: "p2", data: {} },
      { id: "p3", data: {} },
      { id: "p4", data: { color: "teal" } },
      { id: "p5", data: {} },
      { id: "p6", data: {} },
      { id: "p7", data: {} },
      { id: "p8", data: {} },
      { id: "p9", data: {} },
      { id: "p10", data: {} },
    ]);
    expect(map.get("p1")).toBe("plum");
    expect(map.get("p4")).toBe("teal");
    // Every plan gets a distinct palette key
    expect(new Set(map.values()).size).toBe(10);
  });

  it("cycles cleanly after the palette is exhausted", () => {
    const total = COURSE_COLOR_KEYS.length;
    const plans = Array.from({ length: total + 2 }, (_, i) => ({
      id: `p${i + 1}`,
      data: {},
    }));
    const map = assignPlanColors(plans);
    expect(map.size).toBe(total + 2);
    expect(map.get(`p${total + 1}`)).toBe(COURSE_COLOR_KEYS[0]);
    expect(map.get(`p${total + 2}`)).toBe(COURSE_COLOR_KEYS[1]);
  });

  it("validates optional PlanData.color cleanly without breaking older plans", () => {
    const base = {
      version: 1 as const,
      source: "manual" as const,
      model: null,
      deliverables: [],
      rubric: [],
      format_requirements: {
        word_count: null,
        citation_style: null,
        other: null,
      },
      warnings: [],
      steps: [],
      settings: { bufferDays: 1 },
    };
    expect(planDataSchema.safeParse(base).success).toBe(true);
    expect(planDataSchema.safeParse({ ...base, color: "ocean" }).success).toBe(
      true,
    );
    expect(
      planDataSchema.safeParse({ ...base, color: "neon-pink" }).success,
    ).toBe(false);
  });

  describe("classColorKeyFor (subject color-coding)", () => {
    const classes = [
      { name: "Calculus Lecture" },
      { name: "Networks Lab", color: "ocean" as const },
      // Same subject offered twice (e.g. two sections) — same name.
      { name: "Calculus Lecture" },
      { name: "History" },
    ];

    it("auto-assigns deterministic distinct colors per subject name (alphabetical)", () => {
      // Alphabetical: Calculus Lecture, History, Networks Lab -> keys 0, 1, 2.
      expect(classColorKeyFor("Calculus Lecture", classes)).toBe("indigo");
      expect(classColorKeyFor("History", classes)).toBe("teal");
      // The explicit Networks Lab choice wins over auto.
      expect(classColorKeyFor("Networks Lab", classes)).toBe("ocean");
    });

    it("gives every class with the same subject name the same color", () => {
      // Auto path: both "Calculus Lecture" entries share the auto color.
      expect(classColorKeyFor("Calculus Lecture", classes)).toBe("indigo");
      // Explicit color set on ONE of them applies to the whole subject.
      const withExplicit = [
        ...classes,
        { name: "Calculus Lecture", color: "forest" as const },
      ];
      expect(classColorKeyFor("Calculus Lecture", withExplicit)).toBe("forest");
    });

    it("cycles cleanly after the palette is exhausted", () => {
      const total = COURSE_COLOR_KEYS.length;
      const many = Array.from({ length: total + 2 }, (_, i) => ({
        name: `S${String(i + 1).padStart(2, "0")}`,
      }));
      const keys = many.map((c) => classColorKeyFor(c.name, many));
      expect(keys[total]).toBe(keys[0]);
      expect(keys[total + 1]).toBe(keys[1]);
      expect(new Set(keys.slice(0, total)).size).toBe(total);
    });

    it("returns undefined for a name not present in the class list", () => {
      expect(classColorKeyFor("Ghost", classes)).toBeUndefined();
    });

    it("classSchema accepts the optional subject color and rejects unknown keys", () => {
      const base = {
        id: "c1",
        day: 0,
        start: "09:00",
        end: "10:00",
        name: "Calculus",
      };
      expect(classSchema.safeParse(base).success).toBe(true);
      expect(
        classSchema.safeParse({ ...base, color: "lagoon-x" }).success,
      ).toBe(false);
      const parsed = timetableSchema.safeParse({
        version: 1,
        skipped: false,
        studyWindow: { start: "08:00", end: "22:00" },
        maxHoursPerDay: 4,
        breakMinutes: 0,
        preferredTime: null,
        classes: [{ ...base, color: "ocean" }],
        daysOff: [],
        busy: [],
      });
      expect(parsed.success).toBe(true);
    });
  });
});
