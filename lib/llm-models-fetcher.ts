export type LLMModelInfo = {
  id: string;
  name?: string;
};

export async function fetchLlmModels(options: { baseUrl?: string; apiKey?: string }): Promise<{ ok: boolean; models: LLMModelInfo[]; error?: string }> {
  try {
    const rawBase = options.baseUrl || "https://api.openai.com/v1";
    const apiKey = options.apiKey || "";
    const cleanBase = rawBase.replace(/\/$/, "").replace(/\/(chat\/completions|completions|embeddings|messages)$/i, "");
    const modelsUrl = /\/models$/i.test(cleanBase) ? cleanBase : `${cleanBase}/models`;

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const res = await fetch(modelsUrl, { method: "GET", headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { ok: false, models: [], error: err.error?.message || `HTTP ${res.status}` };
    }

    const data = await res.json();
    let models: LLMModelInfo[] = [];
    if (Array.isArray(data?.data)) {
      models = data.data.map((m: any) => ({ id: m.id, name: m.id }));
    } else if (Array.isArray(data?.models)) {
      models = data.models.map((m: any) => {
        const id = (m.name || m.id || "").replace(/^models\//, "");
        return { id, name: id };
      });
    }
    return { ok: true, models };
  } catch (err: any) {
    return { ok: false, models: [], error: err.message || "请求模型列表失败" };
  }
}
