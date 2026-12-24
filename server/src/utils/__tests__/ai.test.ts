import { describe, expect, it } from "bun:test";
import { mock } from "bun:test";
import {
    AI_TAGS_SYSTEM_PROMPT,
    buildExternalAIChatCompletionsUrl,
    executeAITask,
    normalizeExternalAIBaseUrl,
    stripReasoningTags,
} from "../ai";

describe("normalizeExternalAIBaseUrl", () => {
    it("removes trailing slash", () => {
        expect(normalizeExternalAIBaseUrl("https://api.openai.com/v1/")).toBe("https://api.openai.com/v1");
    });

    it("removes chat completions suffix", () => {
        expect(normalizeExternalAIBaseUrl("https://api.openai.com/v1/chat/completions")).toBe("https://api.openai.com/v1");
    });

    it("removes chat completions suffix after trimming", () => {
        expect(normalizeExternalAIBaseUrl(" https://api.openai.com/v1/chat/completions/ ")).toBe("https://api.openai.com/v1");
    });
});

describe("buildExternalAIChatCompletionsUrl", () => {
    it("builds standard chat completions URL from base URL", () => {
        expect(buildExternalAIChatCompletionsUrl("openai", "https://api.openai.com/v1")).toBe(
            "https://api.openai.com/v1/chat/completions",
        );
    });

    it("normalizes full chat completions URL before rebuilding", () => {
        expect(buildExternalAIChatCompletionsUrl("openai", "https://api.openai.com/v1/chat/completions")).toBe(
            "https://api.openai.com/v1/chat/completions",
        );
    });

    it("falls back to provider preset when api URL is empty", () => {
        expect(buildExternalAIChatCompletionsUrl("openai", "")).toBe(
            "https://api.openai.com/v1/chat/completions",
        );
    });
});

function createConfigReader(values: Record<string, unknown>) {
    return {
        get: async (key: string) => values[key],
    };
}

describe("executeAITask", () => {
    it("skips when AI is disabled", async () => {
        const result = await executeAITask(
            {} as Env,
            createConfigReader({ "ai_summary.enabled": "false" }),
            "hello",
            AI_TAGS_SYSTEM_PROMPT,
        );

        expect(result).toEqual({ result: null, skipped: true });
    });

    it("threads maxTokens to Workers AI", async () => {
        let captured: { model?: string; input?: any } = {};
        const env = {
            AI: {
                run: async (model: string, input: any) => {
                    captured = { model, input };
                    return { response: "tag-one tag-two" };
                },
            },
        } as unknown as Env;

        const result = await executeAITask(
            env,
            createConfigReader({
                "ai_summary.enabled": "true",
                "ai_summary.provider": "worker-ai",
                "ai_summary.model": "qwen-1.5-7b-chat",
            }),
            "hello",
            AI_TAGS_SYSTEM_PROMPT,
            128,
        );

        expect(result.result).toBe("tag-one tag-two");
        expect(captured.model).toBe("@cf/qwen/qwen1.5-7b-chat-awq");
        expect(captured.input.max_tokens).toBe(128);
    });

    it("threads maxTokens to external providers and strips reasoning tags", async () => {
        const originalFetch = globalThis.fetch;
        let requestBody: any = null;
        globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
            requestBody = JSON.parse(String(init?.body || "{}"));
            return new Response(JSON.stringify({
                choices: [{
                    message: { content: "<think>internal reasoning</think>Final answer" },
                }],
            }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
            });
        }) as any;

        try {
            const result = await executeAITask(
                {} as Env,
                createConfigReader({
                    "ai_summary.enabled": "true",
                    "ai_summary.provider": "openai",
                    "ai_summary.model": "gpt-4o-mini",
                    "ai_summary.api_key": "test-key",
                    "ai_summary.api_url": "https://api.openai.com/v1",
                }),
                "hello",
                "system",
                2048,
            );

            expect(requestBody.max_tokens).toBe(2048);
            expect(result.result).toBe("Final answer");
        } finally {
            globalThis.fetch = originalFetch;
        }
    });
});

describe("stripReasoningTags", () => {
    it("removes reasoning blocks and keeps the final answer", () => {
        expect(stripReasoningTags("<think>secret</think>answer")).toBe("answer");
    });
});
