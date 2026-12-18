import { ApiError, GoogleGenAI } from "@google/genai";
import { setTimeout as delay } from "node:timers/promises";
import { config } from "./config.js";

export type ModelEvent =
  | { type: "delta"; text: string }
  | { type: "usage"; promptTokens: number; completionTokens: number };

type ModelRequest = {
  system: string;
  prompt: string;
  images: Buffer[];
  schema?: object;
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
        const stream = await this.ai.models.generateContentStream({
          model: config.LLM_MODEL,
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
        });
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
            throw new Error("Model generation was interrupted.");
          if (reason === "STOP") finished = true;
          if (chunk.text) yield { type: "delta", text: chunk.text };
        }
        if (!finished) throw new Error("Incomplete model stream.");
        return;
      } catch (error) {
        signal.throwIfAborted();
        // Never replay a partially delivered response.
        if (started || attempt >= 2 || !transient(error)) throw error;
        await delay(250 * 2 ** attempt, undefined, { signal });
      }
    }
  }
}
