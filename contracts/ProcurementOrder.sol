// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ProcurementOrder - Escrow and Order Management for AgriChain
/// @author AgriChain Solutions
/// @notice Manages procurement orders between farmers (sellers) and retailers (buyers)
/// @dev Implements secure escrow with state machine for order lifecycle management
/// @custom:security-contact security@agrichain.solutions
contract ProcurementOrder is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Enum representing the possible states of an order
    /// @dev Orders progress through these states: Created -> Confirmed -> Delivered
    enum OrderState {
        Created,    // Order created, tokens in escrow
        Confirmed,  // Seller confirmed, ready for delivery
        Delivered,  // Delivered, payment released
        Cancelled   // Order cancelled, tokens refunded
    }

    /// @notice Structure representing a procurement order
    /// @dev No personal data stored on-chain for GDPR compliance
    struct Order {
        uint256 orderId;        // Unique order identifier
        address buyer;          // Address of the buyer (retailer)
        address seller;         // Address of the seller (farmer)
        uint256 amount;         // Token amount held in escrow
        bytes32 productHash;    // Hash reference for off-chain product data
        OrderState state;       // Current state of the order
        uint256 createdAt;      // Timestamp of order creation
        uint256 updatedAt;      // Timestamp of last state change
    }

    /// @notice The ERC-20 token used for payments
    IERC20 public immutable paymentToken;

    /// @notice Counter for generating unique order IDs
    uint256 private _orderIdCounter;

    /// @notice Mapping of order ID to Order struct
    mapping(uint256 => Order) private _orders;

    /// @notice Mapping of buyer address to their order IDs
    mapping(address => uint256[]) private _buyerOrders;

    /// @notice Mapping of seller address to their order IDs
    mapping(address => uint256[]) private _sellerOrders;

    // Events for traceability and off-chain monitoring

    /// @notice Emitted when a new order is created
    /// @param orderId The unique identifier of the order
    /// @param buyer The address of the buyer
    /// @param seller The address of the seller
    /// @param amount The token amount held in escrow
    /// @param productHash Hash reference for product traceability
    event OrderCreated(
        uint256 indexed orderId,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        bytes32 productHash
    );

    /// @notice Emitted when an order is confirmed by the seller
    /// @param orderId The unique identifier of the order
    /// @param seller The address of the seller who confirmed
    event OrderConfirmed(uint256 indexed orderId, address indexed seller);

    /// @notice Emitted when an order is marked as delivered
    /// @param orderId The unique identifier of the order
    /// @param seller The address of the seller
    /// @param amount The amount released to the seller
    event OrderDelivered(
        uint256 indexed orderId,
        address indexed seller,
        uint256 amount
    );

    /// @notice Emitted when an order is cancelled
    /// @param orderId The unique identifier of the order
    /// @param cancelledBy The address that cancelled the order
    /// @param refundAmount The amount refunded to the buyer
    event OrderCancelled(
        uint256 indexed orderId,
        address indexed cancelledBy,
        uint256 refundAmount
    );

    // Custom errors for gas-efficient reverts

    /// @notice Thrown when caller is not the order buyer
    error NotBuyer();
    
    /// @notice Thrown when caller is not the order seller
    error NotSeller();
    
    /// @notice Thrown when order is not in expected state
    error InvalidOrderState(OrderState current, OrderState expected);
    
    /// @notice Thrown when order does not exist
    error OrderNotFound(uint256 orderId);
    
    /// @notice Thrown when amount is zero
    error ZeroAmount();
    
    /// @notice Thrown when address is zero
    error ZeroAddress();
    
    /// @notice Thrown when buyer and seller are the same
    error SameAddress();

    /// @notice Modifier to check if caller is the buyer of the order
    /// @param orderId The ID of the order to check
    modifier onlyBuyer(uint256 orderId) {
        if (_orders[orderId].buyer != msg.sender) revert NotBuyer();
        _;
    }

    /// @notice Modifier to check if caller is the seller of the order
    /// @param orderId The ID of the order to check
    modifier onlySeller(uint256 orderId) {
        if (_orders[orderId].seller != msg.sender) revert NotSeller();
        _;
    }

    /// @notice Modifier to check if order exists
    /// @param orderId The ID of the order to check
    modifier orderExists(uint256 orderId) {
        if (_orders[orderId].buyer == address(0)) revert OrderNotFound(orderId);
        _;
    }

    /// @notice Modifier to check if order is in expected state
    /// @param orderId The ID of the order to check
    /// @param expectedState The expected state of the order
    modifier inState(uint256 orderId, OrderState expectedState) {
        OrderState currentState = _orders[orderId].state;
        if (currentState != expectedState) {
            revert InvalidOrderState(currentState, expectedState);
        }
        _;
    }

    /// @notice Initializes the ProcurementOrder contract
    /// @param _paymentToken Address of the ERC-20 token used for payments
    /// @dev Sets the deployer as the initial owner
    constructor(address _paymentToken) Ownable(msg.sender) {
        if (_paymentToken == address(0)) revert ZeroAddress();
        paymentToken = IERC20(_paymentToken);
    }

    /// @notice Creates a new procurement order with token escrow
    /// @dev Buyer must have approved this contract to spend the amount
    /// @param seller The address of the seller (farmer)
    /// @param amount The token amount to be held in escrow
    /// @param productHash Hash reference for off-chain product data (traceability)
    /// @return orderId The unique identifier of the created order
    function createOrder(
        address seller,
        uint256 amount,
        bytes32 productHash
    ) external nonReentrant returns (uint256 orderId) {
        // Checks
        if (seller == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (seller == msg.sender) revert SameAddress();

        // Effects - update state before external calls
        orderId = _orderIdCounter++;
        
        _orders[orderId] = Order({
            orderId: orderId,
            buyer: msg.sender,
            seller: seller,
            amount: amount,
            productHash: productHash,
            state: OrderState.Created,
            createdAt: block.timestamp,
            updatedAt: block.timestamp
        });

        _buyerOrders[msg.sender].push(orderId);
        _sellerOrders[seller].push(orderId);

        // Interactions - external call after state updates
        paymentToken.safeTransferFrom(msg.sender, address(this), amount);

        emit OrderCreated(orderId, msg.sender, seller, amount, productHash);
    }

    /// @notice Seller confirms the order, indicating readiness to fulfill
    /// @dev Only callable by the designated seller when order is in Created state
    /// @param orderId The ID of the order to confirm
    function confirmOrder(uint256 orderId)
        external
        orderExists(orderId)
        onlySeller(orderId)
        inState(orderId, OrderState.Created)
    {
        // Effects
        _orders[orderId].state = OrderState.Confirmed;
        _orders[orderId].updatedAt = block.timestamp;

        emit OrderConfirmed(orderId, msg.sender);
    }

    /// @notice Marks order as delivered and releases payment to seller
    /// @dev Only callable by seller when order is Confirmed. Uses CEI pattern.
    /// @param orderId The ID of the order to mark as delivered
    function markDelivered(uint256 orderId)
        external
        nonReentrant
        orderExists(orderId)
        onlySeller(orderId)
        inState(orderId, OrderState.Confirmed)
    {
        Order storage order = _orders[orderId];
        
        // Effects - update state before external call
        order.state = OrderState.Delivered;
        order.updatedAt = block.timestamp;
        
        uint256 paymentAmount = order.amount;
        address sellerAddress = order.seller;

        // Interactions - external call after state updates
        paymentToken.safeTransfer(sellerAddress, paymentAmount);

        emit OrderDelivered(orderId, sellerAddress, paymentAmount);
    }

    /// @notice Cancels an order and refunds the buyer
    /// @dev Callable by buyer (if Created) or owner (if Created/Confirmed)
    /// @param orderId The ID of the order to cancel
    function cancelOrder(uint256 orderId)
        external
        nonReentrant
        orderExists(orderId)
    {
        Order storage order = _orders[orderId];
        
        // Check authorization and state
        bool isBuyer = msg.sender == order.buyer;
        bool isOwner = msg.sender == owner();
        
        // Buyer can only cancel in Created state
        if (isBuyer && order.state != OrderState.Created) {
            revert InvalidOrderState(order.state, OrderState.Created);
        }
        
        // Owner can cancel in Created or Confirmed state
        if (isOwner && order.state != OrderState.Created && order.state != OrderState.Confirmed) {
            revert InvalidOrderState(order.state, OrderState.Created);
        }
        
        // Must be either buyer or owner
        if (!isBuyer && !isOwner) {
            revert NotBuyer();
        }

        // Effects - update state before external call
        order.state = OrderState.Cancelled;
        order.updatedAt = block.timestamp;
        
        uint256 refundAmount = order.amount;
        address buyerAddress = order.buyer;

        // Interactions - external call after state updates
        paymentToken.safeTransfer(buyerAddress, refundAmount);

        emit OrderCancelled(orderId, msg.sender, refundAmount);
    }

    /// @notice Retrieves the details of an order
    /// @param orderId The ID of the order to retrieve
    /// @return order The Order struct containing all order details
    function getOrder(uint256 orderId)
        external
        view
        orderExists(orderId)
        returns (Order memory order)
    {
        return _orders[orderId];
    }

    /// @notice Retrieves all order IDs for a specific buyer
    /// @param buyer The address of the buyer
    /// @return orderIds Array of order IDs associated with the buyer
    function getBuyerOrders(address buyer)
        external
        view
        returns (uint256[] memory orderIds)
    {
        return _buyerOrders[buyer];
    }

    /// @notice Retrieves all order IDs for a specific seller
    /// @param seller The address of the seller
    /// @return orderIds Array of order IDs associated with the seller
    function getSellerOrders(address seller)
        external
        view
        returns (uint256[] memory orderIds)
    {
        return _sellerOrders[seller];
    }

    /// @notice Returns the total number of orders created
    /// @return count The total order count
    function getOrderCount() external view returns (uint256 count) {
        return _orderIdCounter;
    }

    /// @notice Returns the current state of an order as a string
    /// @param orderId The ID of the order
    /// @return stateName The string representation of the order state
    function getOrderStateString(uint256 orderId)
        external
        view
        orderExists(orderId)
        returns (string memory stateName)
    {
        OrderState state = _orders[orderId].state;
        
        if (state == OrderState.Created) return "Created";
        if (state == OrderState.Confirmed) return "Confirmed";
        if (state == OrderState.Delivered) return "Delivered";
        if (state == OrderState.Cancelled) return "Cancelled";
        
        return "Unknown";
    }
}
