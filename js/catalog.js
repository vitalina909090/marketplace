function renderItems() {
    const grid = document.getElementById("itemsGrid");
    if (!grid) return;

    if (!currentAccount) {
        grid.innerHTML = emptyStateHTML("Кошелёк не подключён", "Подключите MetaMask, чтобы увидеть товары");
        return;
    }

    const addr = currentAccount?.toLowerCase();

     let list = allItems.filter(item => {
         const st = Number(item.status);
         const isMine = addr && item.seller.toLowerCase() === addr;
         const isBuyer = addr && item.buyer.toLowerCase() === addr;

         const q = searchQuery.toLowerCase();
         const matchQ = !q
             || item.name.toLowerCase().includes(q)
             || item.seller.toLowerCase().includes(q)
             || (getProfileCache(item.seller)?.nickname || "").toLowerCase().includes(q);

         if (!matchQ) return false;

         const matchCat = currentCategory === "all" || item.category === currentCategory;
         if (!matchCat) return false;

         if (showFavorites) return favorites.includes(String(item.id)) && !isMine && st === STATUS.active;

         switch (currentFilter) {
             case "all": return st === STATUS.active && !isMine;
             case "mine": return st === STATUS.active && isMine;
             case "sold": return st === STATUS.sold && isMine;
             case "archived": return st === STATUS.archived && isMine;
             case "purchased": return st === STATUS.sold && isBuyer;
             default: return false;
         }
     });

     
     list = [...list].sort((a, b) => {
         if (currentSort === "cheap") return Number(a.price - b.price);
         if (currentSort === "expensive") return Number(b.price - a.price);
         return Number(b.id) - Number(a.id);
     });

    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / ITEMS_PER_PAGE));
    currentPage = Math.min(currentPage, pages);
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    const pageItems = list.slice(start, start + ITEMS_PER_PAGE);

    grid.innerHTML = "";

     if (pageItems.length === 0) {
         const filterKey = showFavorites ? 'favorites' : currentFilter;
         const msgs = {
             all: ["Нет активных товаров", "Пока никто не выставил товары"],
             mine: ["У вас нет товаров", "Создайте свой первый товар"],
             sold: ["Нет продаж", "Проданные товары появятся здесь"],
             archived: ["Архив пуст", "Здесь будут архивированные товары"],
             purchased: ["Покупок нет", "Здесь появятся ваши купленные товары"],
             favorites: ["У вас еще нет товаров в избранном", "Добавляйте товары в избранное, нажимая на сердечко"]
         };
         const [title, text] = msgs[filterKey] || msgs.all;
         grid.innerHTML = emptyStateHTML(title, text);
         return;
     }

    pageItems.forEach(item => grid.appendChild(buildCard(item)));

    if (pages > 1) {
        const pag = document.createElement("div");
        pag.className = "pagination-row";
        pag.innerHTML = `
            <button class="pag-btn" ${currentPage === 1 ? "disabled" : ""} onclick="changePage(${currentPage - 1})">
                <i class="bi bi-chevron-left"></i>
            </button>
            <span class="pag-info">${currentPage} / ${pages}</span>
            <button class="pag-btn" ${currentPage === pages ? "disabled" : ""} onclick="changePage(${currentPage + 1})">
                <i class="bi bi-chevron-right"></i>
            </button>`;
        grid.appendChild(pag);
    }
}

