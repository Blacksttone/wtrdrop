import { describe, expect, it } from "vitest";
import { linkFromPopupUrl } from "./popup";

describe("linkFromPopupUrl", () => {
  it("reads the in-app link", () => {
    expect(linkFromPopupUrl("com.waterdrop.app://popup?link=%2Fapp%2Fdeliveries%3Fconfirm%3D1")).toBe("/app/deliveries?confirm=1");
  });
  it("ignores other links and outside addresses", () => {
    expect(linkFromPopupUrl("com.waterdrop.app://auth-callback?code=1")).toBeNull();
    expect(linkFromPopupUrl("com.waterdrop.app://popup?link=https%3A%2F%2Fevil.test")).toBeNull();
    expect(linkFromPopupUrl("com.waterdrop.app://popup?link=%2F%2Fevil.test")).toBeNull();
    expect(linkFromPopupUrl(null)).toBeNull();
  });
});
