const profileCache = JSON.parse(localStorage.getItem("mp_profiles") || "{}");

let createExtraFiles = []; 

function setProfileCache(address, profile) {
    profileCache[address.toLowerCase()] = profile;
    localStorage.setItem("mp_profiles", JSON.stringify(profileCache));
}

function getProfileCache(address) {
    return profileCache[address?.toLowerCase()];
}

async function fetchProfile(address) {
    if (!contract) return null;
    try {
        const p = await contract.getProfile(address);
        if (p.exists) {
            setProfileCache(address, { nickname: p.nickname, bio: p.bio, avatarHash: p.avatarHash });
            return p;
        }
    } catch (_) {}
    return null;
}

async function connectWallet() {
    if (!window.ethereum) return showNotification("Установите MetaMask", "error");
    try {
        const provider = new ethers.BrowserProvider(window.ethereum);
        signer = await provider.getSigner();
        currentAccount = await signer.getAddress();
        contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
        updateWalletUI(currentAccount);
        await loadItemsFromBlockchain();
    } catch (e) {
        console.error(e);
        showNotification("Не удалось подключить кошелёк", "error");
    }
}

function disconnectWallet() {
    signer = contract = currentAccount = null;
    allItems = [];
    pendingTx.clear();
    updateWalletUI(null);
    const grid = document.getElementById("itemsGrid");
    if (grid) grid.innerHTML = emptyStateHTML("Кошелёк не подключён", "Подключитесь, чтобы увидеть товары");
    ["totalCount", "myActiveCount", "mySoldCount", "commissionCount"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = id === "commissionCount" ? "0%" : "0";
    });
    const view = (window.location.hash || "#catalog").replace("#", "").split("/")[0];
    if (view !== "catalog") navigate("#catalog");
}

function updateWalletUI(address) {
    const btn = document.getElementById("connectBtn");
    if (!address) {
        btn.innerHTML = `<i class="bi bi-wallet2"></i><span>Подключить кошелёк</span>`;
        btn.classList.remove("connected");
        return;
    }
    btn.innerHTML = `<i class="bi bi-person-check"></i><span>${formatAddress(address)}</span>`;
    btn.classList.add("connected");
}

async function loadItemsFromBlockchain() {
    try {
        const raw = await contract.getAllItems();
        allItems = raw.filter(i => Number(i.status) !== STATUS.deleted);
        updateStats();
        await router();
        try {
            const fee = await contract.commissionPercent();
            const el = document.getElementById("commissionCount");
            if (el) el.textContent = `${fee}%`;
        } catch (_) {}
    } catch (e) {
        console.error(e);
        showNotification("Не удалось загрузить данные", "error");
    }
}

function updateStats() {
    const addr = currentAccount?.toLowerCase();
    const el = id => document.getElementById(id);
    if (el("totalCount")) el("totalCount").textContent = allItems.filter(i => Number(i.status) === STATUS.active).length;
    if (el("myActiveCount")) el("myActiveCount").textContent = allItems.filter(i => Number(i.status) === STATUS.active && i.seller.toLowerCase() === addr).length;
    if (el("mySoldCount")) el("mySoldCount").textContent = allItems.filter(i => Number(i.status) === STATUS.sold && i.seller.toLowerCase() === addr).length;
}

async function router() {
    const hash = window.location.hash || "#catalog";
    const parts = hash.replace("#", "").split("/");
    const view = parts[0];
    const param = parts[1];

    const catalogSections = document.querySelectorAll(".catalog-only");
    catalogSections.forEach(el => el.style.display = (view === "catalog") ? "" : "none");

    const app = document.getElementById("app");

    if (view === "catalog") {
        app.innerHTML = "";
        renderItems();
        return;
    }
    if (view === "profile") {
        if (!currentAccount) {
            showNotification("Сначала подключите кошелёк", "error");
            navigate("#catalog");
            return;
        }
        await renderMyProfile(app);
        return;
    }
    if (view === "user" && param) {
        await renderUserProfile(app, param);
        return;
    }
    if (view === "item" && param) {
        await renderItemDetail(app, Number(param));
        return;
    }

    navigate("#catalog");
}

window.addEventListener("hashchange", router);
window.addEventListener("hashchange", updateHeaderNav);

window.addEventListener("load", async () => {
    updateHeaderNav();
    if (window.ethereum) {
        const accs = await window.ethereum.request({ method: "eth_accounts" });
        if (accs.length > 0) connectWallet();
        else router();
    } else {
        router();
    }
});

document.getElementById("connectBtn").addEventListener("click", connectWallet);

