import { describe, expect, it } from "vitest";

import { messages, type MessageKey } from "./i18n";
import { PROPOSAL_RULES, proposalFieldReasonSchema } from "./proposals";

describe("PROPOSAL_RULES", () => {
  it("keeps the numbers of the specification in one place", () => {
    expect(PROPOSAL_RULES).toEqual({
      maxPerWindow: 5,
      windowMs: 60 * 60 * 1000,
      minFillMs: 3000,
      duplicateRadiusMeters: 50,
      honeypotField: "website",
      elapsedField: "elapsedMs",
    });
  });
});

describe("proposalFieldReasonSchema", () => {
  it("knows the reason for a point outside the pilot city", () => {
    expect(proposalFieldReasonSchema.parse("outside_city")).toBe("outside_city");
    expect(proposalFieldReasonSchema.safeParse("outside-city").success).toBe(false);
  });

  it("gives every reason its own message in i18n", () => {
    for (const reason of proposalFieldReasonSchema.options) {
      // Опечатка в коде причины осталась бы плейсхолдером в интерфейсе.
      expect(messages[`form.error.${reason}` as MessageKey], reason).toEqual(expect.any(String));
    }
  });
});
