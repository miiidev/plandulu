// Plan storage: the plans table rows (one jsonb document per plan, validated
// with Zod, isolated by Row Level Security). Whole-document reads/writes
// keep tick/move/re-plan atomic (one update).

import type { SupabaseClient } from "@supabase/supabase-js";
import { planDataSchema, type PlanData } from "@/lib/schedule/types";

export interface PlanSummary {
  id: string;
  title: string;
  updated_at: string;
}

/** The user's plans, most recently updated first. */
export async function listPlans(supabase: SupabaseClient): Promise<PlanSummary[]> {
  const { data, error } = await supabase
    .from("plans")
    .select("id, title, updated_at")
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) {
    throw new Error("Could not load your plans.");
  }
  return (data ?? []) as PlanSummary[];
}

export interface LoadedPlan {
  id: string;
  title: string;
  data: PlanData;
}

/** Every plan with its full document (for backups), newest first. */
export async function loadAllPlans(
  supabase: SupabaseClient,
): Promise<LoadedPlan[]> {
  const { data, error } = await supabase
    .from("plans")
    .select("id, title, data")
    .order("updated_at", { ascending: false });
  if (error) {
    throw new Error("Could not load your plans.");
  }
  const out: LoadedPlan[] = [];
  for (const row of data ?? []) {
    const parsed = planDataSchema.safeParse(row.data);
    if (parsed.success) {
      out.push({ id: row.id, title: row.title, data: parsed.data });
    }
  }
  return out;
}

/** One plan by id; null when it does not exist or fails validation. */
export async function loadPlan(
  supabase: SupabaseClient,
  id: string,
): Promise<LoadedPlan | null> {
  const { data, error } = await supabase
    .from("plans")
    .select("id, title, data")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    throw new Error("Could not load the plan.");
  }
  if (!data) return null;
  const parsed = planDataSchema.safeParse(data.data);
  if (!parsed.success) return null;
  return { id: data.id, title: data.title, data: parsed.data };
}

/** Insert a new plan row and return its id. */
export async function createPlan(
  supabase: SupabaseClient,
  title: string,
  data: PlanData,
): Promise<string> {
  const parsed = planDataSchema.parse(data);
  const cleanTitle = title.trim().slice(0, 200) || "Untitled assignment";
  const { data: row, error } = await supabase
    .from("plans")
    .insert({ title: cleanTitle, data: parsed })
    .select("id")
    .single();
  if (error) {
    if (error.message.includes("plan limit")) {
      throw new Error("You've reached the limit of 20 saved plans.");
    }
    throw new Error("Could not save the plan.");
  }
  return row.id;
}

/** Overwrite one plan's document (tick / move / re-plan). */
export async function updatePlan(
  supabase: SupabaseClient,
  id: string,
  data: PlanData,
): Promise<void> {
  const parsed = planDataSchema.parse(data);
  const { error } = await supabase
    .from("plans")
    .update({ data: parsed })
    .eq("id", id);
  if (error) {
    throw new Error("Could not save the plan.");
  }
}

/** Update a plan's title and/or document (editing a saved plan, rename). */
export async function updatePlanRow(
  supabase: SupabaseClient,
  id: string,
  patch: { title?: string; data?: PlanData },
): Promise<void> {
  const update: { title?: string; data?: PlanData } = {};
  if (patch.title !== undefined) {
    update.title = patch.title.trim().slice(0, 200) || "Untitled assignment";
  }
  if (patch.data !== undefined) {
    update.data = planDataSchema.parse(patch.data);
  }
  if (Object.keys(update).length === 0) return;
  const { error } = await supabase.from("plans").update(update).eq("id", id);
  if (error) {
    throw new Error("Could not save the plan.");
  }
}

/** Permanently delete one plan (RLS scopes the delete to the owner). */
export async function deletePlan(
  supabase: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await supabase.from("plans").delete().eq("id", id);
  if (error) {
    throw new Error("Could not delete the plan.");
  }
}