if (window.ethereum) {
    window.ethereum.on("accountsChanged", accs => accs.length ? connectWallet() : disconnectWallet());
    window.ethereum.on("chainChanged", () => window.location.reload());
}

document.getElementById("createItemForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!contract) return showNotification("Подключите кошелёк", "error");

    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;

    try {
        const name = document.getElementById("itemName").value.trim();
        const category = document.getElementById("itemCategory").value;
        const desc = document.getElementById("itemDesc").value.trim();
        const price = document.getElementById("itemPrice").value;
        const imageFit = document.getElementById("itemImageFit")?.value || "cover";
        const file = document.getElementById("itemFile").files[0];
        
        const secretField = document.getElementById('secretDataValue');
        const isLink = document.getElementById('secretIsLink').checked;
        let finalSecretData = "";

        if (!file) return showNotification("Выберите главное изображение", "error");

        const imageHash = await uploadToIPFS(file);

        let extraHashes = [];
        if (createExtraFiles.length > 0) {
            extraHashes = await uploadAllToIPFS(createExtraFiles);
        }

        if (!isLink && (category === "Музыка" || category === "Искусство")) {
            const sFile = secretField.files[0];
            if (sFile) {
                finalSecretData = await uploadToIPFS(sFile);
            } else {
                return showNotification("Загрузите секретный файл", "error");
            }
        } else {
            finalSecretData = secretField.value.trim();
            if (!finalSecretData) return showNotification("Введите секретные данные или ссылку", "error");
        }

        showNotification("Подтвердите транзакцию в MetaMask...", "info");
        
        const params = { 
            name, 
            description: desc, 
            category, 
            imageHash, 
            extraImages: extraHashes, 
            price: ethers.parseEther(price), 
            imageFit,
            secretData: finalSecretData
        };

        const tx = await contract.createItem(params);
        showNotification("Транзакция отправлена, ожидаем...", "info");
        await tx.wait();

        bootstrap.Modal.getInstance(document.getElementById("createItemModal"))?.hide();
        e.target.reset();
        resetFileUploader();
        createExtraFiles = [];
        updateExtraFilesPreview([], "extraFilesPreview", "removeCreateExtra");
        
        const extLabel = document.querySelector('label[for="itemExtraFiles"]');
        if (extLabel) extLabel.classList.remove("has-file");
        
        showNotification("Товар создан!", "success");
        await loadItemsFromBlockchain();
    } catch (e) {
        showNotification(friendlyError(e), "error");
    } finally {
        btn.disabled = false;
    }
});

const secretContainer = document.getElementById('secretInputContainer');
const secretHint = document.getElementById('secretHint');
const categorySelect = document.getElementById('itemCategory');
const isLinkSwitch = document.getElementById('secretIsLink');

function updateSecretField() {
    const category = categorySelect.value;
    const isLink = isLinkSwitch.checked;

    if (isLink) {
        secretContainer.innerHTML = `<input type="url" class="form-control custom-input" id="secretDataValue" placeholder="Вставьте ссылку (Drive, Dropbox и т.д.)">`;
        secretHint.innerText = "Покупатель получит эту ссылку после оплаты.";
        return;
    }

    switch (category) {
        case 'Игры':
            secretContainer.innerHTML = `<input type="text" class="form-control custom-input" id="secretDataValue" placeholder="Введите лицензионный ключ">`;
            secretHint.innerText = "Например: XXXXX-XXXXX-XXXXX";
            break;
        case 'Музыка':
            secretContainer.innerHTML = `
                <div class="file-upload-wrapper">
                    <input type="file" id="secretDataValue" accept="audio/*" class="file-upload-input">
                    <label for="secretDataValue" class="file-upload-label" id="secretFileLabel">
                        <i class="bi bi-cloud-arrow-up"></i>
                        <span id="secretFileName">Загрузить аудиофайл (MP3, WAV)</span>
                    </label>
                </div>`;
            secretHint.innerText = "Покупатель получит полный трек после оплаты.";
            document.getElementById("secretDataValue")?.addEventListener("change", function () {
                const label = document.getElementById("secretFileLabel");
                if (!label) return;
                if (this.files?.[0]) {
                    label.innerHTML = `<img src="" class="upload-preview-thumb" style="display:none" alt=""><span class="upload-file-name">${this.files[0].name}</span>`;
                    label.classList.add("has-file");
                } else {
                    label.innerHTML = `<i class="bi bi-cloud-arrow-up"></i><span>Загрузить аудиофайл (MP3, WAV)</span>`;
                    label.classList.remove("has-file");
                }
            });
            break;
        case 'Искусство':
            secretContainer.innerHTML = `
                <div class="file-upload-wrapper">
                    <input type="file" id="secretDataValue" accept="image/*" class="file-upload-input">
                    <label for="secretDataValue" class="file-upload-label" id="secretFileLabel">
                        <i class="bi bi-cloud-arrow-up"></i>
                        <span id="secretFileName">Загрузить изображение</span>
                    </label>
                </div>`;
            secretHint.innerText = "Покупатель получит оригинал в высоком качестве.";
            document.getElementById("secretDataValue")?.addEventListener("change", function () {
                const label = document.getElementById("secretFileLabel");
                if (!label) return;
                if (this.files?.[0]) {
                    const file = this.files[0];
                    const url = URL.createObjectURL(file);
                    label.innerHTML = `<img src="${url}" class="upload-preview-thumb" alt="preview"><span class="upload-file-name">${file.name}</span>`;
                    label.classList.add("has-file");
                } else {
                    label.innerHTML = `<i class="bi bi-cloud-arrow-up"></i><span>Загрузить изображение</span>`;
                    label.classList.remove("has-file");
                }
            });
            break;
        default:
            secretContainer.innerHTML = `<textarea class="form-control custom-input secret-textarea" id="secretDataValue" rows="3" placeholder="Секретное сообщение для покупателя..."></textarea>`;
            secretHint.innerText = "Любые данные, которые увидит только покупатель.";
    }
}

