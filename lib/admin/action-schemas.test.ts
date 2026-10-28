import { describe, expect, it } from "vitest";
import { REQUEST_GONE, parseAddPlacement, parseApproveClaim, parseRejectClaim, parseUpdatePlacement } from "./action-schemas";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const M = "00000000-0000-4000-8000-000000000003";

function form(values: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) for (const one of Array.isArray(v) ? v : [v]) data.append(k, one);
  return data;
}

describe("claim decisions", () => {
  it("parses an approval with or without removing the team", () => {
    expect(parseApproveClaim(form({ employer_id: A, user_id: B }))).toEqual({ ok: true, value: { employerId: A, userId: B, removeOthers: false } });
    expect(parseApproveClaim(form({ employer_id: A, user_id: B, remove_others: "on" }))).toMatchObject({ ok: true, value: { removeOthers: true } });
  });

  it("refuses an approval without an account or with forged ids", () => {
    expect(parseApproveClaim(form({ employer_id: A, user_id: "" }))).toMatchObject({ ok: false, message: REQUEST_GONE });
    expect(parseApproveClaim(form({ employer_id: "1 or 1=1", user_id: B }))).toMatchObject({ ok: false, message: REQUEST_GONE });
  });

  it("parses a rejection: a blank user is a claim with no account, membership ids deduplicated", () => {
    expect(parseRejectClaim(form({ employer_id: A, user_id: "", end_membership: [M, M] }))).toEqual({
      ok: true,
      value: { employerId: A, userId: null, endMembershipIds: [M] },
    });
    expect(parseRejectClaim(form({ employer_id: A, user_id: B }))).toMatchObject({ ok: true, value: { userId: B, endMembershipIds: [] } });
    expect(parseRejectClaim(form({ employer_id: A, user_id: B, end_membership: "x" }))).toMatchObject({ ok: false });
  });
});

describe("featured placements", () => {
  it("parses a new placement: weight, notes and an optional county end date", () => {
    expect(parseAddPlacement(form({ employer_id: A, weight: "2", notes: "  Spring pilot  ", ends_on: "2027-06-30" }))).toEqual({
      ok: true,
      value: { employer_id: A, weight: 2, notes: "Spring pilot", ends_on: "2027-06-30T07:00:00.000Z" },
    });
    expect(parseAddPlacement(form({ employer_id: A, weight: "1", notes: "", ends_on: "" }))).toMatchObject({ ok: true, value: { notes: null, ends_on: null } });
  });

  it("names each bad field", () => {
    const parsed = parseAddPlacement(form({ employer_id: "", weight: "0", notes: "n".repeat(201), ends_on: "June" }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.fieldErrors).toEqual({
      employer_id: "Choose a member employer.",
      weight: "Enter a weight from 1 to 100.",
      notes: "Keep the notes under 201 characters.",
      ends_on: "Enter the end as a date, like 2027-06-30.",
    });
    expect(parsed.message).toBe("Choose a member employer.");
    expect(parseAddPlacement(form({ employer_id: A, weight: "101" }))).toMatchObject({ ok: false, message: "Enter a weight from 1 to 100." });
  });

  it("parses pause, resume, end and weight, and refuses anything else", () => {
    expect(parseUpdatePlacement(form({ placement_id: A, intent: "pause" }))).toEqual({ ok: true, value: { placementId: A, intent: "pause" } });
    expect(parseUpdatePlacement(form({ placement_id: A, intent: "end" }))).toMatchObject({ ok: true, value: { intent: "end" } });
    expect(parseUpdatePlacement(form({ placement_id: A, intent: "weight", weight: "7" }))).toEqual({ ok: true, value: { placementId: A, intent: "weight", weight: 7 } });
    expect(parseUpdatePlacement(form({ placement_id: A, intent: "weight", weight: "-1" }))).toMatchObject({ ok: false, message: "Enter a weight from 1 to 100." });
    expect(parseUpdatePlacement(form({ placement_id: A, intent: "delete" }))).toEqual({ ok: false, message: "Choose an action.", fieldErrors: {} });
    expect(parseUpdatePlacement(form({ placement_id: "nope", intent: "pause" }))).toMatchObject({ ok: false, message: "That placement could not be found. Reload the page." });
  });
});
