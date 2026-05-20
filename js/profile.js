async function renderMyProfile(container) {
    container.innerHTML = `<div class="page-loader"><div class="spinner"></div></div>`;
    const [profile, stats, reviews] = await Promise.all([
        fetchProfile(currentAccount),
        contract.getSellerStats(currentAccount).catch(() => null),
        contract.getReviewsForSeller(currentAccount).catch(() => [])
    ]);

    const myPurchases = allItems.filter(i =>
        Number(i.status) === STATUS.sold &&
        i.buyer?.toLowerCase() === currentAccount.toLowerCase()
    );

    const avatarUrl = profile?.avatarHash ? ipfsUrl(profile.avatarHash) : "";
    const nickname = profile?.nickname || formatAddress(currentAccount);
    const bio = profile?.bio || "";

    container.innerHTML = `
    <div class="profile-page">
        <div class="profile-header-card">
            <div class="profile-avatar-wrap">
                ${avatarUrl
                    ? `<img src="${avatarUrl}" class="profile-avatar" alt="avatar">`
                    : `<div class="profile-avatar-placeholder"><i class="bi bi-person"></i></div>`}
                <label class="avatar-upload-btn" title="Сменить аватар">
                    <i class="bi bi-camera"></i>
                    <input type="file" id="avatarFileInput" accept="image/*" style="display:none" onchange="handleAvatarUpload(this)">
                </label>
            </div>
            <div class="profile-info">
                <div class="profile-nick-row">
                    <h2 class="profile-nick">${nickname}</h2>
                    <button class="icon-btn" onclick="toggleProfileEdit()" title="Редактировать"><i class="bi bi-pencil"></i></button>
                </div>
                <p class="profile-bio" id="profileBioDisplay">${bio || "<span style='opacity:.5'>Расскажи о себе...</span>"}</p>
                <div class="profile-edit-form" id="profileEditForm" style="display:none">
                    <input class="form-control custom-input mb-2" id="profileNickInput" placeholder="Ник (до 32 символов)" maxlength="32" value="${nickname !== formatAddress(currentAccount) ? nickname : ""}">
                    <textarea class="form-control custom-input mb-2" id="profileBioInput" rows="2" placeholder="О себе...">${bio}</textarea>
                    <div class="d-flex gap-2">
                        <button class="btn btn-sm btn-submit-custom" onclick="saveProfile()">Сохранить</button>
                        <button class="btn btn-sm btn-secondary" onclick="toggleProfileEdit()">Отмена</button>
                    </div>
                </div>
                <div class="profile-address"><i class="bi bi-wallet2"></i>${currentAccount}</div>
            </div>
        </div>

        ${stats ? buildStatsGrid(stats) : ""}

        <h3 class="section-title mt-4">Аналитика продаж</h3>
        <div class="charts-row">
            <div class="chart-card">
                <div class="chart-card-title">Структура товаров</div>
                <div class="chart-wrap"><canvas id="chartStatus"></canvas></div>
            </div>
            <div class="chart-card">
                <div class="chart-card-title">Продажи по категориям</div>
                <div class="chart-wrap"><canvas id="chartCategory"></canvas></div>
            </div>
            <div class="chart-card chart-card-wide">
                <div class="chart-card-title">Заработок по категориям (ETH)</div>
                <div class="chart-wrap chart-wrap-bar"><canvas id="chartEarnings"></canvas></div>
            </div>
        </div>

        <h3 class="section-title mt-4">
            <i class="bi bi-bag-check me-2" style="color:var(--green)"></i>
            Мои покупки
            <span class="reviews-count">${myPurchases.length}</span>
        </h3>
        ${buildPurchasesGrid(myPurchases)}

        <h3 class="section-title mt-4">Отзывы обо мне <span class="reviews-count">${reviews.length}</span></h3>
        ${await buildReviewsList(reviews, true)}
    </div>`;

    buildSalesCharts(stats);
}

