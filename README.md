# AgriChain Digital Procurement Platform

A blockchain-based procurement platform connecting farmers and retailers with secure escrow and product traceability features.

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Compile contracts
npm run compile

# Run tests
npm test

# Run tests with coverage
npm run coverage

# Deploy to local Hardhat network
npm run deploy:local
```

## 📦 Contracts

### AgriToken (ERC-20)

Payment token for the AgriChain ecosystem with controlled minting.

### ProcurementOrder

Core procurement contract with:

- **Escrow Logic**: Buyer deposits tokens held until delivery
- **State Management**: Created → Confirmed → Delivered (or Cancelled)
- **Payment Release**: Automatic transfer to seller on delivery confirmation
- **Access Control**: onlyOwner for sensitive operations

## 🔒 Security

- ✅ Checks-Effects-Interactions pattern
- ✅ ReentrancyGuard protection
- ✅ OpenZeppelin battle-tested contracts
- ✅ Full NatSpec documentation

## 🧪 Test Coverage

| File | Statements | Branches | Functions | Lines |
|------|------------|----------|-----------|-------|
| AgriToken.sol | 100% | 100% | 100% | 100% |
| ProcurementOrder.sol | 95.35% | 85.19% | 92.86% | 94.64% |
| **Total** | **95.92%** | **86.67%** | **94.12%** | **95.16%** |

## 📜 License

MIT
