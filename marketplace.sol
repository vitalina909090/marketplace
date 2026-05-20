// SPDX-License-Identifier: MIT

pragma solidity ^0.8.20;

contract Marketplace {

    enum Status {
        Active,
        Sold,
        Archived,
        Deleted
    }

    struct Item {
        uint256 id;
        string name;
        string description;
        string category;
        string imageHash;
        string[] extraImages;
        string secretData;
        uint256 price;
        address payable seller;
        address buyer;
        Status status;
        uint256 createdAt;
        uint256 purchasedAt;
        string imageFit;
    }

    struct Profile {
        string nickname;
        string bio;
        string avatarHash;
        bool exists;
    }

    struct Review {
        uint256 itemId;
        address reviewer;
        uint8 stars;
        string text;
        uint256 createdAt;
    }

    struct CreateParams {
        string name;
        string description;
        string category;
        string imageHash;
        string[] extraImages;
        uint256 price;
        string imageFit;
        string secretData;
    }

    struct EditParams {
        string name;
        string description;
        string category;
        string imageHash;
        string[] extraImages;
        uint256 price;
        string imageFit;
        string secretData;
    }

    struct SellerStats {
        uint256 totalSold;
        uint256 totalEarned;
        uint256 activeCount;
        uint256 archivedCount;
        uint256 reviewCount;
        uint256 avgStarsX10;
    }

    address public immutable owner;

    uint256 public commissionPercent = 2;
    uint256 public constant maxCommission = 10;

    Item[] private items;
    Review[] private reviews;

    mapping(address => Profile) private profiles;
    mapping(uint256 => uint256[]) private itemReviewIds;
    mapping(address => mapping(uint256 => bool)) private hasReviewed;
    mapping(bytes32 => address) private nicknameOwner;

    event ItemCreated(uint256 indexed id, address indexed seller, string name, uint256 price);
    event ItemPurchased(uint256 indexed id, address indexed buyer, uint256 price);
    event ItemUpdated(uint256 indexed id);
    event ItemArchived(uint256 indexed id, address indexed seller);
    event ItemRestored(uint256 indexed id);
    event ItemDeleted(uint256 indexed id);
    event PriceUpdated(uint256 indexed id, uint256 oldPrice, uint256 newPrice);
    event CommissionUpdated(uint256 oldValue, uint256 newValue);
    event ProfileUpdated(address indexed user);
    event ReviewAdded(uint256 indexed itemId, address indexed reviewer, uint8 stars);

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier onlySeller(uint256 id) {
        require(msg.sender == items[id].seller, "Not seller");
        _;
    }

    modifier itemExists(uint256 id) {
        require(id < items.length, "No item");
        _;
    }

    modifier atStatus(uint256 id, Status status) {
        require(items[id].status == status, "Wrong status");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function setExtraImages(Item storage item, string[] calldata extras) internal {
        delete item.extraImages;

        for (uint256 i = 0; i < extras.length; i++) {
            if (bytes(extras[i]).length > 0) {
                item.extraImages.push(extras[i]);
            }
        }
    }

    function applyEdit(Item storage item, EditParams calldata params) internal {
        item.name = params.name;
        item.description = params.description;
        item.category = params.category;
        item.secretData = params.secretData;

        item.imageFit = bytes(params.imageFit).length > 0
            ? params.imageFit
            : "cover";

        if (bytes(params.imageHash).length > 0) {
            item.imageHash = params.imageHash;
        }

        setExtraImages(item, params.extraImages);

        if (params.price != item.price) {
            uint256 oldPrice = item.price;

            item.price = params.price;

            emit PriceUpdated(item.id, oldPrice, params.price);
        }
    }

    function createItem(CreateParams calldata params) external returns (uint256 id) {
        require(params.price > 0, "Price > 0");
        require(bytes(params.name).length > 0, "Empty name");
        require(bytes(params.imageHash).length > 0, "No image");

        id = items.length;

        items.push();

        Item storage item = items[id];

        item.id = id;
        item.name = params.name;
        item.description = params.description;
        item.category = params.category;
        item.imageHash = params.imageHash;
        item.secretData = params.secretData;
        item.price = params.price;
        item.seller = payable(msg.sender);
        item.buyer = address(0);
        item.status = Status.Active;
        item.createdAt = block.timestamp;
        item.purchasedAt = 0;

        item.imageFit = bytes(params.imageFit).length > 0
            ? params.imageFit
            : "cover";

        setExtraImages(item, params.extraImages);

        emit ItemCreated(id, msg.sender, params.name, params.price);
    }

    function buyItem(uint256 id) external payable itemExists(id) atStatus(id, Status.Active) {
        Item storage item = items[id];

        require(msg.sender != item.seller, "Own item");
        require(msg.value == item.price, "Wrong ETH");

        item.buyer = msg.sender;
        item.status = Status.Sold;
        item.purchasedAt = block.timestamp;

        uint256 commission = (item.price * commissionPercent) / 100;
        uint256 sellerAmount = item.price - commission;

        (bool ownerPaid,) = payable(owner).call{value: commission}("");
        require(ownerPaid, "Owner pay fail");

        (bool sellerPaid,) = item.seller.call{value: sellerAmount}("");
        require(sellerPaid, "Seller pay fail");

        emit ItemPurchased(id, msg.sender, item.price);
    }

    function getSecretData(uint256 itemId) external view returns (string memory) {
        Item storage item = items[itemId];

        require(
            msg.sender == item.buyer ||
            msg.sender == item.seller,
            "Access denied"
        );

        return item.secretData;
    }

    function editItem(uint256 id, EditParams calldata params) external itemExists(id) onlySeller(id) {
        Item storage item = items[id];

        require(
            item.status == Status.Active ||
            item.status == Status.Archived,
            "Bad status"
        );

        require(params.price > 0, "Price > 0");
        require(bytes(params.name).length > 0, "Empty name");

        applyEdit(item, params);

        emit ItemUpdated(id);
    }

    function updatePrice(uint256 id, uint256 newPrice) external itemExists(id) onlySeller(id) {
        Item storage item = items[id];

        require(
            item.status == Status.Active ||
            item.status == Status.Archived,
            "Bad status"
        );

        require(newPrice > 0, "Price > 0");

        uint256 oldPrice = item.price;

        item.price = newPrice;

        emit PriceUpdated(id, oldPrice, newPrice);
    }

    function archiveItem(uint256 id) external itemExists(id) onlySeller(id) atStatus(id, Status.Active) {
        items[id].status = Status.Archived;

        emit ItemArchived(id, msg.sender);
    }

    function restoreItem(uint256 id) external itemExists(id) onlySeller(id) atStatus(id, Status.Archived) {
        items[id].status = Status.Active;

        emit ItemRestored(id);
    }

    function deleteItem(uint256 id) external itemExists(id) onlySeller(id) {
        Item storage item = items[id];

        require(
            item.status != Status.Sold &&
            item.status != Status.Deleted,
            "Cant delete"
        );

        item.status = Status.Deleted;
        item.name = "";
        item.description = "";
        item.category = "";

        emit ItemDeleted(id);
    }

    function setProfile(string calldata nickname, string calldata bio, string calldata avatarHash) external {
        require(bytes(nickname).length > 0, "Empty nick");
        require(bytes(nickname).length <= 32, "Nick too long");

        bytes32 nickHash = keccak256(bytes(nickname));
        address existingOwner = nicknameOwner[nickHash];
        require(existingOwner == address(0) || existingOwner == msg.sender, "Nick taken");

        Profile storage profile = profiles[msg.sender];

        if (profile.exists && bytes(profile.nickname).length > 0) {
            bytes32 oldNickHash = keccak256(bytes(profile.nickname));
            if (oldNickHash != nickHash) {
                delete nicknameOwner[oldNickHash];
            }
        }

        nicknameOwner[nickHash] = msg.sender;

        profile.nickname = nickname;
        profile.bio = bio;
        profile.avatarHash = avatarHash;
        profile.exists = true;

        emit ProfileUpdated(msg.sender);
    }

    function addReview(uint256 itemId, uint8 stars, string calldata text) external itemExists(itemId) {
        Item storage item = items[itemId];

        require(item.status == Status.Sold, "Not sold");
        require(msg.sender != item.seller, "Seller cant review");
        require(stars >= 1 && stars <= 5, "Stars 1-5");
        require(!hasReviewed[msg.sender][itemId], "Already reviewed");

        uint256 reviewId = reviews.length;

        reviews.push(
            Review({
                itemId: itemId,
                reviewer: msg.sender,
                stars: stars,
                text: text,
                createdAt: block.timestamp
            })
        );

        itemReviewIds[itemId].push(reviewId);

        hasReviewed[msg.sender][itemId] = true;

        emit ReviewAdded(itemId, msg.sender, stars);
    }

    function setCommission(uint256 value) external onlyOwner {
        require(value <= maxCommission, "Too high");

        uint256 oldValue = commissionPercent;

        commissionPercent = value;

        emit CommissionUpdated(oldValue, value);
    }

    function getItemsCount() external view returns (uint256) {
        return items.length;
    }

    function getItem(uint256 id) external view itemExists(id) returns (Item memory) {
        return items[id];
    }

    function getAllItems() external view returns (Item[] memory) {
        return items;
    }

    function getItemsBySeller(address seller) external view returns (Item[] memory) {
        uint256 count;

        for (uint256 i = 0; i < items.length; i++) {
            if (
                items[i].seller == seller &&
                items[i].status != Status.Deleted
            ) {
                count++;
            }
        }

        Item[] memory result = new Item[](count);

        uint256 index;

        for (uint256 i = 0; i < items.length; i++) {
            if (
                items[i].seller == seller &&
                items[i].status != Status.Deleted
            ) {
                result[index] = items[i];
                index++;
            }
        }

        return result;
    }

    function getProfile(address user) external view returns (Profile memory) {
        return profiles[user];
    }

    function isNicknameTaken(string calldata nickname) external view returns (bool) {
        bytes32 nickHash = keccak256(bytes(nickname));
        address existingOwner = nicknameOwner[nickHash];
        return existingOwner != address(0) && existingOwner != msg.sender;
    }

    function getReviewsForItem(uint256 itemId) external view itemExists(itemId) returns (Review[] memory) {
        uint256[] storage ids = itemReviewIds[itemId];

        Review[] memory result = new Review[](ids.length);

        for (uint256 i = 0; i < ids.length; i++) {
            result[i] = reviews[ids[i]];
        }

        return result;
    }

    function getReviewsForSeller(address seller) external view returns (Review[] memory) {
        uint256 count;

        for (uint256 i = 0; i < items.length; i++) {
            if (items[i].seller == seller) {
                count += itemReviewIds[i].length;
            }
        }

        Review[] memory result = new Review[](count);

        uint256 index;

        for (uint256 i = 0; i < items.length; i++) {
            if (items[i].seller == seller) {
                uint256[] storage ids = itemReviewIds[i];

                for (uint256 j = 0; j < ids.length; j++) {
                    result[index] = reviews[ids[j]];
                    index++;
                }
            }
        }

        return result;
    }

    function canReview(address user, uint256 itemId) external view itemExists(itemId) returns (bool) {
        return (
            !hasReviewed[user][itemId] &&
            items[itemId].seller != user
        );
    }

    function getSellerStats(address seller) external view returns (SellerStats memory stats) {
        uint256 starsSum;

        for (uint256 i = 0; i < items.length; i++) {
            Item storage item = items[i];

            if (item.seller != seller) {
                continue;
            }

            if (item.status == Status.Sold) {
                stats.totalSold++;

                stats.totalEarned += (
                    item.price -
                    (item.price * commissionPercent) / 100
                );
            } else if (item.status == Status.Active) {
                stats.activeCount++;
            } else if (item.status == Status.Archived) {
                stats.archivedCount++;
            }

            uint256[] storage ids = itemReviewIds[i];

            for (uint256 j = 0; j < ids.length; j++) {
                starsSum += reviews[ids[j]].stars;
                stats.reviewCount++;
            }
        }

        if (stats.reviewCount > 0) {
            stats.avgStarsX10 = (
                starsSum * 10
            ) / stats.reviewCount;
        }
    }
}