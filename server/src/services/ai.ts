import { ThreadRepository, ThreadDocument } from "../repositories/thread";
import { AppError, ValidationError } from "../errors";
import { AppSettingsRepository } from "../repositories/appSettings";
import { MailCategory } from "../domain/entities";

export interface AiSettings {
  apiUrl: string;
  apiKey: string;
  model: string;
}

export interface AiPublicSettings {
  apiUrl: string;
  model: string;
  hasApiKey: boolean;
  configured: boolean;
}

const AI_SETTINGS_KEY = "ai";
const CLASSIFY_CATEGORIES = new Set<MailCategory>([
  "important",
  "social",
  "promotions",
  "spam",
  "primary",
]);

function normalizeBase(apiUrl: string): string {
  let trimmed = apiUrl.trim().replace(/\/+$/, "");
  trimmed = trimmed.replace(/\/chat\/completions$/i, "");
  if (!/\/v\d+$/i.test(trimmed)) trimmed = `${trimmed}/v1`;
  return trimmed;
}

function chatCompletionsUrl(apiUrl: string): string {
  return `${normalizeBase(apiUrl)}/chat/completions`;
}

function modelsUrl(apiUrl: string): string {
  return `${normalizeBase(apiUrl)}/models`;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const candidates = [cleaned];
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first >= 0 && last > first) {
    candidates.push(cleaned.slice(first, last + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try next candidate
    }
  }

  return null;
}

function validateApiUrl(apiUrl: string): string {
  const trimmed = apiUrl.trim().replace(/\/+$/, "");
  if (!trimmed) throw new ValidationError("API URL is required");

  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError("API URL must be a valid URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ValidationError("API URL must start with http:// or https://");
  }

  return trimmed;
}

export class AiService {
  constructor(
    private readonly settingsRepository: AppSettingsRepository,
    private readonly threadRepository: ThreadRepository,
  ) {}

  async getSettings(): Promise<AiSettings | null> {
    const raw =
      await this.settingsRepository.get<Partial<AiSettings>>(AI_SETTINGS_KEY);

    if (!raw) return null;
    return {
      apiUrl: raw.apiUrl ?? "",
      apiKey: raw.apiKey ?? "",
      model: raw.model ?? "",
    };
  }

  async isConfigured(): Promise<boolean> {
    const settings = await this.getSettings();
    return Boolean(settings?.apiUrl && settings?.model);
  }

  async getPublicSettings(): Promise<AiPublicSettings> {
    const settings = await this.getSettings();
    const apiUrl = settings?.apiUrl ?? "";
    const model = settings?.model ?? "";
    return {
      apiUrl,
      model,
      hasApiKey: Boolean(settings?.apiKey),
      configured: Boolean(apiUrl && model),
    };
  }

  async getStatus(): Promise<{ configured: boolean; model?: string }> {
    const settings = await this.getSettings();
    const configured = Boolean(settings?.apiUrl && settings?.model);
    return configured ? { configured, model: settings?.model } : { configured };
  }

  async saveSettings(input: {
    apiUrl: string;
    model: string;
    apiKey?: string;
    clearApiKey?: boolean;
  }): Promise<AiPublicSettings> {
    const apiUrl = validateApiUrl(input.apiUrl);
    const model = input.model.trim();
    if (!model) throw new ValidationError("Model is required");

    const existing = await this.getSettings();
    let apiKey = existing?.apiKey ?? "";
    if (input.clearApiKey) {
      apiKey = "";
    } else if (input.apiKey !== undefined && input.apiKey.trim() !== "") {
      apiKey = input.apiKey.trim();
    }

    await this.settingsRepository.set(AI_SETTINGS_KEY, {
      apiUrl,
      apiKey,
      model,
    });

    await this.threadRepository.resetAiChecks();
    return this.getPublicSettings();
  }

