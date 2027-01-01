import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_TEXT_LENGTH = 20_000;

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

// Keep the existing paid default for legacy configurations. Never retry a free
// request against a paid engine. Fish replaced the old free model with S3.
function fishModelId(model: string): string {
  const id = model.toLowerCase();
  if (id === "s2.1-pro-free") return "s3-pro-free";
  if (id === "s3-pro" || id === "s3-pro-free") return id;
  return model || "s2.1-pro";
}

function fishFailure(status: number, hint: string) {
  return NextResponse.json({
    error: "voice_synthesis_failed",
    message: `Fish Audio（HTTP ${status}）${hint}`,
  }, { status: status >= 400 && status <= 599 ? status : 502 });
}

async function fishError(response: Response) {
  // Don't forward upstream diagnostics that may echo text, credentials or IDs.
  const status = response.status;
  const reason = (await response.text().catch(() => "")).slice(0, 1500);
  if (status === 401) return fishFailure(status, "请检查鱼声 API Key 是否有效。");
  if (status === 429 || /rate.limit|concurren|fair.use/i.test(reason)) {
    return fishFailure(status, "请求过于频繁或达到使用限制，请稍后再试。");
  }
  if (status === 402 || /insufficient.credit|quota.exceeded/i.test(reason)) {
    return fishFailure(status, "请检查当前模型的 API 额度和账户用量限制。");
  }
  if (status === 403) return fishFailure(status, "请检查密钥的合成权限和音色访问权限。");
  if (status === 413) return fishFailure(status, "文本过长，请缩短后再试。");
  if (status === 404 || status === 400 || status === 422) {
    return fishFailure(status, "请检查引擎模型和音色 ID。音色 ID 应填写 reference_id，不能填模型名或链接。");
  }
  return fishFailure(status, response.ok ? "没有收到可播放的音频，请核对语音配置。" : "合成请求失败，请稍后重试。");
}

async function upstreamError(response: Response): Promise<NextResponse> {
  const raw = (await response.text().catch(() => "")).slice(0, 800);
  let message = raw;
  try {
    const payload = JSON.parse(raw) as Record<string, unknown>;
    const detail = payload.detail;
    message = typeof payload.message === "string"
      ? payload.message
      : typeof detail === "string"
        ? detail
        : detail && typeof detail === "object" && typeof (detail as Record<string, unknown>).message === "string"
          ? String((detail as Record<string, unknown>).message)
          : raw;
  } catch { /* 上游也可能返回纯文本 */ }
  return NextResponse.json({ error: "voice_synthesis_failed", message: message || `HTTP ${response.status}` }, { status: response.status });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const provider = clean(body.provider, 40);
  const apiKey = clean(body.apiKey, 500);
  const text = clean(body.text, MAX_TEXT_LENGTH);
  const voiceId = clean(body.voiceId, 300);
  const model = clean(body.model, 120);
  if (!apiKey || !text || !voiceId) {
    const message = !apiKey
      ? "API Key 未配置"
      : !voiceId
        ? "Voice ID 未配置"
        : "语音文本为空";
    return NextResponse.json({ error: "missing_voice_parameters", message }, { status: 400 });
  }

  try {
    let response: Response;
    if (provider === "FishAudio") {
      const engine = fishModelId(model);
      if (/^(s3|s2(?:\.1)?)-pro(-free)?$/i.test(voiceId) || /^https?:/i.test(voiceId)) {
        return NextResponse.json({ error: "invalid_voice_id", message: "请在默认音色中填写鱼声音色 ID，不能填模型名或链接。" }, { status: 400 });
      }
      const speech = { text, reference_id: voiceId, format: "mp3" };
      const isS3 = engine === "s3-pro" || engine === "s3-pro-free";
      response = await fetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          model: engine,
        },
        body: JSON.stringify(isS3 ? speech : { ...speech, mp3_bitrate: 128, normalize: true, latency: "normal" }),
        signal: AbortSignal.timeout(120_000),
      });
    } else if (provider === "ElevenLabs") {
      const speed = typeof body.speechSpeed === "number" && Number.isFinite(body.speechSpeed)
        ? Math.min(1.2, Math.max(0.7, body.speechSpeed))
        : 1;
      response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({ text, model_id: model || "eleven_multilingual_v2", voice_settings: { speed } }),
        signal: AbortSignal.timeout(120_000),
      });
    } else {
      return NextResponse.json({ error: "unsupported_voice_provider", message: "不支持的语音服务商" }, { status: 400 });
    }

    const type = response.headers.get("content-type") || "";
    if (provider === "FishAudio" && (!response.ok || /json|^text\//i.test(type))) return fishError(response);
    if (!response.ok) return upstreamError(response);
    const audio = await response.arrayBuffer();
    if (provider === "FishAudio" && !audio.byteLength) return fishFailure(response.status, "未返回音频，请稍后重试。");
    return new NextResponse(audio, {
      status: 200,
      headers: {
        "Content-Type": provider === "FishAudio" ? "audio/mpeg" : type || "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
      ? "语音合成请求超时，请稍后重试。"
      : provider === "FishAudio" ? "无法连接 Fish Audio，请稍后重试。" : error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "voice_synthesis_failed", message }, { status: 502 });
  }
}
