const CONTRACT_ADDRESS = "0xf30bbd0DfBe02Ac2C4b3811771B19FF1624e6c45";
const IPFS_GATEWAY = "https://gateway.pinata.cloud/ipfs/";
const PINATA_JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySW5mb3JtYXRpb24iOnsiaWQiOiIzNTYzNDI2MC0yODhhLTRmNTEtOTc2ZC1lNTc3ZmRhMzhjNDEiLCJlbWFpbCI6ImxlZ2V6YXZpdGFsaW5hMDZAZ21haWwuY29tIiwiZW1haWxfdmVyaWZpZWQiOnRydWUsInBpbl9wb2xpY3kiOnsicmVnaW9ucyI6W3siZGVzaXJlZFJlcGxpY2F0aW9uQ291bnQiOjEsImlkIjoiRlJBMSJ9LHsiZGVzaXJlZFJlcGxpY2F0aW9uQ291bnQiOjEsImlkIjoiTllDMSJ9XSwidmVyc2lvbiI6MX0sIm1mYV9lbmFibGVkIjpmYWxzZSwic3RhdHVzIjoiQUNUSVZFIn0sImF1dGhlbnRpY2F0aW9uVHlwZSI6InNjb3BlZEtleSIsInNjb3BlZEtleUtleSI6ImQ3NWNiOGVhNzk5ZTg4N2RlMDVlIiwic2NvcGVkS2V5U2VjcmV0IjoiZWM2M2IyZDJiNTgyZDAxMTVhY2M3Mjk2Zjg4MDEzZmQ4YjZjYzY4ODM4NDNkMjBjZmM0ZDM0ZGQ1NzJlNWRlNSIsImV4cCI6MTgwOTc5ODE2NH0.P_07rb7vNG38bNyBrwnDFEC8Uv_MGKP9cUPaEJ6TLJM";
const ETHERSCAN_BASE = "https://sepolia.etherscan.io";
const ITEMS_PER_PAGE = 12;

const ABI = [
    "function createItem((string name,string description,string category,string imageHash,string[] extraImages,uint256 price,string imageFit,string secretData) p) external returns (uint256)",
    "function buyItem(uint256 id) external payable",
    "function editItem(uint256 id,(string name,string description,string category,string imageHash,string[] extraImages,uint256 price,string imageFit,string secretData) p) external",
    "function updatePrice(uint256 id, uint256 newPrice) external",
    "function archiveItem(uint256 id) external",
    "function restoreItem(uint256 id) external",
    "function deleteItem(uint256 id) external",
    "function getItemsCount() external view returns (uint256)",
    "function commissionPercent() external view returns (uint256)",
    "function getItem(uint256 id) external view returns (tuple(uint256 id,string name,string description,string category,string imageHash,string[] extraImages,string secretData,uint256 price,address seller,address buyer,uint8 status,uint256 createdAt,uint256 purchasedAt,string imageFit))",
    "function getAllItems() external view returns (tuple(uint256 id,string name,string description,string category,string imageHash,string[] extraImages,string secretData,uint256 price,address seller,address buyer,uint8 status,uint256 createdAt,uint256 purchasedAt,string imageFit)[])",
    "function getItemsBySeller(address seller) external view returns (tuple(uint256 id,string name,string description,string category,string imageHash,string[] extraImages,string secretData,uint256 price,address seller,address buyer,uint8 status,uint256 createdAt,uint256 purchasedAt,string imageFit)[])",
    "function setProfile(string nickname, string bio, string avatarHash) external",
    "function getProfile(address user) external view returns (tuple(string nickname,string bio,string avatarHash,bool exists))",
    "function isNicknameTaken(string nickname) external view returns (bool)",
    "function addReview(uint256 itemId, uint8 stars, string text) external",
    "function getReviewsForItem(uint256 itemId) external view returns (tuple(uint256 itemId,address reviewer,uint8 stars,string text,uint256 createdAt)[])",
    "function getReviewsForSeller(address seller) external view returns (tuple(uint256 itemId,address reviewer,uint8 stars,string text,uint256 createdAt)[])",
    "function canReview(address user, uint256 itemId) external view returns (bool)",
    "function getSellerStats(address seller) external view returns (tuple(uint256 totalSold,uint256 totalEarned,uint256 activeCount,uint256 archivedCount,uint256 reviewCount,uint256 avgStarsX10))",
    "function getSecretData(uint256 itemId) external view returns (string)"
];

const STATUS = { active: 0, sold: 1, archived: 2, deleted: 3 };

const CATEGORY_COLORS = {
    "Игры": "#4f72ff",
    "Музыка": "#a855f7",
    "Искусство": "#f59e0b",
    "Другое": "#1fc98e"
};

let signer, contract, currentAccount = null;
let allItems = [];
let currentFilter = "all";
let currentCategory = "all";
let currentSort = "newest";
let searchQuery = "";
let currentPage = 1;
let favorites = JSON.parse(localStorage.getItem("mp_favorites") || "[]");
let showFavorites = false;
const pendingTx = new Set();
