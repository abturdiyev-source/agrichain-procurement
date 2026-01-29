import { expect } from "chai";
import { ethers } from "hardhat";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { AgriToken } from "../typechain-types";

describe("AgriToken", function () {
    let agriToken: AgriToken;
    let owner: HardhatEthersSigner;
    let user1: HardhatEthersSigner;
    let user2: HardhatEthersSigner;

    const INITIAL_SUPPLY = ethers.parseEther("1000000");

    beforeEach(async function () {
        [owner, user1, user2] = await ethers.getSigners();

        const AgriTokenFactory = await ethers.getContractFactory("AgriToken");
        agriToken = await AgriTokenFactory.deploy();
        await agriToken.waitForDeployment();
    });

    describe("Deployment", function () {
        it("Should set the correct name and symbol", async function () {
            expect(await agriToken.name()).to.equal("AgriToken");
            expect(await agriToken.symbol()).to.equal("AGRI");
        });

        it("Should set the correct decimals", async function () {
            expect(await agriToken.decimals()).to.equal(18);
        });

        it("Should set the deployer as owner", async function () {
            expect(await agriToken.owner()).to.equal(owner.address);
        });

        it("Should have zero initial supply", async function () {
            expect(await agriToken.totalSupply()).to.equal(0);
        });
    });

    describe("Minting", function () {
        it("Should allow owner to mint tokens", async function () {
            const mintAmount = ethers.parseEther("1000");

            await expect(agriToken.mint(user1.address, mintAmount))
                .to.emit(agriToken, "TokensMinted")
                .withArgs(user1.address, mintAmount);

            expect(await agriToken.balanceOf(user1.address)).to.equal(mintAmount);
            expect(await agriToken.totalSupply()).to.equal(mintAmount);
        });

        it("Should reject minting by non-owner", async function () {
            const mintAmount = ethers.parseEther("1000");

            await expect(
                agriToken.connect(user1).mint(user2.address, mintAmount)
            ).to.be.revertedWithCustomError(agriToken, "OwnableUnauthorizedAccount");
        });

        it("Should reject minting to zero address", async function () {
            const mintAmount = ethers.parseEther("1000");

            await expect(
                agriToken.mint(ethers.ZeroAddress, mintAmount)
            ).to.be.revertedWith("AgriToken: cannot mint to zero address");
        });

        it("Should reject minting zero amount", async function () {
            await expect(
                agriToken.mint(user1.address, 0)
            ).to.be.revertedWith("AgriToken: amount must be greater than zero");
        });

        it("Should return true on successful mint", async function () {
            const mintAmount = ethers.parseEther("1000");

            // Call the function statically to get return value
            const result = await agriToken.mint.staticCall(user1.address, mintAmount);
            expect(result).to.be.true;
        });
    });

    describe("ERC-20 Standard Functions", function () {
        beforeEach(async function () {
            // Mint tokens for testing
            await agriToken.mint(user1.address, ethers.parseEther("1000"));
        });

        it("Should transfer tokens between accounts", async function () {
            const transferAmount = ethers.parseEther("100");

            await expect(
                agriToken.connect(user1).transfer(user2.address, transferAmount)
            )
                .to.emit(agriToken, "Transfer")
                .withArgs(user1.address, user2.address, transferAmount);

            expect(await agriToken.balanceOf(user2.address)).to.equal(transferAmount);
            expect(await agriToken.balanceOf(user1.address)).to.equal(
                ethers.parseEther("900")
            );
        });

        it("Should approve and transferFrom", async function () {
            const approveAmount = ethers.parseEther("200");
            const transferAmount = ethers.parseEther("100");

            await agriToken.connect(user1).approve(user2.address, approveAmount);
            expect(await agriToken.allowance(user1.address, user2.address)).to.equal(
                approveAmount
            );

            await expect(
                agriToken
                    .connect(user2)
                    .transferFrom(user1.address, user2.address, transferAmount)
            )
                .to.emit(agriToken, "Transfer")
                .withArgs(user1.address, user2.address, transferAmount);

            expect(await agriToken.allowance(user1.address, user2.address)).to.equal(
                ethers.parseEther("100")
            );
        });

        it("Should fail transfer with insufficient balance", async function () {
            const transferAmount = ethers.parseEther("2000");

            await expect(
                agriToken.connect(user1).transfer(user2.address, transferAmount)
            ).to.be.revertedWithCustomError(agriToken, "ERC20InsufficientBalance");
        });
    });

    describe("Ownership", function () {
        it("Should allow owner to transfer ownership", async function () {
            await agriToken.transferOwnership(user1.address);
            expect(await agriToken.owner()).to.equal(user1.address);
        });

        it("Should allow new owner to mint after ownership transfer", async function () {
            await agriToken.transferOwnership(user1.address);

            const mintAmount = ethers.parseEther("500");
            await agriToken.connect(user1).mint(user2.address, mintAmount);

            expect(await agriToken.balanceOf(user2.address)).to.equal(mintAmount);
        });

        it("Should prevent old owner from minting after ownership transfer", async function () {
            await agriToken.transferOwnership(user1.address);

            await expect(
                agriToken.mint(user2.address, ethers.parseEther("100"))
            ).to.be.revertedWithCustomError(agriToken, "OwnableUnauthorizedAccount");
        });
    });
});
