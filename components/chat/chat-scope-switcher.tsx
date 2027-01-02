"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, Globe2, MessageCircleMore, Plus, RotateCcw, SlidersHorizontal, UserRound } from "lucide-react";
import { BottomSheet } from "@/components/ui/modal";
import { loadUserIdentities } from "@/lib/settings-storage";
import { loadCharacterWorldGroups } from "@/lib/character-world-storage";
import {
    CHAT_SCOPE_UPDATED_EVENT,
    clearChatScope,
    getChatScopeLabel,
    loadChatScope,
    saveChatScope,
    type ChatScopeState,
} from "@/lib/chat-scope-storage";
import {
    CHAT_ALT_ACCOUNTS_UPDATED_EVENT,
    createChatAltAccount,
    loadChatAltAccounts,
    updateChatAltAccount,
    deleteChatAltAccount,
    type ChatAltAccount,
} from "@/lib/chat-alt-account-storage";

type AccountDraft = Pick<ChatAltAccount, "userIdentityId" | "nickname" | "gender" | "age" | "signature" | "avatarUrl">;

export function ChatScopeSwitcher({ onScopeChange }: { onScopeChange?: (scope: ChatScopeState) => void }) {
    const [open, setOpen] = useState(false);
    const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
    const [expanded, setExpanded] = useState<"account" | "identity" | "world" | null>(null);
    const [scope, setScope] = useState<ChatScopeState>(() => loadChatScope());
    const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
    const [accountDraft, setAccountDraft] = useState<AccountDraft | null>(null);

    useEffect(() => {
        const sync = () => setScope(loadChatScope());
        window.addEventListener(CHAT_SCOPE_UPDATED_EVENT, sync);
        window.addEventListener("character-worlds-updated", sync);
        window.addEventListener("user-identities-updated", sync);
        window.addEventListener(CHAT_ALT_ACCOUNTS_UPDATED_EVENT, sync);
        return () => {
            window.removeEventListener(CHAT_SCOPE_UPDATED_EVENT, sync);
            window.removeEventListener("character-worlds-updated", sync);
            window.removeEventListener("user-identities-updated", sync);
            window.removeEventListener(CHAT_ALT_ACCOUNTS_UPDATED_EVENT, sync);
        };
    }, []);

    const update = (patch: Partial<ChatScopeState>) => {
        const next = saveChatScope({ ...scope, ...patch });
        setScope(next);
        onScopeChange?.(next);
    };

    const reset = () => {
        const next = clearChatScope();
        setScope(next);
        setExpanded(null);
        onScopeChange?.(next);
    };

    const identities = open ? loadUserIdentities() : [];
    const allWorlds = open ? loadCharacterWorldGroups() : [];
    const worlds = allWorlds;
    const accounts = open ? loadChatAltAccounts().filter(account => !account.deletedAt) : [];
    const isFiltered = Boolean(scope.chatAccountId || scope.userIdentityId || scope.worldId);

    const editAccount = (account?: ChatAltAccount) => {
        setEditingAccountId(account?.id ?? null);
        setAccountDraft({
            userIdentityId: account?.userIdentityId ?? identities[0]?.id ?? "",
            nickname: account?.nickname ?? "",
            avatarUrl: account?.avatarUrl ?? "",
            gender: account?.gender ?? "",
            age: account?.age ?? "",
            signature: account?.signature ?? "",
        });
    };

    const hasIdentity = identities.some(item => item.id === accountDraft?.userIdentityId);
    const canSave = hasIdentity && Boolean(accountDraft?.nickname.trim());
    const saveAccount = () => {
        if (!accountDraft || !canSave) return;
        const accountId = editingAccountId ?? createChatAltAccount(accountDraft).id;
        if (editingAccountId) updateChatAltAccount(editingAccountId, accountDraft);
        update({ chatAccountId: accountId, userIdentityId: accountDraft.userIdentityId, worldId: null });
        setAccountDraft(null);
        setExpanded(null);
    };

    const title = accountDraft ? (editingAccountId ? "编辑小号" : "创建小号") : "筛选主页内容";
    return (
        <>
            <button
                type="button"
                className="page-back-btn relative"
                aria-label="切换身份和世界观"
                aria-expanded={open}
                title={getChatScopeLabel(scope)}
                onClick={(event) => {
                    // Keep the sheet out of the header's backdrop/stacking context.
                    // Nested phones must keep their filter inside their own screen.
                    setPortalTarget(event.currentTarget.closest<HTMLElement>(
                        '.story-floating-chat-app, .story-mini-phone-modal-layer, [data-ui="phone-screen"]',
                    ) ?? event.currentTarget.closest<HTMLElement>(".chat-app") ?? document.body);
                    setExpanded(null);
                    setAccountDraft(null);
                    setOpen(true);
                }}
            >
                <SlidersHorizontal size={21} strokeWidth={1.65} />
                {isFiltered && <span className="absolute right-[5px] top-[5px] h-2 w-2 rounded-full bg-[#ff4d6d] ring-2 ring-[var(--c-page-header-bg,#fff)]" />}
            </button>

            {open && portalTarget && createPortal(
                <div className={`chat-scope-modal-layer${portalTarget === document.body ? " chat-scope-viewport-layer" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
                {accountDraft ? (
                    <div className="modal-overlay modal-overlay-bottom" data-ui="modal" onClick={() => setAccountDraft(null)}>
                        <form className="modal-sheet" data-ui="modal-sheet" onClick={event => event.stopPropagation()}
                            onSubmit={event => { event.preventDefault(); saveAccount(); }}>
                            {/* Keep both actions outside the scrolling fields, including on nested phones. */}
                            <div className="modal-header" data-ui="modal-header">
                                <button type="button" className="min-h-11 px-2 ts-14" onClick={() => setAccountDraft(null)}>取消</button>
                                <h3 className="modal-title">{title}</h3>
                                <button type="submit" className="ui-btn ui-btn-primary min-h-11" disabled={!canSave}>保存并切换</button>
                            </div>
                            <div className="modal-body min-h-0" data-ui="modal-body">
                                <div className="flex flex-col gap-3">
                                    <label className="flex flex-col gap-1 ts-12 text-[var(--c-text)]">
                                        <span>收纳到用户身份</span>
                                        <select className="ui-input" disabled={!identities.length} value={hasIdentity ? accountDraft.userIdentityId : ""}
                                            onChange={event => setAccountDraft({ ...accountDraft, userIdentityId: event.target.value })}>
                                            {!hasIdentity && <option value="" disabled>请选择用户身份</option>}
                                            {identities.map(identity => <option key={identity.id} value={identity.id}>{identity.name || "未命名身份"}</option>)}
                                        </select>
                                    </label>
                                    {!hasIdentity && <p role="status" className="menu-desc">{identities.length
                                        ? "原身份已失效，请重新选择用户身份。"
                                        : "请先在「设置 → 用户身份」中新增身份，再创建小号。"}</p>}
                                    <label className="flex flex-col gap-1 ts-12 text-[var(--c-text)]">
                                        <span>网名（必填）</span>
                                        <input className="ui-input" required value={accountDraft.nickname} onChange={event => setAccountDraft({ ...accountDraft, nickname: event.target.value })} placeholder="必填" />
                                    </label>
                                    <label className="flex flex-col gap-1 ts-12 text-[var(--c-text)]">
                                        <span>头像地址</span>
                                        <input className="ui-input" value={accountDraft.avatarUrl} onChange={event => setAccountDraft({ ...accountDraft, avatarUrl: event.target.value })} placeholder="选填" />
                                    </label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <label className="flex flex-col gap-1 ts-12 text-[var(--c-text)]">
                                            <span>性别</span>
                                            <input className="ui-input" value={accountDraft.gender} onChange={event => setAccountDraft({ ...accountDraft, gender: event.target.value })} placeholder="选填" />
                                        </label>
                                        <label className="flex flex-col gap-1 ts-12 text-[var(--c-text)]">
                                            <span>年龄</span>
                                            <input className="ui-input" value={accountDraft.age} onChange={event => setAccountDraft({ ...accountDraft, age: event.target.value })} placeholder="选填" />
                                        </label>
                                    </div>
                                    <label className="flex flex-col gap-1 ts-12 text-[var(--c-text)]">
                                        <span>个性签名</span>
                                        <textarea className="ui-textarea min-h-[72px]" value={accountDraft.signature} onChange={event => setAccountDraft({ ...accountDraft, signature: event.target.value })} placeholder="选填" />
                                    </label>
                                </div>
                            </div>
                        </form>
                    </div>
                ) : (
                <BottomSheet title={title} onClose={() => setOpen(false)}>
                    <div className="max-h-[58vh] overflow-y-auto pb-3">
                        <div className="menu-group">
                            <ScopeMenuRow
                                icon={<MessageCircleMore size={18} />}
                                label="选择小号聊天"
                                value={scope.chatAccountId
                                    ? accounts.find(item => item.id === scope.chatAccountId)?.nickname || "已选择小号"
                                    : "主号聊天"}
                                expanded={expanded === "account"}
                                onClick={() => {
                                    setExpanded(current => current === "account" ? null : "account");
                                }}
                            />
                            {expanded === "account" && (
                                <div className="border-t border-[var(--c-border)] bg-[var(--c-page-body-bg)] px-2 py-1">
                                    <ScopeOption
                                        label="主号聊天"
                                        description="使用原有身份绑定、通讯录和聊天记录"
                                        selected={!scope.chatAccountId}
                                        onClick={() => {
                                            update({ chatAccountId: null, userIdentityId: null, worldId: null });
                                            setExpanded(null);
                                        }}
                                    />
                                    {Array.from(new Set(accounts.map(account => account.userIdentityId))).map(identityId => (
                                        <details key={identityId} open className="my-1 rounded-xl border border-[var(--c-border)]">
                                        <summary className="cursor-pointer px-3 py-2 ts-12">{identities.find(item => item.id === identityId)?.name || "未分组身份"}</summary>
                                        {accounts.filter(account => account.userIdentityId === identityId).map(account => (
                                        <div key={account.id}>
                                        <ScopeOption
                                            key={account.id}
                                            label={account.nickname}
                                            description={`${identities.find(item => item.id === account.userIdentityId)?.name || "身份已失效"}${account.signature ? ` · ${account.signature}` : ""}`}
                                            image={account.avatarUrl}
                                            selected={scope.chatAccountId === account.id}
                                            onClick={() => {
                                                update({ chatAccountId: account.id, userIdentityId: account.userIdentityId, worldId: null });
                                                setExpanded(null);
                                            }}
                                        />
                                        <div className="flex justify-end gap-3 px-3 pb-2 ts-12">
                                            <button type="button" onClick={() => editAccount(account)}>编辑</button>
                                            <button type="button" onClick={() => {
                                                if (!window.confirm(`删除“${account.nickname}”？历史聊天和记忆将保留。`)) return;
                                                deleteChatAltAccount(account.id);
                                                if (scope.chatAccountId === account.id) update({ chatAccountId: null, userIdentityId: null, worldId: null });
                                            }}>删除</button>
                                        </div>
                                        </div>
                                        ))}
                                        </details>
                                    ))}
                                    <button
                                        type="button"
                                        className="menu-item w-full text-left"
                                        onClick={() => editAccount()}
                                    >
                                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--c-input)] text-[var(--c-icon-active)]"><Plus size={17} /></span>
                                        <span className="min-w-0 flex-1"><span className="menu-label block">创建小号</span><span className="menu-desc block">从一个用户身份创建独立聊天空间</span></span>
                                    </button>
                                </div>
                            )}

                            <ScopeMenuRow
                                icon={<UserRound size={18} />}
                                label={scope.chatAccountId ? "绑定身份（固定）" : "选择身份"}
                                value={scope.userIdentityId
                                    ? identities.find(item => item.id === scope.userIdentityId)?.name || "已选择身份"
                                    : "全部身份"}
                                expanded={expanded === "identity"}
                                onClick={() => {
                                    if (scope.chatAccountId) return;
                                    setExpanded(current => current === "identity" ? null : "identity");
                                }}
                            />
                            {expanded === "identity" && (
                                <div className="border-t border-[var(--c-border)] bg-[var(--c-page-body-bg)] px-2 py-1">
                                <ScopeOption
                                    label="全部身份"
                                    description="显示所有身份绑定的内容"
                                    selected={!scope.userIdentityId}
                                    onClick={() => {
                                        update({ userIdentityId: null });
                                        setExpanded(null);
                                    }}
                                />
                                {identities.map(identity => (
                                    <ScopeOption
                                        key={identity.id}
                                        label={identity.name || "未命名身份"}
                                        description={identity.occupation || identity.bio || "用户身份"}
                                        image={identity.avatarUrl}
                                        selected={scope.userIdentityId === identity.id}
                                        onClick={() => {
                                            update({ userIdentityId: identity.id });
                                            setExpanded(null);
                                        }}
                                    />
                                ))}
                                </div>
                            )}

                            <ScopeMenuRow
                                icon={<Globe2 size={18} />}
                                label="选择世界观"
                                value={scope.worldId
                                    ? worlds.find(item => item.id === scope.worldId)?.name || "已选择世界观"
                                    : "全部世界观"}
                                expanded={expanded === "world"}
                                onClick={() => setExpanded(current => current === "world" ? null : "world")}
                            />
                            {expanded === "world" && (
                                <div className="border-t border-[var(--c-border)] bg-[var(--c-page-body-bg)] px-2 py-1">
                                <ScopeOption
                                    label="全部世界观"
                                    description="显示所有世界中的内容"
                                    selected={!scope.worldId}
                                    onClick={() => {
                                        update({ worldId: null });
                                        setExpanded(null);
                                    }}
                                />
                                {worlds.map(world => (
                                    <ScopeOption
                                        key={world.id}
                                        label={world.name || "未命名世界"}
                                        description={`${world.memberIds.length} 位角色${world.description ? ` · ${world.description}` : ""}`}
                                        selected={scope.worldId === world.id}
                                        onClick={() => {
                                            update({ worldId: world.id });
                                            setExpanded(null);
                                        }}
                                    />
                                ))}
                                </div>
                            )}

                            <button type="button" className="menu-item w-full text-left" onClick={reset}>
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--c-input)] text-[var(--c-icon)]">
                                    <RotateCcw size={17} />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="menu-label block">恢复全部</span>
                                    <span className="menu-desc block truncate">清除身份和世界观筛选</span>
                                </span>
                            </button>
                        </div>
                    </div>
                </BottomSheet>
                )}
                </div>,
                portalTarget,
            )}
        </>
    );
}

function ScopeMenuRow({
    icon,
    label,
    value,
    expanded,
    onClick,
}: {
    icon: ReactNode;
    label: string;
    value: string;
    expanded: boolean;
    onClick: () => void;
}) {
    return (
        <button type="button" className="menu-item w-full text-left" onClick={onClick} aria-expanded={expanded}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--c-input)] text-[var(--c-icon)]">
                {icon}
            </span>
            <span className="min-w-0 flex-1">
                <span className="menu-label block">{label}</span>
                <span className="menu-desc block truncate">当前：{value}</span>
            </span>
            <ChevronRight
                size={18}
                className={`shrink-0 text-[var(--c-icon)] transition-transform ${expanded ? "rotate-90" : ""}`}
            />
        </button>
    );
}

function ScopeOption({
    label,
    description,
    image,
    selected,
    onClick,
}: {
    label: string;
    description: string;
    image?: string;
    selected: boolean;
    onClick: () => void;
}) {
    return (
        <button type="button" className="menu-item w-full text-left" onClick={onClick}>
            {image ? (
                <img src={image} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
            ) : (
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--c-input)] text-[var(--c-icon)]">
                    {label.includes("世界") ? <Globe2 size={17} /> : <UserRound size={17} />}
                </span>
            )}
            <span className="min-w-0 flex-1">
                <span className="menu-label block truncate">{label}</span>
                <span className="menu-desc block truncate">{description}</span>
            </span>
            {selected && <Check size={18} className="shrink-0 text-[var(--c-success)]" />}
        </button>
    );
}