function buildStatsGrid(stats) {
    const earned = ethers.formatEther(stats.totalEarned);
    const avg = stats.reviewCount > 0 ? (Number(stats.avgStarsX10) / 10).toFixed(1) : "-";
    return `
    <div class="stats-grid profile-stats">
        <div class="stat-box"><div class="stat-number">${stats.totalSold}</div><div class="stat-label">Продано</div></div>
        <div class="stat-box"><div class="stat-number">${earned} ETH</div><div class="stat-label">Заработано</div></div>
        <div class="stat-box"><div class="stat-number">${stats.activeCount}</div><div class="stat-label">В продаже</div></div>
        <div class="stat-box"><div class="stat-number">${avg} ★</div><div class="stat-label">Рейтинг</div></div>
    </div>`;
}

function buildSalesCharts(stats) {
    if (!stats || typeof Chart === "undefined") return;

    const addr = currentAccount.toLowerCase();
    const myItems = allItems.filter(i => i.seller.toLowerCase() === addr);

    const COLORS = {
        blue: "rgba(79,114,255,0.85)",
        green: "rgba(31,201,142,0.85)",
        orange: "rgba(245,176,65,0.85)",
        red: "rgba(232,64,96,0.85)",
        purple: "rgba(168,85,247,0.85)",
    };
    const GRID_COLOR = "rgba(95,115,160,0.12)";
    const TEXT_COLOR = "#9ba7c7";
    const chartDefaults = {
        color: TEXT_COLOR,
        plugins: { legend: { labels: { color: TEXT_COLOR, padding: 16, font: { family: "Space Grotesk", size: 13 } } } },
        scales: {}
    };

    const statusCtx = document.getElementById("chartStatus");
    if (statusCtx) {
        const active = Number(stats.activeCount);
        const sold = Number(stats.totalSold);
        const archived = Number(stats.archivedCount);
        new Chart(statusCtx, {
            type: "doughnut",
            data: {
                labels: ["Активные", "Проданные", "В архиве"],
                datasets: [{ data: [active, sold, archived], backgroundColor: [COLORS.blue, COLORS.green, COLORS.orange], borderWidth: 0, hoverOffset: 6 }]
            },
            options: { ...chartDefaults, cutout: "68%", plugins: { ...chartDefaults.plugins, tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.parsed}` } } } }
        });
    }

    const catCtx = document.getElementById("chartCategory");
    if (catCtx) {
        const soldItems = myItems.filter(i => Number(i.status) === STATUS.sold);
        const catMap = {};
        soldItems.forEach(i => { catMap[i.category] = (catMap[i.category] || 0) + 1; });
        const catLabels = Object.keys(catMap);
        const catVals = catLabels.map(k => catMap[k]);
        const catColors = [COLORS.blue, COLORS.purple, COLORS.orange, COLORS.green, COLORS.red];
        new Chart(catCtx, {
            type: "doughnut",
            data: {
                labels: catLabels.length ? catLabels : ["Нет данных"],
                datasets: [{ data: catLabels.length ? catVals : [1], backgroundColor: catLabels.length ? catColors.slice(0, catLabels.length) : ["rgba(95,115,160,0.2)"], borderWidth: 0, hoverOffset: 6 }]
            },
            options: { ...chartDefaults, cutout: "68%" }
        });
    }

    const earnCtx = document.getElementById("chartEarnings");
    if (earnCtx) {
        const soldItems = myItems.filter(i => Number(i.status) === STATUS.sold);
        const earnMap = {};
        soldItems.forEach(i => {
            const eth = parseFloat(ethers.formatEther(i.price));
            earnMap[i.category] = (earnMap[i.category] || 0) + eth;
        });
        const earnLabels = Object.keys(earnMap);
        const earnVals = earnLabels.map(k => parseFloat(earnMap[k].toFixed(4)));
        const barColors = [COLORS.blue, COLORS.purple, COLORS.orange, COLORS.green];
        new Chart(earnCtx, {
            type: "bar",
            data: {
                labels: earnLabels.length ? earnLabels : ["Нет продаж"],
                datasets: [{
                    label: "ETH",
                    data: earnLabels.length ? earnVals : [0],
                    backgroundColor: earnLabels.length ? barColors.slice(0, earnLabels.length) : ["rgba(95,115,160,0.2)"],
                    borderRadius: 8, borderSkipped: false
                }]
            },
            options: {
                ...chartDefaults,
                plugins: { ...chartDefaults.plugins, legend: { display: false } },
                scales: {
                    x: { ticks: { color: TEXT_COLOR }, grid: { color: GRID_COLOR } },
                    y: { ticks: { color: TEXT_COLOR }, grid: { color: GRID_COLOR }, beginAtZero: true }
                }
            }
        });
    }
}

function buildSellerItemsGrid(items) {
    if (!items.length) return `<p class="text-muted">Нет товаров</p>`;
    const grid = document.createElement("div");
    grid.className = "items-grid mini-grid";
    items.forEach(item => grid.appendChild(buildCard(item)));
    return grid.outerHTML;
}

function buildPurchasesGrid(items) {
    if (!items.length) return `
        <div class="purchases-empty">
            <i class="bi bi-bag" style="font-size:32px;opacity:.3;display:block;margin-bottom:8px"></i>
            <p style="color:var(--text-muted)">Вы ещё ничего не купили</p>
        </div>`;
    return `<div class="purchases-grid">${items.map(item => {
        const imgUrl = ipfsUrl(item.imageHash);
        const date = new Date(Number(item.purchasedAt) * 1000).toLocaleDateString("ru-RU");
        const accent = CATEGORY_COLORS[item.category] || "#4f72ff";
        const profile = getProfileCache(item.seller);
        const seller = profile?.nickname || formatAddress(item.seller);
        return `
        <div class="purchase-card" onclick="navigate('#item/${item.id}')">
            <div class="purchase-img-wrap">
                ${imgUrl
                    ? `<img src="${imgUrl}" class="purchase-img" alt="${item.name}">`
                    : `<div class="purchase-img-placeholder"><i class="bi bi-image"></i></div>`}
                <span class="purchase-category-badge" style="background:${accent}22;color:${accent};border:1px solid ${accent}44">${item.category}</span>
            </div>
            <div class="purchase-info">
                <div class="purchase-name">${item.name}</div>
                <div class="purchase-meta">
                    <span onclick="event.stopPropagation();navigate('#user/${item.seller}')" style="cursor:pointer;color:var(--blue)">
                        <i class="bi bi-person"></i> ${seller}
                    </span>
                    <span><i class="bi bi-calendar3"></i> ${date}</span>
                </div>
                <div class="purchase-price">${ethers.formatEther(item.price)} ETH</div>
            </div>
        </div>`;
    }).join("")}</div>`;
}

async function buildReviewsList(reviews, isOwner = false) {
    if (!reviews.length) return `<p class="text-muted">Пока нет отзывов</p>`;

    const itemNames = {};
    await Promise.all([...new Set(reviews.map(r => Number(r.itemId)))].map(async id => {
        const found = allItems.find(i => Number(i.id) === id);
        itemNames[id] = found ? found.name : `Товар #${id}`;
    }));

    return `<div class="reviews-list">${reviews.map(r => {
        const stars = Number(r.stars);
        const date = new Date(Number(r.createdAt) * 1000).toLocaleDateString("ru-RU");
        const itemId = Number(r.itemId);
        const name = itemNames[itemId] || `Товар #${itemId}`;
        const profile = getProfileCache(r.reviewer);
        const reviewer = profile?.nickname || formatAddress(r.reviewer);
        return `
        <div class="review-card">
            <div class="review-header">
                <span class="review-stars">${"★".repeat(stars)}${"☆".repeat(5 - stars)}</span>
                <a class="review-item-link" onclick="navigate('#item/${itemId}')">${name}</a>
                <span class="review-date">${date}</span>
            </div>
            <p class="review-text" data-collapsed="true">${r.text}</p>
            ${r.text.length > 200 ? `<button class="review-toggle" onclick="toggleReviewText(this)">Читать полностью</button>` : ""}
            <div class="review-footer">
                <span class="review-author" onclick="navigate('#user/${r.reviewer}')">${reviewer}</span>
            </div>
        </div>`;
    }).join("")}</div>`;
}

function toggleProfileEdit() {
    const form = document.getElementById("profileEditForm");
    form.style.display = form.style.display === "none" ? "block" : "none";
}

async function handleAvatarUpload(input) {
    if (!input.files[0]) return;
    showNotification("Загрузка аватара на IPFS...", "info");
    try {
        const hash = await uploadToIPFS(input.files[0]);
        await saveProfileWithAvatar(hash);
    } catch (e) {
        showNotification("Ошибка загрузки аватара", "error");
    }
}

async function saveProfile(avatarHash = null) {
    const nick = document.getElementById("profileNickInput")?.value.trim();
    const bio = document.getElementById("profileBioInput")?.value.trim() || "";
    if (!nick) return showNotification("Введите ник", "error");

    if (avatarHash === null) {
        const current = await fetchProfile(currentAccount);
        avatarHash = current?.avatarHash || "";
    }

    try {
        const taken = await contract.isNicknameTaken(nick);
        if (taken) return showNotification("Этот ник уже занят, выберите другой", "error");
    } catch (_) {}

    showNotification("Подтвердите транзакцию...", "info");
    try {
        const tx = await contract.setProfile(nick, bio, avatarHash);
        showNotification("Ожидаем подтверждения...", "info");
        await tx.wait();
        setProfileCache(currentAccount, { nickname: nick, bio, avatarHash });
        showNotification("Профиль обновлён!", "success");
        await renderMyProfile(document.getElementById("app"));
    } catch (e) {
        showNotification(friendlyError(e), "error");
    }
}

async function saveProfileWithAvatar(avatarHash) {
    const current = await fetchProfile(currentAccount);
    const nick = current?.nickname || formatAddress(currentAccount);
    const bio = current?.bio || "";
    showNotification("Подтвердите транзакцию...", "info");
    try {
        const tx = await contract.setProfile(nick, bio, avatarHash);
        await tx.wait();
        setProfileCache(currentAccount, { nickname: nick, bio, avatarHash });
        showNotification("Аватар обновлён!", "success");
        await renderMyProfile(document.getElementById("app"));
    } catch (e) {
        showNotification("Ошибка сохранения", "error");
    }
}

async function renderUserProfile(container, address) {
    container.innerHTML = `<div class="page-loader"><div class="spinner"></div></div>`;

    const isMe = currentAccount && address.toLowerCase() === currentAccount.toLowerCase();
    if (isMe) { navigate("#profile"); return; }

    const [profile, stats, sellerItems, reviews] = await Promise.all([
        fetchProfile(address),
        contract ? contract.getSellerStats(address).catch(() => null) : null,
        contract ? contract.getItemsBySeller(address).catch(() => []) : [],
        contract ? contract.getReviewsForSeller(address).catch(() => []) : []
    ]);

    const avatarUrl = profile?.avatarHash ? ipfsUrl(profile.avatarHash) : "";
    const nickname = profile?.nickname || formatAddress(address);
    const bio = profile?.bio || "";

    container.innerHTML = `
    <div class="profile-page">
        <button class="back-btn" onclick="history.back()"><i class="bi bi-arrow-left"></i> Назад</button>
        <div class="profile-header-card">
            <div class="profile-avatar-wrap">
                ${avatarUrl
                    ? `<img src="${avatarUrl}" class="profile-avatar" alt="avatar">`
                    : `<div class="profile-avatar-placeholder"><i class="bi bi-person"></i></div>`}
            </div>
            <div class="profile-info">
                <h2 class="profile-nick">${nickname}</h2>
                ${bio ? `<p class="profile-bio">${bio}</p>` : ""}
                <div class="profile-address"><i class="bi bi-wallet2"></i>${address}</div>
            </div>
        </div>

        ${stats ? buildStatsGrid(stats) : ""}

        <h3 class="section-title mt-4">Товары продавца</h3>
        ${buildSellerItemsGrid(sellerItems.filter(i => Number(i.status) === STATUS.active))}

        <h3 class="section-title mt-4">Отзывы <span class="reviews-count">${reviews.length}</span></h3>
        ${await buildReviewsList(reviews)}
    </div>`;
}

async function renderItemDetail(container, itemId) {
    container.innerHTML = `<div class="page-loader"><div class="spinner"></div></div>`;

    let item;
    try {
        item = allItems.find(i => Number(i.id) === itemId) || await contract.getItem(itemId);
    } catch (e) {
        container.innerHTML = `<p class="text-muted">Товар не найден</p>`;
        return;
    }

    const isBuyer = currentAccount && item.buyer?.toLowerCase() === currentAccount.toLowerCase();

    const [profile, reviews, canRev] = await Promise.all([
        fetchProfile(item.seller),
        contract.getReviewsForItem(itemId).catch(() => []),
        isBuyer && contract ? contract.canReview(currentAccount, itemId).catch(() => false) : Promise.resolve(false)
    ]);

    const isMine = currentAccount && item.seller.toLowerCase() === currentAccount.toLowerCase();
    const st = Number(item.status);
    const accent = CATEGORY_COLORS[item.category] || "#4f72ff";
    const avatarUrl = profile?.avatarHash ? ipfsUrl(profile.avatarHash) : "";
    const sellerName = profile?.nickname || formatAddress(item.seller);
    const allPhotos = [item.imageHash, ...(item.extraImages || [])].filter(Boolean);
    const fit = item.imageFit || "cover";
    const fitPos = fit === "top" ? "top center" : fit === "bottom" ? "bottom center" : "center";
    const fitStyle = fit === "contain" ? "contain" : "cover";

    let secretSectionHtml = "";
    if (st === STATUS.sold && isBuyer) {
        secretSectionHtml = `
            <div class="secret-data-card mt-4 mb-4">
                <div class="d-flex align-items-center mb-3">
                    <div class="secret-icon-box">
                        <i class="bi bi-unlock-fill"></i>
                    </div>
                    <div class="ms-3">
                        <h5 class="mb-0 text-green">Секретный контент</h5>
                        <small class="text-muted">Доступно только владельцу</small>
                    </div>
                </div>
                <button class="action-btn btn-buy detail-action-full mt-2" onclick="viewSecret(${item.id})">
                    <i class="bi bi-eye me-2"></i> Показать секрет / Скачать
                </button>
            </div>`;
    }

    container.innerHTML = `
    <div class="item-detail-page">
        <button class="back-btn" onclick="history.back()"><i class="bi bi-arrow-left"></i> Назад</button>

        <div class="item-detail-layout">
            <div class="item-gallery">
                <div class="gallery-main" id="galleryMain">
                    <img src="${ipfsUrl(allPhotos[0])}" class="gallery-main-img"
                         style="object-fit:${fitStyle};object-position:${fitPos}"
                         alt="${item.name}">
                </div>
                ${allPhotos.length > 1 ? `
                <div class="gallery-thumbs" id="galleryThumbs">
                    ${allPhotos.map((h, idx) => `
                        <img src="${ipfsUrl(h)}" class="gallery-thumb ${idx === 0 ? "active" : ""}"
                             onclick="switchGallery('${h}', this, '${fitStyle}', '${fitPos}')"
                             alt="фото ${idx + 1}">
                    `).join("")}
                </div>` : ""}
            </div>

            <div class="item-detail-info">
                <div class="detail-badges">
                    <span class="item-category" style="--accent:${accent};color:${accent}">${item.category}</span>
                    ${getStatusBadge(st)}
                    ${!isMine && st === STATUS.active ? `<button class="fav-btn ${favorites.includes(String(itemId)) ? "fav-active" : ""}" onclick="toggleFavDetail(${itemId})" title="В избранное" style="margin-left:auto">
                        <i class="bi ${favorites.includes(String(itemId)) ? "bi-heart-fill" : "bi-heart"}"></i>
                    </button>` : ""}
                </div>
                <h1 class="detail-title">${item.name}</h1>
                <p class="detail-desc">${item.description}</p>

                ${secretSectionHtml}

                <div class="detail-price">${ethers.formatEther(item.price)} ETH</div>

                <div class="detail-seller" onclick="navigate('#user/${item.seller}')">
                    ${avatarUrl
                        ? `<img src="${avatarUrl}" class="detail-seller-avatar" alt="avatar">`
                        : `<div class="detail-seller-avatar-placeholder"><i class="bi bi-person"></i></div>`}
                    <div>
                        <div class="detail-seller-name">${sellerName}</div>
                        <div class="detail-seller-addr">${formatAddress(item.seller)}</div>
                    </div>
                </div>

                <div class="detail-actions">
                    ${!isMine && st === STATUS.active
                        ? `<button class="action-btn btn-buy detail-action-full" onclick="buyItemDetail(${itemId}, '${item.price}')">
                               <i class="bi bi-cart"></i> Купить
                           </button>`
                        : isMine && (st === STATUS.active || st === STATUS.archived)
                        ? `<button class="action-btn btn-update detail-action-full" onclick="openEditModal(${itemId})">
                               <i class="bi bi-pencil"></i> Редактировать товар
                           </button>`
                        : ""}
                </div>
            </div>
        </div>

        <div class="detail-reviews">
            <h3 class="section-title">Отзывы <span class="reviews-count">${reviews.length}</span></h3>
            ${canRev ? buildAddReviewForm(itemId) : ""}
            ${await buildReviewsList(reviews)}
        </div>
    </div>`;
}

async function viewSecret(itemId) {
    if (!contract) return;
    try {
        showNotification("Получение секретных данных...", "info");
        const secret = await contract.getSecretData(itemId);

        if (!secret) {
            showNotification("Секрет не найден", "error");
            return;
        }

        if (secret.startsWith("http") || secret.startsWith("Qm") || secret.startsWith("ba")) {
            const url = secret.startsWith("http") ? secret : IPFS_GATEWAY + secret;
            window.open(url, "_blank");
        } else {
            window._currentSecret = secret;
            const box = document.getElementById("secretValueBox");
            if (box) box.textContent = secret;
            new bootstrap.Modal(document.getElementById("secretModal")).show();
        }
    } catch (e) {
        showNotification("Не удалось получить секрет. Проверьте подключение кошелька.", "error");
    }
}

function copySecret() {
    const secret = window._currentSecret;
    if (!secret) return;
    navigator.clipboard.writeText(secret).then(() => {
        showNotification("Скопировано в буфер обмена", "success");
    }).catch(() => {
        showNotification("Не удалось скопировать", "error");
    });
}

function buildAddReviewForm(itemId) {
    return `
    <div class="add-review-form">
        <h5>Оставить отзыв</h5>
        <div class="star-picker" id="starPicker">
            ${[1,2,3,4,5].map(s => `<span class="star-pick" data-stars="${s}" onclick="pickStar(${s})">☆</span>`).join("")}
        </div>
        <textarea class="form-control custom-input mt-2" id="reviewText" rows="3" placeholder="Ваш отзыв..."></textarea>
        <button class="btn btn-submit-custom mt-2" onclick="submitReview(${itemId})">Отправить отзыв</button>
    </div>`;
}

async function submitReview(itemId) {
    const stars = Number(document.getElementById("starPicker")?.dataset.value || 0);
    const text = document.getElementById("reviewText")?.value.trim() || "";
    if (!stars) return showNotification("Выберите оценку", "error");
    showNotification("Подтвердите транзакцию...", "info");
    try {
        const tx = await contract.addReview(itemId, stars, text);
        showNotification("Ожидаем подтверждения...", "info");
        await tx.wait();
        showNotification("Отзыв добавлен!", "success");
        await renderItemDetail(document.getElementById("app"), itemId);
    } catch (e) {
        showNotification(friendlyError(e), "error");
    }
}
