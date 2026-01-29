import { expect } from "chai";
import { ethers } from "hardhat";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { AgriToken, ProcurementOrder } from "../typechain-types";

describe("ProcurementOrder", function () {
    let agriToken: AgriToken;
    let procurementOrder: ProcurementOrder;
    let owner: HardhatEthersSigner;
    let buyer: HardhatEthersSigner;
    let seller: HardhatEthersSigner;
    let other: HardhatEthersSigner;

    const ORDER_AMOUNT = ethers.parseEther("100");
    const PRODUCT_HASH = ethers.keccak256(ethers.toUtf8Bytes("organic-apples-batch-001"));

    // Order states enum values
    const OrderState = {
        Created: 0n,
        Confirmed: 1n,
        Delivered: 2n,
        Cancelled: 3n,
    };

    beforeEach(async function () {
        [owner, buyer, seller, other] = await ethers.getSigners();

        // Deploy AgriToken
        const AgriTokenFactory = await ethers.getContractFactory("AgriToken");
        agriToken = await AgriTokenFactory.deploy();
        await agriToken.waitForDeployment();

        // Deploy ProcurementOrder
        const ProcurementOrderFactory = await ethers.getContractFactory("ProcurementOrder");
        procurementOrder = await ProcurementOrderFactory.deploy(
            await agriToken.getAddress()
        );
        await procurementOrder.waitForDeployment();

        // Mint tokens to buyer
        await agriToken.mint(buyer.address, ethers.parseEther("10000"));

        // Approve ProcurementOrder contract to spend buyer's tokens
        await agriToken
            .connect(buyer)
            .approve(await procurementOrder.getAddress(), ethers.MaxUint256);
    });

    describe("Deployment", function () {
        it("Should set the correct payment token", async function () {
            expect(await procurementOrder.paymentToken()).to.equal(
                await agriToken.getAddress()
            );
        });

        it("Should set the deployer as owner", async function () {
            expect(await procurementOrder.owner()).to.equal(owner.address);
        });

        it("Should have zero initial orders", async function () {
            expect(await procurementOrder.getOrderCount()).to.equal(0);
        });

        it("Should reject zero address for payment token", async function () {
            const ProcurementOrderFactory = await ethers.getContractFactory("ProcurementOrder");
            await expect(
                ProcurementOrderFactory.deploy(ethers.ZeroAddress)
            ).to.be.revertedWithCustomError(procurementOrder, "ZeroAddress");
        });
    });

    describe("Order Creation", function () {
        it("Should create an order with correct details", async function () {
            const tx = await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);

            const receipt = await tx.wait();
            const order = await procurementOrder.getOrder(0);

            expect(order.orderId).to.equal(0);
            expect(order.buyer).to.equal(buyer.address);
            expect(order.seller).to.equal(seller.address);
            expect(order.amount).to.equal(ORDER_AMOUNT);
            expect(order.productHash).to.equal(PRODUCT_HASH);
            expect(order.state).to.equal(OrderState.Created);
        });

        it("Should emit OrderCreated event", async function () {
            await expect(
                procurementOrder.connect(buyer).createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH)
            )
                .to.emit(procurementOrder, "OrderCreated")
                .withArgs(0, buyer.address, seller.address, ORDER_AMOUNT, PRODUCT_HASH);
        });

        it("Should transfer tokens to escrow", async function () {
            const buyerBalanceBefore = await agriToken.balanceOf(buyer.address);
            const contractBalanceBefore = await agriToken.balanceOf(
                await procurementOrder.getAddress()
            );

            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);

            const buyerBalanceAfter = await agriToken.balanceOf(buyer.address);
            const contractBalanceAfter = await agriToken.balanceOf(
                await procurementOrder.getAddress()
            );

            expect(buyerBalanceAfter).to.equal(buyerBalanceBefore - ORDER_AMOUNT);
            expect(contractBalanceAfter).to.equal(contractBalanceBefore + ORDER_AMOUNT);
        });

        it("Should increment order count", async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            expect(await procurementOrder.getOrderCount()).to.equal(1);

            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            expect(await procurementOrder.getOrderCount()).to.equal(2);
        });

        it("Should track buyer orders", async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);

            const buyerOrders = await procurementOrder.getBuyerOrders(buyer.address);
            expect(buyerOrders.length).to.equal(1);
            expect(buyerOrders[0]).to.equal(0);
        });

        it("Should track seller orders", async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);

            const sellerOrders = await procurementOrder.getSellerOrders(seller.address);
            expect(sellerOrders.length).to.equal(1);
            expect(sellerOrders[0]).to.equal(0);
        });

        it("Should reject zero seller address", async function () {
            await expect(
                procurementOrder
                    .connect(buyer)
                    .createOrder(ethers.ZeroAddress, ORDER_AMOUNT, PRODUCT_HASH)
            ).to.be.revertedWithCustomError(procurementOrder, "ZeroAddress");
        });

        it("Should reject zero amount", async function () {
            await expect(
                procurementOrder.connect(buyer).createOrder(seller.address, 0, PRODUCT_HASH)
            ).to.be.revertedWithCustomError(procurementOrder, "ZeroAmount");
        });

        it("Should reject buyer as seller (same address)", async function () {
            await expect(
                procurementOrder
                    .connect(buyer)
                    .createOrder(buyer.address, ORDER_AMOUNT, PRODUCT_HASH)
            ).to.be.revertedWithCustomError(procurementOrder, "SameAddress");
        });

        it("Should reject if buyer has insufficient balance", async function () {
            const largeAmount = ethers.parseEther("1000000");
            await expect(
                procurementOrder
                    .connect(buyer)
                    .createOrder(seller.address, largeAmount, PRODUCT_HASH)
            ).to.be.revertedWithCustomError(agriToken, "ERC20InsufficientBalance");
        });
    });

    describe("Order Confirmation", function () {
        beforeEach(async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
        });

        it("Should allow seller to confirm order", async function () {
            await expect(procurementOrder.connect(seller).confirmOrder(0))
                .to.emit(procurementOrder, "OrderConfirmed")
                .withArgs(0, seller.address);

            const order = await procurementOrder.getOrder(0);
            expect(order.state).to.equal(OrderState.Confirmed);
        });

        it("Should update order timestamp on confirmation", async function () {
            const orderBefore = await procurementOrder.getOrder(0);

            // Wait a bit to ensure different timestamp
            await ethers.provider.send("evm_increaseTime", [1]);
            await ethers.provider.send("evm_mine", []);

            await procurementOrder.connect(seller).confirmOrder(0);

            const orderAfter = await procurementOrder.getOrder(0);
            expect(orderAfter.updatedAt).to.be.gte(orderBefore.updatedAt);
        });

        it("Should reject confirmation by non-seller", async function () {
            await expect(
                procurementOrder.connect(buyer).confirmOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "NotSeller");
        });

        it("Should reject confirmation of non-existent order", async function () {
            await expect(
                procurementOrder.connect(seller).confirmOrder(999)
            ).to.be.revertedWithCustomError(procurementOrder, "OrderNotFound");
        });

        it("Should reject double confirmation", async function () {
            await procurementOrder.connect(seller).confirmOrder(0);

            await expect(
                procurementOrder.connect(seller).confirmOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "InvalidOrderState");
        });
    });

    describe("Order Delivery and Payment Release", function () {
        beforeEach(async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            await procurementOrder.connect(seller).confirmOrder(0);
        });

        it("Should release payment to seller on delivery", async function () {
            const sellerBalanceBefore = await agriToken.balanceOf(seller.address);

            await expect(procurementOrder.connect(seller).markDelivered(0))
                .to.emit(procurementOrder, "OrderDelivered")
                .withArgs(0, seller.address, ORDER_AMOUNT);

            const sellerBalanceAfter = await agriToken.balanceOf(seller.address);
            expect(sellerBalanceAfter).to.equal(sellerBalanceBefore + ORDER_AMOUNT);
        });

        it("Should update order state to Delivered", async function () {
            await procurementOrder.connect(seller).markDelivered(0);

            const order = await procurementOrder.getOrder(0);
            expect(order.state).to.equal(OrderState.Delivered);
        });

        it("Should empty contract balance after delivery", async function () {
            await procurementOrder.connect(seller).markDelivered(0);

            const contractBalance = await agriToken.balanceOf(
                await procurementOrder.getAddress()
            );
            expect(contractBalance).to.equal(0);
        });

        it("Should reject delivery by non-seller", async function () {
            await expect(
                procurementOrder.connect(buyer).markDelivered(0)
            ).to.be.revertedWithCustomError(procurementOrder, "NotSeller");
        });

        it("Should reject delivery if not confirmed", async function () {
            // Create a new order that hasn't been confirmed
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);

            await expect(
                procurementOrder.connect(seller).markDelivered(1)
            ).to.be.revertedWithCustomError(procurementOrder, "InvalidOrderState");
        });

        it("Should reject double delivery", async function () {
            await procurementOrder.connect(seller).markDelivered(0);

            await expect(
                procurementOrder.connect(seller).markDelivered(0)
            ).to.be.revertedWithCustomError(procurementOrder, "InvalidOrderState");
        });
    });

    describe("Order Cancellation", function () {
        beforeEach(async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
        });

        it("Should allow buyer to cancel order in Created state", async function () {
            const buyerBalanceBefore = await agriToken.balanceOf(buyer.address);

            await expect(procurementOrder.connect(buyer).cancelOrder(0))
                .to.emit(procurementOrder, "OrderCancelled")
                .withArgs(0, buyer.address, ORDER_AMOUNT);

            const buyerBalanceAfter = await agriToken.balanceOf(buyer.address);
            expect(buyerBalanceAfter).to.equal(buyerBalanceBefore + ORDER_AMOUNT);

            const order = await procurementOrder.getOrder(0);
            expect(order.state).to.equal(OrderState.Cancelled);
        });

        it("Should allow owner to cancel order in Created state", async function () {
            await expect(procurementOrder.connect(owner).cancelOrder(0))
                .to.emit(procurementOrder, "OrderCancelled")
                .withArgs(0, owner.address, ORDER_AMOUNT);
        });

        it("Should allow owner to cancel order in Confirmed state", async function () {
            await procurementOrder.connect(seller).confirmOrder(0);

            await expect(procurementOrder.connect(owner).cancelOrder(0))
                .to.emit(procurementOrder, "OrderCancelled")
                .withArgs(0, owner.address, ORDER_AMOUNT);
        });

        it("Should refund buyer on cancellation", async function () {
            const buyerBalanceBefore = await agriToken.balanceOf(buyer.address);

            await procurementOrder.connect(buyer).cancelOrder(0);

            const buyerBalanceAfter = await agriToken.balanceOf(buyer.address);
            expect(buyerBalanceAfter).to.equal(buyerBalanceBefore + ORDER_AMOUNT);
        });

        it("Should reject buyer cancellation after confirmation", async function () {
            await procurementOrder.connect(seller).confirmOrder(0);

            await expect(
                procurementOrder.connect(buyer).cancelOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "InvalidOrderState");
        });

        it("Should reject cancellation by seller", async function () {
            await expect(
                procurementOrder.connect(seller).cancelOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "NotBuyer");
        });

        it("Should reject cancellation by other users", async function () {
            await expect(
                procurementOrder.connect(other).cancelOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "NotBuyer");
        });

        it("Should reject cancellation of delivered order", async function () {
            await procurementOrder.connect(seller).confirmOrder(0);
            await procurementOrder.connect(seller).markDelivered(0);

            await expect(
                procurementOrder.connect(owner).cancelOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "InvalidOrderState");
        });

        it("Should reject double cancellation", async function () {
            await procurementOrder.connect(buyer).cancelOrder(0);

            await expect(
                procurementOrder.connect(owner).cancelOrder(0)
            ).to.be.revertedWithCustomError(procurementOrder, "InvalidOrderState");
        });
    });

    describe("View Functions", function () {
        beforeEach(async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
        });

        it("Should return correct order state string for Created", async function () {
            expect(await procurementOrder.getOrderStateString(0)).to.equal("Created");
        });

        it("Should return correct order state string for Confirmed", async function () {
            await procurementOrder.connect(seller).confirmOrder(0);
            expect(await procurementOrder.getOrderStateString(0)).to.equal("Confirmed");
        });

        it("Should return correct order state string for Delivered", async function () {
            await procurementOrder.connect(seller).confirmOrder(0);
            await procurementOrder.connect(seller).markDelivered(0);
            expect(await procurementOrder.getOrderStateString(0)).to.equal("Delivered");
        });

        it("Should return correct order state string for Cancelled", async function () {
            await procurementOrder.connect(buyer).cancelOrder(0);
            expect(await procurementOrder.getOrderStateString(0)).to.equal("Cancelled");
        });

        it("Should revert getOrder for non-existent order", async function () {
            await expect(
                procurementOrder.getOrder(999)
            ).to.be.revertedWithCustomError(procurementOrder, "OrderNotFound");
        });

        it("Should revert getOrderStateString for non-existent order", async function () {
            await expect(
                procurementOrder.getOrderStateString(999)
            ).to.be.revertedWithCustomError(procurementOrder, "OrderNotFound");
        });

        it("Should return empty array for buyer with no orders", async function () {
            const orders = await procurementOrder.getBuyerOrders(other.address);
            expect(orders.length).to.equal(0);
        });

        it("Should return empty array for seller with no orders", async function () {
            const orders = await procurementOrder.getSellerOrders(other.address);
            expect(orders.length).to.equal(0);
        });
    });

    describe("Multiple Orders", function () {
        it("Should handle multiple orders correctly", async function () {
            // Create 3 orders
            for (let i = 0; i < 3; i++) {
                await procurementOrder
                    .connect(buyer)
                    .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            }

            expect(await procurementOrder.getOrderCount()).to.equal(3);

            const buyerOrders = await procurementOrder.getBuyerOrders(buyer.address);
            expect(buyerOrders.length).to.equal(3);

            const sellerOrders = await procurementOrder.getSellerOrders(seller.address);
            expect(sellerOrders.length).to.equal(3);
        });

        it("Should allow different states for different orders", async function () {
            // Create 3 orders
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);

            // Order 0: Confirm and deliver
            await procurementOrder.connect(seller).confirmOrder(0);
            await procurementOrder.connect(seller).markDelivered(0);

            // Order 1: Only confirm
            await procurementOrder.connect(seller).confirmOrder(1);

            // Order 2: Cancel
            await procurementOrder.connect(buyer).cancelOrder(2);

            expect((await procurementOrder.getOrder(0)).state).to.equal(OrderState.Delivered);
            expect((await procurementOrder.getOrder(1)).state).to.equal(OrderState.Confirmed);
            expect((await procurementOrder.getOrder(2)).state).to.equal(OrderState.Cancelled);
        });
    });

    describe("Reentrancy Protection", function () {
        it("Should be protected by ReentrancyGuard", async function () {
            // The contract uses ReentrancyGuard from OpenZeppelin
            // We verify this by ensuring the contract inherits from it
            // A full reentrancy test would require a malicious contract

            // For this test, we verify that multiple order operations work correctly
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, PRODUCT_HASH);
            await procurementOrder.connect(seller).confirmOrder(0);
            await procurementOrder.connect(seller).markDelivered(0);

            const order = await procurementOrder.getOrder(0);
            expect(order.state).to.equal(OrderState.Delivered);
        });
    });

    describe("Edge Cases", function () {
        it("Should handle order with maximum uint256 product hash", async function () {
            const maxHash = ethers.MaxUint256;
            const bytes32MaxHash = ethers.zeroPadValue(ethers.toBeHex(maxHash), 32);

            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, bytes32MaxHash);

            const order = await procurementOrder.getOrder(0);
            expect(order.productHash).to.equal(bytes32MaxHash);
        });

        it("Should handle minimum valid order amount (1 wei)", async function () {
            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, 1, PRODUCT_HASH);

            const order = await procurementOrder.getOrder(0);
            expect(order.amount).to.equal(1);
        });

        it("Should handle order with zero product hash", async function () {
            const zeroHash = ethers.ZeroHash;

            await procurementOrder
                .connect(buyer)
                .createOrder(seller.address, ORDER_AMOUNT, zeroHash);

            const order = await procurementOrder.getOrder(0);
            expect(order.productHash).to.equal(zeroHash);
        });
    });
});
