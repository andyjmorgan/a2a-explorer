import { describe, expect, test } from "vitest";
import { ApiError, StreamError } from "@/lib/api";
import { describeError, isBusyRejection } from "./errors";

describe("describeError", () => {
  test("A2A errors keep the upstream message and code", () => {
    const err = new ApiError(409, JSON.stringify({ error: "a2a_error", code: "InvalidRequest", codeValue: -32600, message: "turn is running" }));
    expect(describeError(err)).toEqual({ title: "The agent returned an error", detail: "turn is running", code: "InvalidRequest", status: 409 });
    expect(isBusyRejection(describeError(err))).toBe(true);
  });

  test("backend codes get a readable title", () => {
    const err = new ApiError(502, JSON.stringify({ error: "upstream_unreachable", message: "connection refused" }));
    expect(describeError(err)).toMatchObject({ title: "The agent could not be reached", detail: "connection refused", status: 502 });
    expect(isBusyRejection(describeError(err))).toBe(false);
  });

  test("unknown codes, plain bodies, stream errors and other throws", () => {
    expect(describeError(new ApiError(400, JSON.stringify({ error: "weird", innerMessage: "inner" })))).toMatchObject({ title: "weird", detail: "inner" });
    expect(describeError(new ApiError(500, "oops"))).toEqual({ title: "Request failed (500)", detail: "oops", status: 500 });
    expect(describeError(new StreamError({ error: "a2a_error", codeValue: -32001, message: "gone" }))).toMatchObject({ code: "-32001", detail: "gone" });
    expect(describeError(new Error("x"))).toEqual({ title: "x" });
    expect(describeError("y")).toEqual({ title: "y" });
  });
});
