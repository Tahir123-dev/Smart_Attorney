import test from "node:test";
import assert from "node:assert/strict";
import {
  extractFastApiError,
  getAiBackendUrl,
  proxyAiJson,
} from "../lib/ai-backend-core.mjs";
import {
  buildGroundedSystemPrompt,
  buildOfflineRagReply,
  extractAiPrompt,
  hasAiMention,
} from "../lib/legal-rag-assistant-core.mjs";

test("getAiBackendUrl prefers AI_BACKEND_URL and strips trailing slash", () => {
  const prevAi = process.env.AI_BACKEND_URL;
  const prevPub = process.env.NEXT_PUBLIC_AI_BACKEND_URL;
  try {
    process.env.AI_BACKEND_URL = "http://backend:8000///";
    assert.equal(getAiBackendUrl(), "http://backend:8000");

    delete process.env.AI_BACKEND_URL;
    process.env.NEXT_PUBLIC_AI_BACKEND_URL = "http://localhost:8000/";
    assert.equal(getAiBackendUrl(), "http://localhost:8000");

    delete process.env.NEXT_PUBLIC_AI_BACKEND_URL;
    assert.equal(getAiBackendUrl(), "http://127.0.0.1:8000");
  } finally {
    if (prevAi === undefined) delete process.env.AI_BACKEND_URL;
    else process.env.AI_BACKEND_URL = prevAi;
    if (prevPub === undefined) delete process.env.NEXT_PUBLIC_AI_BACKEND_URL;
    else process.env.NEXT_PUBLIC_AI_BACKEND_URL = prevPub;
  }
});

test("extractFastApiError handles string, detail string, and validation array", () => {
  assert.equal(extractFastApiError("Bad input"), "Bad input");
  assert.equal(
    extractFastApiError({ detail: "Document not found" }),
    "Document not found"
  );
  assert.equal(
    extractFastApiError({
      detail: [{ msg: "Field required" }, { msg: "Invalid UUID" }],
    }),
    "Field required; Invalid UUID"
  );
  assert.equal(extractFastApiError(null, "Fallback"), "Fallback");
});

test("proxyAiJson forwards FastAPI JSON success and error payloads", async () => {
  const origFetch = globalThis.fetch;
  const prevUrl = process.env.AI_BACKEND_URL;
  process.env.AI_BACKEND_URL = "http://ai-test.local:8000";

  try {
    globalThis.fetch = async (url) => {
      assert.equal(url, "http://ai-test.local:8000/health");
      return new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const okRes = await proxyAiJson("/health");
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), { status: "ok" });

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ detail: "Invalid UUID" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });

    const errRes = await proxyAiJson("/api/v1/documents/bad");
    assert.equal(errRes.status, 400);
    assert.deepEqual(await errRes.json(), { error: "Invalid UUID" });

    globalThis.fetch = async () => {
      throw new Error("ECONNREFUSED");
    };

    const offlineRes = await proxyAiJson("/health");
    assert.equal(offlineRes.status, 503);
    const body = await offlineRes.json();
    assert.match(body.error, /Unable to reach Python AI backend/);
  } finally {
    globalThis.fetch = origFetch;
    if (prevUrl === undefined) delete process.env.AI_BACKEND_URL;
    else process.env.AI_BACKEND_URL = prevUrl;
  }
});

test("@ai mention parsing and Pakistani legal RAG prompt grounding", () => {
  assert.equal(hasAiMention("@ai what is Section 497 CrPC bail?"), true);
  assert.equal(hasAiMention("Counsel please check @AI injunction rules"), true);
  assert.equal(hasAiMention("email me at user@aimail.com"), false);

  assert.equal(
    extractAiPrompt("@ai: what is Section 497 CrPC bail?"),
    "what is Section 497 CrPC bail?"
  );

  const hits = [
    {
      citation: "2023 SCMR 1234",
      jurisdiction: "PK",
      doc_type: "JUDGMENT",
      title: "Muhammad Aslam v. State",
      snippet: "Grant of bail under Section 497 CrPC is a rule.",
    },
  ];
  const prompt = buildGroundedSystemPrompt("Base instructions", hits);
  assert.match(prompt, /\[Verified Pakistani Legal Corpus\]/);
  assert.match(prompt, /2023 SCMR 1234/);

  const offlineReply = buildOfflineRagReply("bail Section 497", hits);
  assert.match(offlineReply, /2023 SCMR 1234/);
  assert.match(offlineReply, /AI_API_KEY/);
});