categorySelect.addEventListener('change', updateSecretField);
isLinkSwitch.addEventListener('change', updateSecretField);
updateSecretField();

function resetFileUploader() {
    const fileInput = document.getElementById("itemFile");
    const fileLabel = document.getElementById("fileLabelCreate");
    
    if (fileInput) fileInput.value = "";
    if (fileLabel) {
        fileLabel.innerHTML = `<i class="bi bi-cloud-arrow-up"></i><span id="fileNameDisplay">Нажмите, чтобы загрузить фото</span>`;
        fileLabel.classList.remove("has-file");
    }
}

function updateExtraFilesPreview(files, previewId, removeCallback) {
    const previewContainer = document.getElementById(previewId);
    if (!previewContainer) return;
    
    previewContainer.innerHTML = files.length
        ? files.map((file, index) => `
            <div class="extra-thumb-wrap">
                <img src="${URL.createObjectURL(file)}" class="extra-thumb" alt="доп фото">
                <span class="extra-thumb-remove" onclick="${removeCallback}(${index})" title="Убрать">✕</span>
            </div>`).join("")
        : `<span style="color:var(--text-muted);font-size:13px">Нет дополнительных фото</span>`;
}

document.getElementById("itemFile")?.addEventListener("change", function () {
    const fileLabel = document.getElementById("fileLabelCreate");
    const fileNameDisplay = document.getElementById("fileNameDisplay");
    if (this.files && this.files.length > 0) {
        const file = this.files[0];
        const url = URL.createObjectURL(file);
        if (fileLabel) {
            fileLabel.innerHTML = `<img src="${url}" class="upload-preview-thumb" alt="preview"><span class="upload-file-name">${file.name}</span>`;
            fileLabel.classList.add("has-file");
        }
    } else {
        resetFileUploader();
    }
});

document.getElementById("itemExtraFiles")?.addEventListener("change", function () {
    createExtraFiles = [...createExtraFiles, ...Array.from(this.files)].slice(0, 5);
    this.value = "";
    updateExtraFilesPreview(createExtraFiles, "extraFilesPreview", "removeCreateExtra");
    const label = document.querySelector('label[for="itemExtraFiles"]');
    if (label) label.classList.toggle("has-file", createExtraFiles.length > 0);
});

function removeCreateExtra(idx) {
    createExtraFiles.splice(idx, 1);
    updateExtraFilesPreview(createExtraFiles, "extraFilesPreview", "removeCreateExtra");
    const label = document.querySelector('label[for="itemExtraFiles"]');
    if (label) label.classList.toggle("has-file", createExtraFiles.length > 0);
}

document.getElementById("createItemModal")?.addEventListener("hidden.bs.modal", () => {
    resetFileUploader();
    createExtraFiles = [];
    updateExtraFilesPreview([], "extraFilesPreview", "removeCreateExtra");
    const extLabel = document.querySelector('label[for="itemExtraFiles"]');
    if (extLabel) extLabel.classList.remove("has-file");
    document.getElementById("createItemForm")?.reset();
    document.getElementById("itemNameCounter").textContent = "0 / 60";
    document.getElementById("itemDescCounter").textContent = "0 / 500";
    if (typeof setDropdownValue === "function") {
        setDropdownValue("itemCategoryDropdown", "Игры");
        setDropdownValue("itemImageFitDropdown", "cover");
    }
    updateSecretField();
});

