import { describe, expect, it } from "vitest";
import type { CustomerListRow } from "@/types/db";
import { searchCustomers } from "./CustomerSearch";

const row = (customer_name: string, extra: Partial<CustomerListRow> = {}) => ({ id: customer_name, customer_name, phone: null, address: "", account_name: null, branch_name: null, ...extra }) as CustomerListRow;
const list = [
  row("Ravi Kumar", { phone: "98765 43210", address: "12 Anna Nagar" }),
  row("Arun Ravi", { address: "T Nagar" }),
  row("Priya", { branch_name: "Office", address: "Guindy" }),
  row("Kavya", { address: "Ravi Street, Adyar" }),
];
const names = (q: string) => searchCustomers(list, q).map((c) => c.customer_name);

describe("searchCustomers", () => {
  it("puts names that start with the text first, then name words, then address", () => {
    expect(names("ravi")).toEqual(["Ravi Kumar", "Arun Ravi", "Kavya"]);
  });
  it("finds by phone digits, branch and area", () => {
    expect(names("43210")).toEqual(["Ravi Kumar"]);
    expect(names("office")).toEqual(["Priya"]);
    expect(names("guindy")).toEqual(["Priya"]);
  });
  it("empty text shows nothing", () => { expect(names("  ")).toEqual([]); });
});
