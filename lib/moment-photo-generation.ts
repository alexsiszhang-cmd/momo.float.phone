import { loadMomentsConfig } from "./moments-storage";
import { queueMomentsTask } from "./moments-task-queue";
import { getChatImageFromIndexedDB } from "./chat-asset-storage";
import { loadChatScope } from "./chat-scope-storage";
import { generateImageFromConfiguredApi, resolveConfiguredImageGenerationSettings } from "./image-generation-service";
import { resolveUserIdentity, loadUserIdentities } from "./settings-storage";

export function isMomentEmptyScene(description: string) {
    return /无人出镜|无人物|没有(?:任何)?(?:人物|行人|人影)|不(?:出现|包含|添加)(?:任何)?(?:人物|行人|人影)|(?:无人|空无一人)的?(?:空景|街道|房间|海滩)|\b(?:no (?:people|humans|persons)|no one (?:in frame|visible)|unoccupied|empty (?:room|street|beach))\b/i.test(description);
}

type MomentPhotoOptions = {
    characterId?: string;
    identityId?: string | null;
    characterReference: boolean;
    userReference: boolean;
    noPeople?: boolean;
    signal?: AbortSignal;
    priority?: boolean;
};

export function generateMomentPhoto(description: string, options: MomentPhotoOptions) {
    const mode = loadMomentsConfig().imageMode;
    return queueMomentsTask(() => generatePhoto(description, options, mode), options.priority);
}

async function generatePhoto(description: string, options: MomentPhotoOptions, mode: ReturnType<typeof loadMomentsConfig>["imageMode"]) {
    options.signal?.throwIfAborted();
    const settings = resolveConfiguredImageGenerationSettings(options.characterId, "moments");
    const identityId = options.identityId ?? loadChatScope().userIdentityId;
    const identity = identityId ? loadUserIdentities().find(item => item.id === identityId)
        : resolveUserIdentity(options.characterId, "moments");
    const force = mode === "always" && !!options.characterId;
    const legacy = mode === "legacy";
    if (force && settings.provider === "novelai") {
        throw new Error("当前 NovelAI 方案不支持角色参考图，已暂停生图。请换用支持参考图的方案。");
    }
    const noPeople = !force && !legacy && (options.noPeople === true || isMomentEmptyScene(description));
    async function available(ref: { assetId?: string; enabled?: boolean } | undefined) {
        return Boolean(ref?.enabled !== false && ref?.assetId && await getChatImageFromIndexedDB(ref.assetId).catch(() => null));
    }
    const canAttach = !noPeople && settings.provider !== "novelai";
    const [character, user] = await Promise.all([
        canAttach && (force || options.characterReference) && options.characterId
            ? available(settings.characterReferences?.[options.characterId]) : false,
        canAttach && options.userReference && identity
            ? available(settings.userReferences?.[identity.id]) : false,
    ]);
    if (force && !character) {
        throw new Error("始终出镜需要可用的角色参考图。请先配置并启用参考图，再手动生成。");
    }
    if (force) {
        // A retry may reuse a scene-only prompt from a previous mode. Keep its subject
        // as scenery and leave the original editable description untouched.
        const scene = description.replace(/无人出镜|无人空景|空无一人|无人物|不(?:出现|包含|添加)(?:任何)?(?:人物|行人|人影)|没有(?:任何)?(?:人物|行人|人影)|空景|\b(?:no (?:people|humans|persons)|no one (?:in frame|visible))\b/gi, "").trim();
        description = scene ? "场景与道具参考：" + scene : "自然的生活照";
    }
    return generateImageFromConfiguredApi({
        description, characterId: options.characterId, appId: "moments", settings,
        referenceSelection: { character, user, identity }, composition: force ? "character-required" : noPeople ? "no-people" : legacy ? undefined : "explicit-people",
        persistResult: false, signal: options.signal,
    });
}
