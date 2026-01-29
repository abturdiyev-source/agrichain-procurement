import { ethers } from "hardhat";

async function main() {
    console.log("Starting AgriChain deployment...\n");

    const [deployer] = await ethers.getSigners();
    console.log("Deploying contracts with account:", deployer.address);
    console.log("Account balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH\n");

    // Deploy AgriToken
    console.log("Deploying AgriToken...");
    const AgriToken = await ethers.getContractFactory("AgriToken");
    const agriToken = await AgriToken.deploy();
    await agriToken.waitForDeployment();
    const agriTokenAddress = await agriToken.getAddress();
    console.log("✅ AgriToken deployed to:", agriTokenAddress);

    // Deploy ProcurementOrder
    console.log("\nDeploying ProcurementOrder...");
    const ProcurementOrder = await ethers.getContractFactory("ProcurementOrder");
    const procurementOrder = await ProcurementOrder.deploy(agriTokenAddress);
    await procurementOrder.waitForDeployment();
    const procurementOrderAddress = await procurementOrder.getAddress();
    console.log("✅ ProcurementOrder deployed to:", procurementOrderAddress);

    // Deployment summary
    console.log("\n" + "=".repeat(50));
    console.log("DEPLOYMENT SUMMARY");
    console.log("=".repeat(50));
    console.log("Network:", (await ethers.provider.getNetwork()).name);
    console.log("AgriToken:", agriTokenAddress);
    console.log("ProcurementOrder:", procurementOrderAddress);
    console.log("=".repeat(50));

    // Verify contracts on Etherscan (if on Sepolia)
    const network = await ethers.provider.getNetwork();
    if (network.chainId === 11155111n) {
        console.log("\n📝 To verify contracts on Etherscan, run:");
        console.log(`npx hardhat verify --network sepolia ${agriTokenAddress}`);
        console.log(`npx hardhat verify --network sepolia ${procurementOrderAddress} "${agriTokenAddress}"`);
    }
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