let editExtraFiles = [];
let editItemId = null;

function updateExtraFilesPreviewEdit(files, previewId, removeCallback) {
    const previewContainer = document.getElementById(previewId);
    if (!previewContainer) return;
    
    previewContainer.innerHTML = files.length
        ? files.map((file, index) => `
            <div class="extra-thumb-wrap">
                <img src="${URL.createObjectURL(file)}" class="extra-thumb" alt="доп фото">
                <span class="extra-thumb-remove" onclick="${removeCallback}(${index})" title="Убрать">✕</span>
            </div>`).join("")
        : `<span style="color:var(--text-muted);font-size:13px">Нет дополнительных фото</span>`;
}

document.getElementById("editExtraFiles")?.addEventListener("change", function () {
    editExtraFiles = [...editExtraFiles, ...Array.from(this.files)].slice(0, 5);
    this.value = "";
    updateExtraFilesPreviewEdit(editExtraFiles, "editNewExtrasPreview", "removeEditExtra");
    const label = document.querySelector('label[for="editExtraFiles"]');
    if (label) label.classList.toggle("has-file", editExtraFiles.length > 0);
});

function removeEditExtra(idx) {
    editExtraFiles.splice(idx, 1);
    updateExtraFilesPreviewEdit(editExtraFiles, "editNewExtrasPreview", "removeEditExtra");
    const label = document.querySelector('label[for="editExtraFiles"]');
    if (label) label.classList.toggle("has-file", editExtraFiles.length > 0);
}

document.getElementById("editMainFile")?.addEventListener("change", function () {
    const label = document.getElementById("editMainLabel");
    if (this.files && this.files.length > 0) {
        const file = this.files[0];
        const url = URL.createObjectURL(file);
        if (label) {
            label.innerHTML = `<img src="${url}" class="upload-preview-thumb" alt="preview"><span class="upload-file-name">${file.name}</span>`;
            label.classList.add("has-file");
        }
    } else {
        if (label) {
            label.innerHTML = `<i class="bi bi-cloud-arrow-up"></i><span>Загрузить новое главное фото</span>`;
            label.classList.remove("has-file");
        }
    }
});

document.getElementById("editItemModal")?.addEventListener("hidden.bs.modal", () => {
    editExtraFiles = [];
    editItemId = null;
    window._editCurrentExtras = [];
    updateExtraFilesPreviewEdit([], "editNewExtrasPreview", "removeEditExtra");
    const extLabel = document.querySelector('label[for="editExtraFiles"]');
    if (extLabel) extLabel.classList.remove("has-file");
    const mainLabel = document.getElementById("editMainLabel");
    if (mainLabel) {
        mainLabel.innerHTML = `<i class="bi bi-cloud-arrow-up"></i><span>Загрузить новое главное фото</span>`;
        mainLabel.classList.remove("has-file");
    }
    const mainInput = document.getElementById("editMainFile");
    if (mainInput) mainInput.value = "";
    document.getElementById("editItemForm")?.reset();
});

function removeExistingExtra(idx) {
    window._editCurrentExtras.splice(idx, 1);
    const existingWrap = document.getElementById("editExistingExtras");
    if (!existingWrap) return;
    const extras = window._editCurrentExtras;
    existingWrap.innerHTML = extras.length
        ? extras.map((h, i) => `
            <div class="extra-thumb-wrap">
                <img src="${ipfsUrl(h)}" class="extra-thumb" alt="доп фото">
                <span class="extra-thumb-remove" onclick="removeExistingExtra(${i})" title="Убрать">✕</span>
            </div>`).join("")
        : `<span style="color:var(--text-muted);font-size:13px">Нет дополнительных фото</span>`;
}