function changePage(page) {
    currentPage = page;
    renderItems();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function buildCard(item) {
    const st = Number(item.status);
    const isMine = item.seller.toLowerCase() === currentAccount?.toLowerCase();
    const accent = CATEGORY_COLORS[item.category] || "#4f72ff";
    const fit = item.imageFit || "cover";
    const fitPos = fit === "top" ? "top center" : fit === "bottom" ? "bottom center" : "center";
    const fitStyle = fit === "contain" ? "contain" : "cover";
    const imgUrl = ipfsUrl(item.imageHash);
    const isFav = favorites.includes(String(item.id));
    const date = new Date(Number(item.createdAt) * 1000).toLocaleDateString("ru-RU");
    const profile = getProfileCache(item.seller);
    const sellerName = profile?.nickname || formatAddress(item.seller);

    const card = document.createElement("div");
    card.className = `item-card ${st === STATUS.archived ? "archived" : ""} ${st === STATUS.sold ? "sold" : ""}`;
    card.style.setProperty("--accent", accent);
    if (pendingTx.has(Number(item.id))) card.classList.add("card-pending");

    card.innerHTML = `
        ${pendingTx.has(Number(item.id)) ? `<div class="pending-overlay"><div class="spinner"></div>Ожидаем...</div>` : ""}
        <div class="card-accent-bar"></div>
        <div class="card-image-container" onclick="navigate('#item/${item.id}')" style="cursor:pointer">
            ${imgUrl
                ? `<img src="${imgUrl}" class="item-img"
                        style="object-fit:${fitStyle};object-position:${fitPos}"
                        alt="${item.name}"
                        onerror="this.parentElement.classList.add('img-placeholder');this.style.display='none'">`
                : ""}
        </div>
        <div class="card-top">
            <span class="item-category" style="--accent:${accent};color:${accent}">${item.category}</span>
            ${getStatusBadge(st)}
            ${!isMine ? `<button class="fav-btn ${isFav ? "fav-active" : ""}" onclick="toggleFav('${item.id}')" title="В избранное">
                <i class="bi ${isFav ? "bi-heart-fill" : "bi-heart"}"></i>
            </button>` : ""}
        </div>
        <h3 class="item-title" onclick="navigate('#item/${item.id}')" style="cursor:pointer">${item.name}</h3>
        <p class="item-desc">${item.description}</p>
        <div class="card-meta">
            <div class="card-meta-row">
                <span class="meta-label"><i class="bi bi-person"></i>Продавец</span>
                <span class="meta-value seller-link" onclick="navigate('#user/${item.seller}')">${sellerName}</span>
            </div>
            <div class="card-meta-row">
                <span class="meta-label"><i class="bi bi-calendar3"></i>Создан</span>
                <span class="meta-value">${date}</span>
            </div>
        </div>
        <div class="card-footer">
            <div class="item-price">${ethers.formatEther(item.price)} ETH</div>
            <div class="card-actions">${buildCardActions(item, isMine, st)}</div>
        </div>`;
    return card;
}

function buildCardActions(item, isMine, st) {
    const id = Number(item.id);
    if (pendingTx.has(id)) return `<button class="action-btn btn-buy" disabled><span class="spinner"></span>Ждём...</button>`;
    if (!isMine && st === STATUS.active)
        return `<button class="action-btn btn-buy" onclick="buyItem(${id},'${item.price}')"><i class="bi bi-cart"></i>Купить</button>`;
    if (isMine && st === STATUS.active)
        return `
            <button class="action-btn btn-update" onclick="openEditModal(${id})"><i class="bi bi-pencil"></i>Редактировать</button>
            <button class="action-btn btn-archive" onclick="archiveItem(${id})"><i class="bi bi-archive"></i>В архив</button>
            <button class="action-btn btn-delete" onclick="openDeleteModal(${id})"><i class="bi bi-trash"></i>Удалить</button>`;
    if (isMine && st === STATUS.archived)
        return `
            <button class="action-btn btn-update" onclick="openEditModal(${id})"><i class="bi bi-pencil"></i>Редактировать</button>
            <button class="action-btn btn-restore" onclick="openRestoreModal(${id})"><i class="bi bi-arrow-counterclockwise"></i>Вернуть</button>
            <button class="action-btn btn-delete" onclick="openDeleteModal(${id})"><i class="bi bi-trash"></i>Удалить</button>`;
    return "";
}

async function openEditModal(id) {
    editItemId = id;
    editExtraFiles = [];

    let item;
    try {
        item = allItems.find(i => Number(i.id) === id) || await contract.getItem(id);
    } catch (_) { return; }

    document.getElementById("editItemId").value = id;
    document.getElementById("editName").value = item.name;
    document.getElementById("editCategory").value = item.category;
    document.getElementById("editDesc").value = item.description;
    document.getElementById("editPrice").value = ethers.formatEther(item.price);

    const nameCounter = document.getElementById("editNameCounter");
    const descCounter = document.getElementById("editDescCounter");
    if (nameCounter) nameCounter.textContent = item.name.length + " / 60";
    if (descCounter) descCounter.textContent = item.description.length + " / 500";
    if (typeof setDropdownValue === "function") {
        setDropdownValue("editImageFitDropdown", item.imageFit || "cover");
    } else {
        document.getElementById("editImageFit").value = item.imageFit || "cover";
    }

    const newExtrasInput = document.getElementById("editExtraFiles");
    if (newExtrasInput) newExtrasInput.value = "";
    updateExtraFilesPreview([], "editNewExtrasPreview", "removeEditExtra");
    const extLabel = document.querySelector('label[for="editExtraFiles"]');
    if (extLabel) extLabel.classList.remove("has-file");

    const mainInput = document.getElementById("editMainFile");
    if (mainInput) mainInput.value = "";
    const mainLabel = document.getElementById("editMainLabel");
    if (mainLabel) {
        const url = ipfsUrl(item.imageHash);
        mainLabel.innerHTML = `<img src="${url}" class="upload-preview-thumb" alt="текущее фото"><span class="upload-file-name">Текущее фото (нажмите чтобы заменить)</span>`;
        mainLabel.classList.add("has-file");
    }

    const extras = Array.from(item.extraImages || []);
    window._editCurrentExtras = [...extras];

    const existingWrap = document.getElementById("editExistingExtras");
    if (existingWrap) {
        existingWrap.innerHTML = extras.length
            ? extras.map((h, i) => `
                <div class="extra-thumb-wrap">
                    <img src="${ipfsUrl(h)}" class="extra-thumb" alt="доп фото">
                    <span class="extra-thumb-remove" onclick="removeExistingExtra(${i})" title="Убрать">✕</span>
                </div>`).join("")
            : `<span style="color:var(--text-muted);font-size:13px">Нет дополнительных фото</span>`;
    }

    new bootstrap.Modal(document.getElementById("editItemModal")).show();
}

async function archiveItem(id) {
    setItemLoading(id, true);
    try {
        const tx = await contract.archiveItem(id);
        await tx.wait();
        showNotification("Товар перенесён в архив", "success");
        await loadItemsFromBlockchain();
    } catch (e) {
        showNotification("Ошибка архивации", "error");
    } finally {
        setItemLoading(id, false);
    }
}

function setItemLoading(id, on) {
    on ? pendingTx.add(Number(id)) : pendingTx.delete(Number(id));
    const view = (window.location.hash || "#catalog").replace("#", "").split("/")[0];
    if (view === "catalog") renderItems();
}

function openRestoreModal(id) {
    document.getElementById("restoreItemId").value = id;
    new bootstrap.Modal(document.getElementById("restoreItemModal")).show();
}

function openDeleteModal(id) {
    document.getElementById("deleteItemId").value = id;
    new bootstrap.Modal(document.getElementById("deleteItemModal")).show();
}

async function buyItemDetail(id, price) {
    if (!contract) return showNotification("Подключите кошелёк", "error");
    showNotification("Подтвердите транзакцию в MetaMask...", "info");
    try {
        const tx = await contract.buyItem(id, { value: BigInt(price) });
        showNotification("Транзакция отправлена, ожидаем...", "info");
        await tx.wait();
        const favIdx = favorites.indexOf(String(id));
        if (favIdx !== -1) { favorites.splice(favIdx, 1); localStorage.setItem("mp_favorites", JSON.stringify(favorites)); }
        showNotification("Покупка успешна!", "success");
        await loadItemsFromBlockchain();
        navigate(`#item/${id}`);
    } catch (e) {
        showNotification(friendlyError(e), "error");
    }
}

function toggleFav(id) {
    const idx = favorites.indexOf(String(id));
    idx === -1 ? favorites.push(String(id)) : favorites.splice(idx, 1);
    localStorage.setItem("mp_favorites", JSON.stringify(favorites));
    renderItems();
}

function toggleFavDetail(id) {
    const idx = favorites.indexOf(String(id));
    idx === -1 ? favorites.push(String(id)) : favorites.splice(idx, 1);
    localStorage.setItem("mp_favorites", JSON.stringify(favorites));
    const isFav = favorites.includes(String(id));
    document.querySelectorAll(`[onclick="toggleFavDetail(${id})"]`).forEach(btn => {
        btn.className = `fav-btn ${isFav ? "fav-active" : ""}`;
        btn.innerHTML = `<i class="bi ${isFav ? "bi-heart-fill" : "bi-heart"}"></i>`;
    });
}

 
 function initFilters() {
     document.querySelectorAll(".filter-btn:not(#favFilterBtn)").forEach(btn => {
         btn.addEventListener("click", () => {
             document.querySelectorAll(".filter-btn:not(#favFilterBtn)").forEach(b => b.classList.remove("active"));
             btn.classList.add("active");
             currentFilter = btn.dataset.filter;
             showFavorites = false;
             document.getElementById("favFilterBtn")?.classList.remove("active");
             currentPage = 1;
             renderItems();
         });
     });

     document.querySelector(".search-input")?.addEventListener("input", e => {
         searchQuery = e.target.value;
         currentPage = 1;
         renderItems();
     });

     document.getElementById("categoryFilters")?.addEventListener("click", e => {
         if (!e.target.classList.contains("cat-pill")) return;
         document.querySelectorAll(".cat-pill").forEach(b => b.classList.remove("active"));
         e.target.classList.add("active");
         currentCategory = e.target.dataset.category;
         currentPage = 1;
         renderItems();
     });

     document.getElementById("priceSort")?.addEventListener("change", e => {
         currentSort = e.target.value;
         currentPage = 1;
         renderItems();
     });

     document.getElementById("favFilterBtn")?.addEventListener("click", () => {
         showFavorites = !showFavorites;
         document.getElementById("favFilterBtn").classList.toggle("active", showFavorites);
         if (showFavorites) {
             document.querySelectorAll(".filter-btn:not(#favFilterBtn)").forEach(b => b.classList.remove("active"));
         } else {
             document.querySelector(`.filter-btn[data-filter="${currentFilter}"]`)?.classList.add("active");
         }
         currentPage = 1;
         renderItems();
     });
 }

 
 if (document.readyState === "loading") {
     document.addEventListener("DOMContentLoaded", initFilters);
 } else {
     initFilters();
 }
