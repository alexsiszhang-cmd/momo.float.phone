export type DownloadFileOptions = {
    disableNativeShare?: boolean;
    nativeShareOnly?: boolean;
};

export function isAndroidBrowser(): boolean {
    return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

export function isIOSBrowser(): boolean {
    if (typeof navigator === "undefined") return false;
    const ua = navigator.userAgent || "";
    const platform = navigator.platform || "";
    return /iPad|iPhone|iPod/i.test(ua) || (platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export async function downloadFile(blob: Blob, filename: string, options: DownloadFileOptions = {}): Promise<void> {
    const anchorDownload = () => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        // Keep the standalone app alive if WebKit previews the ZIP instead of downloading.
        if (isIOSBrowser()) a.target = "_blank";
        a.rel = "noopener";
        document.body.appendChild(a);
        try {
            a.click();
        } finally {
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        }
    };

    const shouldUseNativeShare = options.nativeShareOnly || (!options.disableNativeShare && isIOSBrowser());
    if (shouldUseNativeShare) {
        const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
        const canNativeShare = typeof navigator !== "undefined"
            && typeof navigator.share === "function"
            && typeof navigator.canShare === "function"
            && navigator.canShare({ files: [file] });
        if (!canNativeShare) throw new Error("当前系统不支持分享此文件，请尝试备用下载或分开导出。");
        try {
            await navigator.share({ files: [file] });
        } catch (err) {
            const name = (err as { name?: string })?.name;
            if (name === "AbortError") {
                // Other download callers treat cancellation as a quiet dismissal.
                if (!options.nativeShareOnly) return;
                throw new Error("分享已取消或没有可用的分享目标。文件仍在，请重试或使用备用下载。");
            }
            if (name === "InvalidStateError") throw new Error("请先关闭其他分享面板，再点一次分享。");
            throw new Error("系统分享未完成，请重试或使用备用下载。大文件可分开导出。");
        }
        return;
    }

    anchorDownload();
}

export async function downloadUrl(url: string, filename: string): Promise<void> {
    let blob: Blob | null = null;

    try {
        const res = await fetch(url);
        if (res.ok) blob = await res.blob();
    } catch { /* CORS or network error — try proxy */ }

    if (!blob && /^https?:\/\//.test(url)) {
        try {
            const res = await fetch("/api/tool-proxy", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url, method: "GET" }),
            });
            if (res.ok) blob = await res.blob();
        } catch { /* proxy also failed */ }
    }

    if (blob) {
        await downloadFile(blob, filename);
    } else {
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
    }
}
