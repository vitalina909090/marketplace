function navigate(hash) {
    window.location.hash = hash;
}

function formatAddress(address) {
    if (!address) return "";
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function ipfsUrl(hash) {
    if (!hash) return "";
    if (hash.startsWith("http")) return hash;
    return IPFS_GATEWAY + hash;
}

function emptyStateHTML(title, text) {
    return `<div class="empty-state" style="grid-column:1/-1">
        <i class="bi bi-box-seam empty-icon"></i>
        <h4 class="empty-title">${title}</h4>
        <p class="empty-text">${text}</p>
    </div>`;
}

function getStatusBadge(st) {
    if (st === STATUS.active) return `<span class="item-status status-active">Активен</span>`;
    if (st === STATUS.sold) return `<span class="item-status status-sold">Продан</span>`;
    if (st === STATUS.archived) return `<span class="item-status status-archived">Архив</span>`;
    return "";
}

function showNotification(message, type = "info") {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast-item toast-${type}`;
    const icon = type === "success" ? "bi-check-circle" : type === "error" ? "bi-x-circle" : "bi-info-circle";
    toast.innerHTML = `<i class="bi ${icon}"></i><span>${message}</span>`;
    container.prepend(toast);
    setTimeout(() => toast.classList.add("show"), 10);
    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 400);
    }, 4500);
}

function friendlyError(e) {
    if (e.code === 4001 || e.code === "ACTION_REJECTED") return "Вы отменили транзакцию";
    if (e.code === "INSUFFICIENT_FUNDS" || e?.message?.includes("insufficient funds")) return "Недостаточно ETH для оплаты";
    if (e.reason === "Nick taken" || e?.message?.includes("Nick taken")) return "Такой ник уже используется";
    if (e.reason && !e.reason.includes("missing revert")) return `Ошибка контракта: ${e.reason}`;
    if (e?.data?.message) return `Ошибка: ${e.data.message}`;
    if (e.code === "NETWORK_ERROR" || e?.message?.includes("network")) return "Проблема с сетью, попробуйте ещё раз";
    if (e?.message?.includes("estimateGas") || e?.message?.includes("UNPREDICTABLE_GAS_LIMIT")) return "Транзакция не может быть выполнена. Проверьте данные или баланс";
    if (e?.message?.includes("timeout")) return "Время ожидания истекло, попробуйте ещё раз";
    console.error("[Marketplace error]", e);
    return "Что-то пошло не так, попробуйте ещё раз";
}

async function uploadToIPFS(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
        method: "POST",
        headers: { Authorization: `Bearer ${PINATA_JWT}` },
        body: fd
    });
    const data = await res.json();
    if (!data.IpfsHash) throw new Error("IPFS вернул пустой хэш");
    return data.IpfsHash;
}

async function uploadAllToIPFS(files) {
    const hashes = [];
    for (const file of files) {
        const hash = await uploadToIPFS(file);
        hashes.push(hash);
    }
    return hashes;
}

function toggleReviewText(btn) {
    const p = btn.previousElementSibling;
    const collapsed = p.dataset.collapsed === "true";
    p.dataset.collapsed = collapsed ? "false" : "true";
    btn.textContent = collapsed ? "Свернуть" : "Читать полностью";
}

function switchGallery(hash, thumb, fitStyle, fitPos) {
    const main = document.getElementById("galleryMain");
    main.querySelector("img").src = ipfsUrl(hash);
    document.querySelectorAll(".gallery-thumb").forEach(t => t.classList.remove("active"));
    thumb.classList.add("active");
}

function pickStar(n) {
    document.querySelectorAll(".star-pick").forEach((s, i) => {
        s.textContent = i < n ? "★" : "☆";
        s.dataset.selected = i < n ? "1" : "0";
        s.classList.toggle("star-active", i < n);
    });
    document.getElementById("starPicker").dataset.value = n;
}

function updateHeaderNav() {
    const hash = (window.location.hash || "#catalog").replace("#", "").split("/")[0];
    document.querySelectorAll(".nav-link").forEach(a => {
        a.classList.toggle("active", a.dataset.view === hash);
    });
}
