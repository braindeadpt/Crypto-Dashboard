import { test } from "node:test";
import assert from "node:assert/strict";
import { lqApi, lqBudget } from "./lqapi";

test("paid tools require an atomic reservation, coalesce concurrent reads and keep the last valid timestamp", async (t) => {
  const env = { ...process.env };
  const original = global.fetch;
  t.after(() => { global.fetch = original; process.env = env; });
  process.env.LIQUIDATE_FUN_API_KEY = "test-key";
  process.env.LQAPI_SITE_DAILY_CAP = "1000";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.invalid";
  let mode = "owner";
  let charged = 0;
  let paid = 0;
  let saved = "";
  const time = "2026-01-10T09:00:00.000Z";
  const sample = { meta: { as_of: time }, figures: [] };
  global.fetch = async (url, init) => {
    if (url === "https://redis.invalid") {
      if (mode === "offline") throw new Error("offline");
      const cmd = JSON.parse(String(init?.body));
      if (cmd[0] === "MGET") return Response.json({result: [String(charged), null, null]});
      if (cmd[0] === "SET") return Response.json({result:"OK"});
      if (cmd[2] === 3) {
        saved = cmd.at(-2);
        return Response.json({result: 1});
      }
      assert.equal(cmd[0], "EVAL");
      assert.equal(cmd.at(-3), 500);
      if (mode === "owner") charged++;
      return Response.json({result: [mode, saved]});
    }
    assert.ok(String(url).startsWith("https://mcp.liquidate.fun/v1/context?"));
    paid++;
    if (paid === 2) throw new Error("timeout");
    return Response.json(sample);
  };
  const call = (coin: string) => lqApi("context", {coin}, 7200);
  const responses = await Promise.all(Array.from({length: 50}, () => call("BTC")));
  assert.deepEqual(responses[0], sample);
  assert.equal(paid, 1);
  mode = "stop";
  let state;
  assert.deepEqual(await lqApi("context", {coin:"ETH"}, 7200, s => {state = s;}), sample);
  assert.deepEqual(state, {paused:true,lastGoodAt:time});
  saved = "";
  await assert.rejects(call("SOL"), {code:"budget"});
  mode = "owner";
  await assert.rejects(call("HYPE"), {code:"upstream"});
  assert.equal((await lqBudget()).siteToday, 2);
  mode = "offline";
  await assert.rejects(call("XMR"), {code:"upstream"});
  assert.equal((await lqBudget()).siteToday, null);
  assert.equal(paid, 2);
});
