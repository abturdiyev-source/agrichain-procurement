# AgriChain Smart Contracts - Business Logic Explanation

## Overview: What Problem Do These Contracts Solve?

AgriChain is a **digital procurement platform** connecting farmers (sellers) and retailers (buyers) in Manchester's food supply chain. The blockchain contracts solve three critical problems:

1. **Trust**: Buyers don't want to pay before receiving goods; sellers don't want to ship without payment guarantee
2. **Transparency**: All parties need visibility into order status
3. **Automation**: Payment release should happen automatically upon delivery confirmation

---

## Contract 1: AgriToken.sol (The Payment Token)

### Business Purpose

AgriToken is the **digital currency** used for all transactions on the platform. Think of it like loyalty points or a digital voucher system, but on the blockchain.

### How It Works

```
┌─────────────────────────────────────────────────────────┐
│                    AgriToken System                      │
├─────────────────────────────────────────────────────────┤
│  Platform Owner (AgriChain)                              │
│       │                                                  │
│       ▼                                                  │
│  [MINT TOKENS] ──► Buyer receives tokens                 │
│       │                                                  │
│       ▼                                                  │
│  Buyer uses tokens to create orders                      │
│       │                                                  │
│       ▼                                                  │
│  Seller receives tokens upon delivery                    │
└─────────────────────────────────────────────────────────┘
```

### Key Business Rules

| Rule | Explanation |
|------|-------------|
| **Only Owner Can Mint** | AgriChain controls the money supply - prevents inflation and fraud |
| **Tokens Are Transferable** | Users can send tokens to each other freely |
| **18 Decimal Places** | Allows micro-transactions (like £0.01 but even smaller) |

### Data Stored On-Chain

| Data | Purpose | GDPR Compliant? |
|------|---------|-----------------|
| Wallet balances | Track who owns how many tokens | ✅ Yes (anonymous addresses) |
| Transfer history | Audit trail | ✅ Yes (no personal names) |
| Total supply | Transparency | ✅ Yes |

---

## Contract 2: ProcurementOrder.sol (The Business Engine)

### Business Purpose

This is the **core of the system** - it manages the entire order lifecycle from creation to payment, using an **escrow mechanism** to protect both parties.

### The Escrow Concept (Simple Explanation)

```
Traditional Transaction (Risky):
  Buyer ───[money]───► Seller ───[goods]───► Buyer
  Problem: Who goes first? Someone might cheat.

Escrow Transaction (Safe):
  Buyer ───[money]───► ESCROW (held by smart contract)
  Seller ───[goods]───► Buyer
  ESCROW ───[money]───► Seller (only after delivery confirmed)
```

### Order Lifecycle (State Machine)

Every order goes through exactly **4 possible states**:

```
                    ┌──────────────┐
                    │   CREATED    │ ◄── Buyer deposits tokens
                    └──────┬───────┘
                           │
              ┌────────────┼────────────┐
              │ Seller     │            │ Buyer or
              │ confirms   │            │ Owner cancels
              ▼            │            ▼
       ┌──────────────┐    │    ┌──────────────┐
       │  CONFIRMED   │    │    │  CANCELLED   │
       └──────┬───────┘    │    └──────────────┘
              │            │           ▲
              │ Seller     │           │ Owner can
              │ delivers   │           │ cancel here too
              ▼            │           │
       ┌──────────────┐    │           │
       │  DELIVERED   │────┴───────────┘
       └──────────────┘
              │
              ▼
       [Payment released to seller automatically]
```

### Step-by-Step Process Flow

#### Step 1: Order Creation

**Who acts**: Buyer  
**What happens**:

1. Buyer specifies: seller address, token amount, product hash
2. Tokens are **transferred from buyer to contract** (escrow)
3. Order is recorded with state = CREATED

**Data changes**:

```
Buyer's token balance:  1000 → 900 (reduced by order amount)
Contract's balance:     0 → 100 (now holds escrow)
Order record created:   {id: 0, buyer: 0x..., seller: 0x..., amount: 100, state: CREATED}
```

#### Step 2: Order Confirmation

**Who acts**: Seller (only)  
**What happens**:

1. Seller reviews the order details
2. Seller calls `confirmOrder()` to accept
3. State changes to CONFIRMED

**Data changes**:

```
Order state:  CREATED → CONFIRMED
Updated timestamp recorded
```

**Business meaning**: Seller commits to fulfilling the order

#### Step 3: Delivery Confirmation

**Who acts**: Seller (only)  
**What happens**:

1. Seller ships goods (off-chain, in real world)
2. Seller calls `markDelivered()`
3. **Smart contract automatically transfers tokens to seller**
4. State changes to DELIVERED

**Data changes**:

```
Order state:           CONFIRMED → DELIVERED
Contract's balance:    100 → 0
Seller's token balance: 0 → 100 (payment received!)
```

**Business meaning**: Payment is released, transaction complete

#### Alternative: Cancellation

**Who can act**: Buyer (if CREATED) or Platform Owner (if CREATED or CONFIRMED)  
**What happens**:

1. Order is cancelled
2. **Tokens returned to buyer** (refund)
3. State changes to CANCELLED

**Data changes**:

```
Order state:           CREATED/CONFIRMED → CANCELLED
Contract's balance:    100 → 0
Buyer's token balance: 900 → 1000 (refund received)
```

---

### Access Control Matrix

| Action | Buyer | Seller | Platform Owner |
|--------|-------|--------|----------------|
| Create Order | ✅ | ❌ | ❌ |
| Confirm Order | ❌ | ✅ | ❌ |
| Mark Delivered | ❌ | ✅ | ❌ |
| Cancel (Created) | ✅ | ❌ | ✅ |
| Cancel (Confirmed) | ❌ | ❌ | ✅ |
| Cancel (Delivered) | ❌ | ❌ | ❌ |

---

### Security Features Explained

| Security Feature | Business Purpose |
|------------------|------------------|
| **Checks-Effects-Interactions** | Prevents hackers from draining funds by calling functions repeatedly |
| **ReentrancyGuard** | Extra protection layer against fund theft |
| **State Validation** | Ensures orders follow correct sequence (can't deliver before confirming) |
| **Custom Errors** | Clear error messages, lower gas costs |

---

### Product Traceability (GDPR Compliance)

The contract stores a `productHash` for each order:

```
productHash = keccak256("organic-apples-batch-001-manchester-farm-xyz")
```

**Why a hash?**

- ✅ Provides traceability (can verify product origin)
- ✅ GDPR compliant (no personal data on public blockchain)
- ✅ Efficient storage (fixed 32 bytes regardless of data size)

The actual product details (farm name, farmer contact, etc.) are stored **off-chain** in a private database.

---

## Events (Audit Trail)

Every important action emits an **event** that is permanently recorded:

| Event | When Emitted | Data Included |
|-------|--------------|---------------|
| `OrderCreated` | New order placed | Order ID, buyer, seller, amount, product hash |
| `OrderConfirmed` | Seller accepts | Order ID, seller address |
| `OrderDelivered` | Delivery confirmed | Order ID, seller, payment amount |
| `OrderCancelled` | Order cancelled | Order ID, who cancelled, refund amount |

**Business use**: These events can be monitored by external systems for notifications, analytics, and compliance reporting.

---

## Summary: Money Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                     COMPLETE MONEY FLOW                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│   AgriChain Platform                                             │
│        │                                                         │
│        │ [1] Mints 1000 AGRI tokens                              │
│        ▼                                                         │
│   ┌─────────┐                                                    │
│   │  BUYER  │ Balance: 1000 AGRI                                 │
│   └────┬────┘                                                    │
│        │                                                         │
│        │ [2] Creates order for 100 AGRI                          │
│        ▼                                                         │
│   ┌──────────────────┐                                           │
│   │  SMART CONTRACT  │ Holds: 100 AGRI (escrow)                  │
│   │  (ProcurementOrder)                                          │
│   └────────┬─────────┘                                           │
│            │                                                     │
│            │ [3] Seller confirms                                 │
│            │ [4] Seller delivers                                 │
│            ▼                                                     │
│   ┌─────────┐                                                    │
│   │ SELLER  │ Balance: 100 AGRI (payment received!)              │
│   └─────────┘                                                    │
│                                                                  │
│   Final balances:                                                │
│   - Buyer: 900 AGRI                                              │
│   - Seller: 100 AGRI                                             │
│   - Contract: 0 AGRI                                             │
└─────────────────────────────────────────────────────────────────┘
```