document.getElementById("editItemForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!contract) return showNotification("Подключите кошелёк", "error");

    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;

    try {
        const id = Number(document.getElementById("editItemId").value);
        const name = document.getElementById("editName").value.trim();
        const category = document.getElementById("editCategory").value;
        const desc = document.getElementById("editDesc").value.trim();
        const price = document.getElementById("editPrice").value;
        const imageFit = document.getElementById("editImageFit")?.value || "cover";

        const mainFileInput = document.getElementById("editMainFile");
        let imageHash = "";
        if (mainFileInput?.files[0]) {
            imageHash = await uploadToIPFS(mainFileInput.files[0]);
        } else {
            const existing = allItems.find(i => Number(i.id) === id);
            imageHash = existing?.imageHash || "";
        }

        let newExtraHashes = [];
        if (editExtraFiles.length > 0) {
            newExtraHashes = await uploadAllToIPFS(editExtraFiles);
        }
        const extraImages = [...(window._editCurrentExtras || []), ...newExtraHashes];

        let finalSecretData = "";
        try { finalSecretData = await contract.getSecretData(id); } catch (_) {}

        showNotification("Подтвердите транзакцию в MetaMask...", "info");
        const params = { name, description: desc, category, imageHash, extraImages, price: ethers.parseEther(price), imageFit, secretData: finalSecretData };
        const tx = await contract.editItem(id, params);
        showNotification("Ожидаем подтверждения...", "info");
        await tx.wait();

        bootstrap.Modal.getInstance(document.getElementById("editItemModal"))?.hide();
        showNotification("Товар обновлён!", "success");
        await loadItemsFromBlockchain();
    } catch (err) {
        showNotification(friendlyError(err), "error");
    } finally {
        btn.disabled = false;
    }
});

document.getElementById("confirmDeleteBtn")?.addEventListener("click", async () => {
    const id = Number(document.getElementById("deleteItemId").value);
    if (!contract || !id) return;
    try {
        bootstrap.Modal.getInstance(document.getElementById("deleteItemModal"))?.hide();
        showNotification("Подтвердите транзакцию...", "info");
        const tx = await contract.deleteItem(id);
        await tx.wait();
        showNotification("Товар удалён", "success");
        await loadItemsFromBlockchain();
    } catch (e) {
        showNotification(friendlyError(e), "error");
    }
});

document.getElementById("confirmRestoreBtn")?.addEventListener("click", async () => {
    const id = Number(document.getElementById("restoreItemId").value);
    if (!contract || !id) return;
    try {
        bootstrap.Modal.getInstance(document.getElementById("restoreItemModal"))?.hide();
        showNotification("Подтвердите транзакцию...", "info");
        const tx = await contract.restoreItem(id);
        await tx.wait();
        showNotification("Товар восстановлен!", "success");
        await loadItemsFromBlockchain();
    } catch (e) {
        showNotification(friendlyError(e), "error");
    }
});

async function buyItem(id, price) {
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
    } catch (e) {
        showNotification(friendlyError(e), "error");
    }
}

function initCustomDropdowns() {
    document.querySelectorAll(".custom-dropdown").forEach(dd => {
        const selected = dd.querySelector(".custom-dropdown-selected");
        const list = dd.querySelector(".custom-dropdown-list");
        const targetId = dd.dataset.target;
        const hiddenSelect = document.getElementById(targetId);

        selected.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = dd.classList.contains("open");
            document.querySelectorAll(".custom-dropdown.open").forEach(d => d.classList.remove("open"));
            if (!isOpen) dd.classList.add("open");
        });

        list.querySelectorAll(".custom-dropdown-item").forEach(item => {
            item.addEventListener("click", () => {
                const value = item.dataset.value;
                const label = item.textContent;
                selected.querySelector("span").textContent = label;
                list.querySelectorAll(".custom-dropdown-item").forEach(i => i.classList.remove("active"));
                item.classList.add("active");
                dd.classList.remove("open");
                if (hiddenSelect) {
                    hiddenSelect.value = value;
                    hiddenSelect.dispatchEvent(new Event("change"));
                }
            });
        });
    });

    document.addEventListener("click", () => {
        document.querySelectorAll(".custom-dropdown.open").forEach(d => d.classList.remove("open"));
    });
}

function setDropdownValue(dropdownId, value) {
    const dd = document.getElementById(dropdownId);
    if (!dd) return;
    const item = dd.querySelector(`.custom-dropdown-item[data-value="${value}"]`);
    if (!item) return;
    dd.querySelector(".custom-dropdown-selected span").textContent = item.textContent;
    dd.querySelectorAll(".custom-dropdown-item").forEach(i => i.classList.remove("active"));
    item.classList.add("active");
    const targetId = dd.dataset.target;
    const hiddenSelect = document.getElementById(targetId);
    if (hiddenSelect) hiddenSelect.value = value;
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCustomDropdowns);
    document.addEventListener("DOMContentLoaded", initAutoGrowTextareas);
} else {
    initCustomDropdowns();
    initAutoGrowTextareas();
}

function initAutoGrowTextareas() {
    document.addEventListener("input", (e) => {
        if (e.target.tagName === "TEXTAREA" && e.target.classList.contains("custom-input")) {
            autoGrow(e.target);
        }
    });
    document.querySelectorAll("textarea.custom-input").forEach(autoGrow);
}

function autoGrow(el) {
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
}
