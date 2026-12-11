import { expect, spyOn, test } from "bun:test";
import { API_URL, getAuthedApi } from "../src/lib/api";

test("awaiting Clerk authentication returns the Eden root client for spaces", async () => {
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => Response.json([]));
  try {
    const controller = new AbortController();
    const { spaces } = await getAuthedApi(async () => "test-token", controller.signal);
    const result = await spaces.get();

    expect(result.data).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(`${API_URL.replace(/\/$/, "")}/spaces`, expect.objectContaining({
      method: "GET",
      headers: expect.objectContaining({ authorization: "Bearer test-token" }),
      signal: controller.signal,
    }));
  } finally {
    fetch.mockRestore();
  }
}, 1_000);
