import { describe, expect, it } from "vitest";
import { distanceKm, googleMapsRouteUrls, nearestNeighbourRoute, routeDistanceKm } from "./route";

const p = (id: string, latitude: number, longitude: number) => ({ id, latitude, longitude });

describe("delivery route", () => {
  it("measures distance", () => {
    expect(distanceKm(p("a", 13.08, 80.21), p("b", 13.09, 80.21))).toBeCloseTo(1.11, 1);
  });
  it("visits the nearest stop next", () => {
    const stops = [p("far", 13.2, 80.21), p("near", 13.081, 80.21), p("mid", 13.12, 80.21)];
    expect(nearestNeighbourRoute(stops, p("me", 13.08, 80.21)).map((s) => s.id)).toEqual(["near", "mid", "far"]);
    expect(routeDistanceKm(nearestNeighbourRoute(stops, p("me", 13.08, 80.21)), p("me", 13.08, 80.21))).toBeCloseTo(13.3, 0);
  });
  it("splits long routes into Google Maps legs", () => {
    const stops = Array.from({ length: 12 }, (_, i) => p(String(i), 13 + i / 100, 80));
    const urls = googleMapsRouteUrls(stops);
    expect(urls).toHaveLength(2);
    const first = new URL(urls[0]);
    expect(first.searchParams.get("waypoints")!.split("|")).toHaveLength(9);
    expect(first.searchParams.get("origin")).toBeNull();
    expect(new URL(urls[1]).searchParams.get("origin")).toBe("13.090000,80.000000");
  });
});
