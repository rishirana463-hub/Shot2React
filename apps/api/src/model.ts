import { ApiError, GoogleGenAI } from "@google/genai";
import { setTimeout as delay } from "node:timers/promises";
import { config } from "./config.js";

export type ModelEvent =
  | { type: "retry"; status: number; fallbackModel?: string }
  | { type: "delta"; text: string }
  | { type: "usage"; promptTokens: number; completionTokens: number };

type ModelRequest = {
  system: string;
  prompt: string;
  images: Buffer[];
  schema?: object;
  optional?: boolean;
  maxOutputTokens: number;
  signal: AbortSignal;
};

export interface ModelProvider {
  stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}

function transient(error: unknown) {
  if (error instanceof ApiError)
    return [408, 429, 500, 502, 503, 504].includes(error.status);
  return error instanceof TypeError && error.message === "fetch failed";
}

export class GeminiProvider implements ModelProvider {
  private readonly ai = new GoogleGenAI({ apiKey: config.LLM_API_KEY });
  // A provider belongs to one generation. Never change the process default.
  private model = config.LLM_MODEL;

  async checkModel() {
    try {
      const model = await this.ai.models.get({
        model: config.LLM_MODEL,
        config: { abortSignal: AbortSignal.timeout(8000) },
      });
      if (
        model.supportedActions &&
        !model.supportedActions.includes("generateContent")
      )
        console.warn("LLM_MODEL does not support Gemini content generation.");
    } catch (error) {
      console.warn(
        "Gemini startup check:",
        describeGeminiError(error)?.message ?? "Could not verify LLM_MODEL.",
      );
    }
  }

  async *stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(50_000),
    ]);
    const parts = [
      ...request.images.map((image) => ({
        inlineData: { mimeType: "image/webp", data: image.toString("base64") },
      })),
      { text: request.prompt },
    ];
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      let started = false;
      try {
        const params = {
          model: this.model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: request.system,
            maxOutputTokens: request.maxOutputTokens,
            abortSignal: signal,
            ...(request.schema && {
              responseMimeType: "application/json",
              responseJsonSchema: request.schema,
            }),
          },
        };
        // The checker needs the entire JSON document. Avoid the separate SSE
        // framing failure mode for these steps. Raw baseline output still streams.
        const stream = request.schema
          ? [await this.ai.models.generateContent(params)]
          : await this.ai.models.generateContentStream(params);
        let finished = false;
        for await (const chunk of stream) {
          signal.throwIfAborted();
          started = true;
          const usage = chunk.usageMetadata;
          if (usage)
            yield {
              type: "usage",
              promptTokens: usage.promptTokenCount ?? 0,
              completionTokens:
                (usage.candidatesTokenCount ?? 0) +
                (usage.thoughtsTokenCount ?? 0),
            };
          const reason = chunk.candidates?.[0]?.finishReason;
          if (reason && reason !== "STOP")
            throw new InvalidModelResponse(reason);
          if (reason === "STOP") finished = true;
          if (chunk.text) yield { type: "delta", text: chunk.text };
        }
        if (!finished) throw new InvalidModelResponse();
        return;
      } catch (error) {
        signal.throwIfAborted();
        // Never replay a partially delivered response.
        if (
          error instanceof ApiError &&
          error.status === 429 &&
          retrySeconds(error)
        )
          throw error;
        if (started || request.optional || attempt >= 2 || !transient(error))
          throw error;
        const status = error instanceof ApiError ? error.status : 502;
        const fallback = config.LLM_FALLBACK_MODEL;
        const switchModel =
          status >= 500 && fallback && fallback !== this.model;
        if (switchModel) this.model = fallback;
        yield {
          type: "retry",
          status,
          fallbackModel: switchModel ? this.model : undefined,
        };
        await delay(1000 * 2 ** attempt, undefined, { signal });
      }
    }
  }
}

export class InvalidModelResponse extends Error {}

export class InvalidGeneratedCode extends Error {}

export function previewDiagnostic(message: string) {
  const text = config.LLM_API_KEY
    ? message.replaceAll(config.LLM_API_KEY, "[redacted]")
    : message;
  return text
    .replace(/AIza[\w-]+/g, "[redacted]")
    .replace(/https?:\/\/\S+/gi, "[external URL]")
    .replace(/[A-Z]:[\\/][^\n]+/gi, "[local path]")
    .slice(0, 1600);
}

// The SDK includes the raw provider body in ApiError.message. Extract only
// recognized metadata. Never forward the body, diagnostics or model output.
function details(error: ApiError): { reason?: string; retryDelay?: string }[] {
  try {
    const items = JSON.parse(error.message)?.error?.details;
    return Array.isArray(items)
      ? items.filter((item) => item && typeof item === "object")
      : [];
  } catch {
    return [];
  }
}

function retrySeconds(error: ApiError) {
  for (const { retryDelay } of details(error)) {
    if (
      typeof retryDelay !== "string" ||
      !/^\d{1,6}(?:\.\d+)?s$/.test(retryDelay)
    )
      continue;
    return Math.ceil(Number(retryDelay.slice(0, -1)));
  }
}

export function describeGeminiError(error: unknown) {
  const status = error instanceof ApiError ? error.status : 502;
  if (
    status === 401 ||
    status === 403 ||
    (error instanceof ApiError &&
      status === 400 &&
      details(error).some((d) => d.reason === "API_KEY_INVALID"))
  )
    return {
      status,
      code: "GEMINI_AUTH",
      message:
        "Gemini denied access. Check the server API key and its permissions.",
    };
  if (status === 404)
    return {
      status,
      code: "GEMINI_MODEL",
      message:
        "The configured Gemini model is unavailable. Check LLM_MODEL on the server.",
    };
  if (error instanceof ApiError && status === 429) {
    const seconds = retrySeconds(error);
    return {
      status,
      code: "GEMINI_RATE_LIMIT",
      message: seconds
        ? "Gemini rate limit reached. Retry in " + seconds + " seconds."
        : "Gemini rate limit or quota reached. Retry later or check the provider quota.",
    };
  }
  if (
    status === 408 ||
    status === 504 ||
    (error instanceof Error && error.name === "TimeoutError")
  )
    return {
      status: 504,
      code: "GEMINI_TIMEOUT",
      message:
        "Gemini took too long. Retry with a smaller screenshot or fewer changes.",
    };
  if (error instanceof InvalidGeneratedCode)
    return {
      status,
      code: "GENERATION_INVALID_CODE",
      message:
        "Generated code failed preview checks after repair. Try a simpler layout or a smaller region.",
    };
  if (error instanceof InvalidModelResponse || error instanceof SyntaxError)
    return {
      status,
      code: "GEMINI_RESPONSE",
      message:
        error.message === "MAX_TOKENS"
          ? "Gemini reached its output limit. Try a smaller region."
          : "Gemini returned an invalid or incomplete response. Please retry.",
    };
  if (error instanceof ApiError && status < 500)
    return {
      status,
      code: "GEMINI_REQUEST",
      message:
        "Gemini rejected the generation request. Check the image and model settings.",
    };
  if (error instanceof ApiError || transient(error))
    return {
      status,
      code: "GEMINI_UNAVAILABLE",
      message:
        "Gemini is still unavailable after automatic retries. Wait a minute and retry this project.",
    };
}