  async listModels(input?: {
    apiUrl?: string;
    apiKey?: string;
  }): Promise<string[]> {
    const saved = await this.getSettings();
    const apiUrl = validateApiUrl(input?.apiUrl?.trim() || saved?.apiUrl || "");
    const apiKey = input?.apiKey?.trim() || saved?.apiKey || "";

    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    let res: Response;
    try {
      res = await fetch(modelsUrl(apiUrl), {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(20000),
      });
    } catch (err: any) {
      throw new AppError(
        `Could not reach the AI provider: ${err?.message ?? "network error"}`,
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    const text = await res.text();
    if (!res.ok) {
      throw new AppError(
        `AI provider returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`,
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    let data: any;

    try {
      data = JSON.parse(text);
    } catch {
      throw new AppError(
        "AI provider returned an invalid model list",
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    const items: any[] = Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data)
        ? data
        : [];

    const ids = items
      .map((m) => (typeof m === "string" ? m : (m?.id ?? m?.name)))
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
  }

  async testConnection(): Promise<{ ok: true; reply: string }> {
    const reply = await this.chat(
      [
        {
          role: "system",
          content: "You are a connectivity check. Reply with OK.",
        },
        { role: "user", content: "Reply with OK." },
      ],
      { maxTokens: 8, temperature: 0 },
    );

    return { ok: true, reply: reply.trim().slice(0, 80) };
  }

  async refineEmail(input: {
    subject: string;
    body: string;
    instruction?: string;
  }): Promise<{ subject: string; body: string }> {
    const subject = input.subject ?? "";
    const body = input.body ?? "";
    if (!body.trim() && !subject.trim()) {
      throw new ValidationError("Write a draft before asking AI to refine it");
    }

    const instruction = input.instruction?.trim();
    const system = [
      "You are an expert email editor.",
      "Rewrite the user's email draft so it is clear, concise, warm and professional.",
      "Keep the original language, intent, names, dates, numbers and factual details.",
      "Do not invent facts, promises, links or recipients.",
      "Keep the body as plain text with natural line breaks; do not use markdown.",
      "If a subject is present, improve it so it is specific and short.",
      'Respond ONLY with valid JSON with exactly two string keys: {"subject":"...","body":"..."}.',
    ].join(" ");

    const user = [
      `Subject: ${subject || "(none)"}`,
      "",
      "Body:",
      body || "(empty)",
      instruction
        ? `\nAdditional instruction from the sender: ${instruction}`
        : "",
    ].join("\n");

    const raw = await this.chat(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      { maxTokens: 1500, temperature: 0.3 },
    );

    const parsed = extractJsonObject(raw);
    if (!parsed) {
      throw new AppError(
        "The AI provider returned an unexpected response. Try again or pick a different model.",
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    const nextSubject =
      typeof parsed.subject === "string" ? parsed.subject.trim() : "";
    const nextBody = typeof parsed.body === "string" ? parsed.body : "";
    if (!nextBody.trim() && !nextSubject.trim()) {
      throw new AppError(
        "The AI provider returned an empty suggestion",
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    return {
      subject: nextSubject || subject,
      body: nextBody.trim() ? nextBody : body,
    };
  }

  async classifyEmail(input: {
    subject: string;
    from?: string;
    snippet?: string;
  }): Promise<MailCategory> {
    const system = [
      "You sort incoming email for a team inbox.",
      "Classify the email into exactly one category:",
      "- important: direct work, customer or client mail, invoices, security alerts, personal correspondence, anything needing a reply or action",
      "- social: social network notifications, friend updates, community or forum digests",
      "- promotions: marketing, newsletters, sales, offers, product announcements, subscriptions",
      "- spam: unsolicited bulk mail, scams, phishing, suspicious or irrelevant advertising",
      'Respond ONLY with valid JSON: {"category":"important|social|promotions|spam"}.',
    ].join(" ");

    const user = [
      `From: ${input.from ?? "(unknown)"}`,
      `Subject: ${input.subject || "(no subject)"}`,
      `Preview: ${(input.snippet ?? "").slice(0, 600)}`,
    ].join("\n");

    const raw = await this.chat(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      { maxTokens: 30, temperature: 0 },
    );

    const parsed = extractJsonObject(raw);
    const rawCategory =
      typeof parsed?.category === "string"
        ? parsed.category.trim().toLowerCase()
        : raw
            .trim()
            .toLowerCase()
            .replace(/[^a-z]/g, "");

    if (CLASSIFY_CATEGORIES.has(rawCategory as MailCategory)) {
      return rawCategory as MailCategory;
    }

    return "primary";
  }

  async classifyThread(thread: ThreadDocument): Promise<MailCategory> {
    const category = await this.classifyEmail({
      subject: thread.subject,
      from: thread.participants[0],
      snippet: thread.snippet,
    });

    await this.threadRepository.setCategory(
      thread.id,
      category,
      "ai",
      new Date(),
    );

    return category;
  }

  async classifyPending(limit = 8): Promise<number> {
    if (!(await this.isConfigured())) return 0;
    const threads = await this.threadRepository.findUnclassified(limit);
    let classified = 0;
    for (const thread of threads) {
      try {
        await this.classifyThread(thread);
        classified++;
      } catch {
        await this.threadRepository.markAiChecked(thread.id, new Date());
      }
    }

    return classified;
  }

  async sortMailbox(
    mailboxId: string,
    limit = 12,
  ): Promise<{ classified: number; failed: number; total: number }> {
    if (!(await this.isConfigured())) {
      throw new AppError(
        "AI is not configured. Add an OpenAI-compatible API URL and model in Settings → AI.",
        400,
        "AI_NOT_CONFIGURED",
      );
    }

    const threads = await this.threadRepository.findWithoutCategory(
      limit,
      mailboxId,
    );

    let classified = 0;
    let failed = 0;
    for (const thread of threads) {
      try {
        await this.classifyThread(thread);
        classified++;
      } catch {
        failed++;
        await this.threadRepository.markAiChecked(thread.id, new Date());
      }
    }

    return { classified, failed, total: threads.length };
  }

  private async requireSettings(): Promise<AiSettings> {
    const settings = await this.getSettings();
    if (!settings?.apiUrl || !settings?.model) {
      throw new AppError(
        "AI is not configured. Add an OpenAI-compatible API URL and model in Settings → AI.",
        400,
        "AI_NOT_CONFIGURED",
      );
    }

    return settings;
  }

  private async chat(
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
    options: { maxTokens?: number; temperature?: number } = {},
  ): Promise<string> {
    const settings = await this.requireSettings();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (settings.apiKey) {
      headers.Authorization = `Bearer ${settings.apiKey}`;
    }

    let res: Response;
    try {
      res = await fetch(chatCompletionsUrl(settings.apiUrl), {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: settings.model,
          messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: options.maxTokens ?? 800,
          stream: false,
        }),
        signal: AbortSignal.timeout(45000),
      });
    } catch (err: any) {
      throw new AppError(
        `Could not reach the AI provider: ${err?.message ?? "network error"}`,
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    const text = await res.text();
    if (!res.ok) {
      throw new AppError(
        `AI provider returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`,
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      throw new AppError(
        "AI provider returned invalid JSON",
        502,
        "AI_PROVIDER_ERROR",
      );
    }

    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((part: any) =>
          typeof part === "string" ? part : (part?.text ?? ""),
        )
        .join("");
    }

    throw new AppError(
      "AI provider returned an empty response",
      502,
      "AI_PROVIDER_ERROR",
    );
  }
}
