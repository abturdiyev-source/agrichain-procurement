# AgriChain Test Suite - Business Logic Explanation

## Why Do We Need Tests?

Before deploying smart contracts that handle real money, we must verify:

1. **Business rules work correctly** (only seller can confirm, buyer gets refund on cancel)
2. **Edge cases are handled** (what if amount is zero? what if order doesn't exist?)
3. **Security is solid** (unauthorized users can't steal funds)

Our test suite has **63 tests** with **95%+ code coverage**.

---

## Test Structure Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                      TEST SUITE STRUCTURE                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  AgriToken.test.ts (15 tests)                                   │
│  ├── Deployment tests                                           │
│  ├── Minting tests                                              │
│  ├── Transfer tests                                             │
│  └── Ownership tests                                            │
│                                                                  │
│  ProcurementOrder.test.ts (48 tests)                            │
│  ├── Deployment tests                                           │
│  ├── Order Creation tests                                       │
│  ├── Order Confirmation tests                                   │
│  ├── Delivery & Payment tests                                   │
│  ├── Cancellation tests                                         │
│  ├── View function tests                                        │
│  ├── Multiple orders tests                                      │
│  └── Edge case tests                                            │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Part 1: AgriToken Tests

### A. Deployment Tests

**What we verify**: Contract initializes correctly

| Test | What It Checks | Expected Result |
|------|---------------|-----------------|
| Name and symbol | Token identity | "AgriToken", "AGRI" |
| Decimals | Precision setting | 18 decimal places |
| Owner | Who controls minting | Deployer's address |
| Initial supply | Starting balance | Zero (no pre-minted tokens) |

### B. Minting Tests

**What we verify**: Only authorized minting works

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Owner mints | Platform creates tokens | ✅ Success, balance increases |
| Non-owner mints | Random user tries to mint | ❌ Rejected with error |
| Mint to zero address | Invalid recipient | ❌ Rejected with error |
| Mint zero amount | Invalid amount | ❌ Rejected with error |

**Business meaning**: Only AgriChain can create new tokens, preventing counterfeit currency.

### C. Transfer Tests

**What we verify**: Standard payment functionality

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Direct transfer | User sends tokens | ✅ Balances update correctly |
| Approve + transferFrom | Delegated spending | ✅ Works with allowance |
| Insufficient balance | Overdraft attempt | ❌ Rejected |

### D. Ownership Tests

**What we verify**: Platform control can be transferred

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Transfer ownership | Change admin | ✅ New owner can mint |
| Old owner blocked | Former admin tries to mint | ❌ Rejected |

---

## Part 2: ProcurementOrder Tests

### A. Deployment Tests

**What we verify**: Contract initializes with correct settings

| Test | What It Checks | Expected Result |
|------|---------------|-----------------|
| Payment token | Contract knows which token to use | AgriToken address |
| Owner | Platform admin | Deployer's address |
| Order count | Initial state | Zero orders |
| Zero address token | Invalid token | ❌ Rejected |

### B. Order Creation Tests

**What we verify**: Buyers can create orders correctly

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Create order | Normal flow | ✅ Order recorded, tokens moved to escrow |
| Event emitted | Audit trail | ✅ OrderCreated event fired |
| Escrow transfer | Token movement | ✅ Buyer balance ↓, Contract balance ↑ |
| Order tracking | History | ✅ Order appears in buyer/seller lists |
| Zero seller | Invalid recipient | ❌ Rejected |
| Zero amount | Invalid order | ❌ Rejected |
| Self-order | Buyer = Seller | ❌ Rejected (prevents fraud) |
| Insufficient balance | Can't afford order | ❌ Rejected |

**Data flow verification**:

```
Before: Buyer has 10,000 tokens, Contract has 0
Action: Create order for 100 tokens
After:  Buyer has 9,900 tokens, Contract has 100 ✓
```

### C. Order Confirmation Tests

**What we verify**: Only seller can confirm, only once

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Seller confirms | Normal flow | ✅ State → CONFIRMED |
| Buyer tries | Unauthorized | ❌ Rejected (NotSeller error) |
| Random user tries | Unauthorized | ❌ Rejected |
| Non-existent order | Invalid ID | ❌ Rejected (OrderNotFound) |
| Double confirm | Already confirmed | ❌ Rejected (InvalidOrderState) |

**State change verification**:

```
Before: order.state = CREATED
Action: Seller calls confirmOrder(0)
After:  order.state = CONFIRMED ✓
```

### D. Delivery & Payment Tests

**What we verify**: Payment releases correctly upon delivery

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Mark delivered | Normal flow | ✅ Payment sent to seller |
| State change | Status update | ✅ State → DELIVERED |
| Escrow emptied | Contract balance | ✅ Contract: 100 → 0 |
| Non-seller tries | Unauthorized | ❌ Rejected |
| Not confirmed yet | Wrong state | ❌ Rejected |
| Double delivery | Already delivered | ❌ Rejected |

**Money flow verification**:

```
Before: Seller has 0 tokens, Contract has 100
Action: Seller calls markDelivered(0)
After:  Seller has 100 tokens, Contract has 0 ✓
```

### E. Cancellation Tests

**What we verify**: Refunds work correctly

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| Buyer cancels (Created) | Normal refund | ✅ Buyer gets tokens back |
| Owner cancels (Created) | Admin override | ✅ Buyer gets refund |
| Owner cancels (Confirmed) | Admin override | ✅ Buyer gets refund |
| Buyer cancels (Confirmed) | Too late | ❌ Rejected |
| Seller cancels | Not authorized | ❌ Rejected |
| Cancel delivered order | Final state | ❌ Rejected |
| Double cancel | Already cancelled | ❌ Rejected |

**Refund verification**:

```
Before: Buyer has 9,900 tokens (100 in escrow)
Action: Buyer calls cancelOrder(0)
After:  Buyer has 10,000 tokens (refunded) ✓
```

### F. View Function Tests

**What we verify**: Reading data works correctly

| Test | What It Returns | Expected |
|------|-----------------|----------|
| getOrderStateString(0) | Human-readable state | "Created"/"Confirmed"/etc. |
| getBuyerOrders(address) | Buyer's order list | Array of order IDs |
| getSellerOrders(address) | Seller's order list | Array of order IDs |
| getOrder(999) | Non-existent order | ❌ Error (OrderNotFound) |

### G. Multiple Orders Tests

**What we verify**: System handles scale correctly

| Test | Scenario | Expected Result |
|------|----------|-----------------|
| 3 orders created | Bulk creation | ✅ All tracked correctly |
| Different states | Order 0: Delivered, Order 1: Confirmed, Order 2: Cancelled | ✅ Each maintains own state |

### H. Edge Cases & Security Tests

**What we verify**: Unusual inputs handled safely

| Test | Edge Case | Expected Result |
|------|-----------|-----------------|
| Maximum hash | Largest possible product hash | ✅ Works |
| Minimum amount | 1 wei (smallest unit) | ✅ Works |
| Zero hash | Empty product reference | ✅ Works |
| Reentrancy | Attack simulation | ✅ Protected by ReentrancyGuard |

---

## How Tests Are Structured (Code Pattern)

Each test follows this pattern:

```
1. ARRANGE  → Set up initial conditions
2. ACT      → Perform the action being tested
3. ASSERT   → Verify the expected outcome
```

Example - Testing order creation:

```
ARRANGE:
  - Deploy contracts
  - Mint tokens to buyer
  - Approve spending

ACT:
  - Buyer creates order for 100 tokens

ASSERT:
  - Order exists with correct details ✓
  - Buyer balance decreased by 100 ✓
  - Contract balance increased by 100 ✓
  - OrderCreated event was emitted ✓
```

---

## Test Coverage Report

| File | Statements | Branches | Functions | Lines |
|------|------------|----------|-----------|-------|
| AgriToken.sol | 100% | 100% | 100% | 100% |
| ProcurementOrder.sol | 95.35% | 85.19% | 92.86% | 94.64% |
| **Total** | **95.92%** | **86.67%** | **94.12%** | **95.16%** |

**What does coverage mean?**

- **Statements**: 95.92% of all code lines were executed during tests
- **Branches**: 86.67% of all if/else decisions were tested both ways
- **Functions**: 94.12% of all functions were called at least once
- **Lines**: 95.16% of all lines were covered

---

## Key Business Rules Verified by Tests

| Business Rule | Test That Verifies It |
|---------------|----------------------|
| Only platform can mint tokens | "Should reject minting by non-owner" |
| Buyer funds are protected in escrow | "Should transfer tokens to escrow" |
| Only seller can confirm orders | "Should reject confirmation by non-seller" |
| Payment auto-releases on delivery | "Should release payment to seller on delivery" |
| Buyer can cancel before confirmation | "Should allow buyer to cancel order in Created state" |
| No double-spending | "Should reject double delivery" |
| Buyer can't cancel after confirmation | "Should reject buyer cancellation after confirmation" |

---

## Conclusion: What the Tests Guarantee

✅ **Business Logic Works**: Orders flow correctly through all states  
✅ **Access Control Works**: Only authorized users can perform actions  
✅ **Money is Safe**: Escrow protects both buyer and seller  
✅ **Edge Cases Handled**: Invalid inputs are rejected gracefully  
✅ **Events Work**: Audit trail is created for compliance  
