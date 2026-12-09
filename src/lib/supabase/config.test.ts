import assert from "node:assert/strict";
import test from "node:test";
import { resolveSupabaseConfiguration } from "./config.ts";

test("accepts HTTPS Supabase endpoints", () => {
  assert.deepEqual(
    resolveSupabaseConfiguration(
      "https://project.supabase.co",
      "public-key",
      true,
    ),
    {
      status: "configured",
      url: "https://project.supabase.co",
      key: "public-key",
    },
  );
});

test("allows HTTP only for loopback development endpoints", () => {
  assert.equal(
    resolveSupabaseConfiguration(
      "http://127.0.0.1:54321",
      "public-key",
      false,
    ).status,
    "configured",
  );
  assert.deepEqual(
    resolveSupabaseConfiguration(
      "http://api.example.com",
      "public-key",
      false,
    ),
    { status: "invalid", reason: "https-required" },
  );
  assert.deepEqual(
    resolveSupabaseConfiguration(
      "http://127.0.0.1:54321",
      "public-key",
      true,
    ),
    { status: "invalid", reason: "https-required" },
  );
});

test("rejects incomplete or credential-bearing Supabase configuration", () => {
  assert.deepEqual(
    resolveSupabaseConfiguration("https://project.supabase.co", "", true),
    { status: "invalid", reason: "incomplete" },
  );
  assert.deepEqual(
    resolveSupabaseConfiguration(
      "https://user:password@project.supabase.co",
      "public-key",
      true,
    ),
    { status: "invalid", reason: "url-credentials" },
  );
  assert.deepEqual(
    resolveSupabaseConfiguration(
      "https://project.supabase.co?access_token=secret",
      "public-key",
      true,
    ),
    { status: "invalid", reason: "url-credentials" },
  );
});

test("keeps an absent configuration distinct from an invalid one", () => {
  assert.deepEqual(resolveSupabaseConfiguration("", "", true), {
    status: "unconfigured",
  });
});
