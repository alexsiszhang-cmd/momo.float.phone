import { simpleLLMCall } from "@/lib/api-helpers";

export async function testLlmConnection(options: { baseUrl?: string; apiKey?: string; model?: string }): Promise<{ ok: boolean; msg: string }> {
  try {
    if (!options.model) {
      return { ok: false, msg: "未选择或填入目标模型" };
    }
    const config = {
      id: "temp-test",
      name: "Test",
      provider: "Custom" as const,
      apiKey: options.apiKey || "",
      baseUrl: options.baseUrl,
      defaultModel: options.model,
    };
    const res = await simpleLLMCall(
      config,
      [{ role: "user", content: "hi" }],
      { max_tokens: 16, temperature: 0.1 }
    );
    if (res.error || !res.content) {
      return { ok: false, msg: res.error || "模型返回了空回复" };
    }
    return { ok: true, msg: "连通测试成功！" };
  } catch (err: any) {
    return { ok: false, msg: err.message || "连通测试失败" };
  }
}
