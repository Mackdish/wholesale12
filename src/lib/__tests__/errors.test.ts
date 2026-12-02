import { describe, it, expect } from "vitest";
import { errorMessage, PERMISSION_MESSAGE, roleLabel } from "../errors";

describe("permission error messages", () => {
  it("explains database role blocks in plain words", () => {
    expect(errorMessage({ code: "42501", message: 'new row violates row-level security policy for table "products"' })).toBe(PERMISSION_MESSAGE);
  });
  it("explains Forbidden from server actions", () => {
    expect(errorMessage(new Error("Forbidden"))).toBe(PERMISSION_MESSAGE);
  });
  it("keeps other error messages unchanged", () => {
    expect(errorMessage(new Error("Product not found"))).toBe("Product not found");
  });
  it("labels roles for the menu", () => {
    expect(roleLabel(["storekeeper"])).toBe("Store Keeper");
    expect(roleLabel([])).toBe("No role");
  });
});
