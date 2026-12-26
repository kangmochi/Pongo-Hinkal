# Pongo — Blueprint & Hackathon Goals

> [!IMPORTANT]
> **Target Track:** BNB Privacy Hackathon — **Hinkal (Private Transactions on BNB Chain)**
> **Track Pool:** \$2,500 USD | **Submission Deadline:** 15 January 2027, 23:59 UTC (16 Jan 2027, 06:59 WIB)
> **Target Finish & Submit:** **14 January 2027** (H-1 buffer)

---

## 1. Identity & Product Positioning

**Pongo** is a *Confidential Web3 Bug Bounty & Security Payout* platform on **BNB Smart Chain Mainnet (`chainId: 56`)** powered by **Hinkal**.

Pongo adopts the industry-standard workflow that Web3 protocols and white-hat researchers already know (Immunefi, Hats Finance, HackenProof, Remedy) while closing its biggest financial-privacy gap:

| Aspect | Conventional Bug Bounty Platform | **Pongo (Powered by Hinkal)** |
| :--- | :--- | :--- |
| **Bounty Pool Funds** | Vault/multisig balances are publicly visible on-chain | Held in the project's **Hinkal Private Balance** |
| **Wallet Linkage** | A transfer from multisig straight to the researcher's wallet is linked on BscScan | Broken via **`private_send`** (private routing) or **`private_transfer` / `depositForOther`** |
| **Split Payout (Finder + Triager)** | Amounts and recipients leak publicly | Paid together via a **`Private Send batch`** without exposing per-recipient amounts |
| **Tax & Audit Evidence** | Must expose the public wallet address (entire financial history visible) | Share a **Viewing Key (read-only)** for *selective disclosure* |

---

## 2. Goals & Winning Criteria (KPIs)

To stand out on Hinkal's 4 judge criteria (*Real-world usefulness, End-to-end BNB Mainnet integration, Privacy design + limits, Usability*), Pongo locks **4 Main Goals**:

1. **Goal 1 — Real Execution on BNB Smart Chain Mainnet (`chainId: 56`)**
   * Prove at least **1 real end-to-end flow** (not a simulation) on BNB Mainnet with a small test amount (\$1–\$5 USDT/BNB):
     * Top-up/Shield into the project's *Private Balance*.
     * Payout via **Mode A (`private_send` batch/single)** to public addresses + live `scheduleId` polling, **and/or** **Mode B (`private_transfer` / `depositForOther`)** into the researcher's *Private Balance*.
     * Limited activity verification through a **Viewing Key**.
2. **Goal 2 — Industry-grade UX understandable within 10 seconds**
   * 2–3 *showcase bounty listings* so the directory feels alive, a standard severity matrix (`Critical`, `High`, `Medium`, `Low`), real triage statuses (`Submitted → Triaging → Confirmed (Embargoed) → Ready for Payout → Paid`), plus **Multi-Recipient Split** (Finder + Co-Finder/Triager).
3. **Goal 3 — Honest Privacy Design & Limits (*Zero Misclaim*)**
   * A **Privacy & Threat Model** panel right in the UI & README detailing what is cryptographically protected and what the *limits* are.
4. **Goal 4 — All 4 HackQuest Deliverables before H-1**
   * Public GitHub Repository (clean code + complete docs).
   * Live App Website (judges can open and try it).
   * Pitch & Demo Video (2–3 minutes, showing real BNB Mainnet transactions).
   * X (Twitter) Launch Post.

---

## 3. Final System Architecture

```mermaid
flowchart TD
    subgraph UI["1. Frontend (Next.js App Router + Tailwind + wagmi/viem)"]
        A["/ Explore Bounties (Listing + Create Program)"]
        B["/programs/[id] (Scope, Severity Matrix, Submit Report)"]
        C["/dashboard (Private Balance, Triage, Embargo Queue, Payout)"]
        D["/audit (Read-Only Viewing Key Verifier)"]
    end

    subgraph APP["2. App Layer & Backend (Next.js API + Prisma DB)"]
        E["Database: programs, reports, payouts, approval_logs"]
        F["App-Layer Embargo Engine (releaseAt + Role Gate)"]
        G["Hinkal Adapter (SDK Primary + Optional WaaS X-Stamp)"]
    end

    subgraph CHAIN["3. Privacy & Blockchain Layer (Hinkal + BNB Mainnet)"]
        H["Shield / Top-Up into the Project Private Balance"]
        I["Mode A: private_send batch/single + scheduleId Polling"]
        J["Mode B: private_transfer / depositForOther (raw recipientInfo)"]
        K["Viewing Key Selective Disclosure"]
    end

    A --> E
    B --> E
    C --> F
    F --> G
    D --> G
    G --> H
    G --> I
    G --> J
    G --> K
```

---

## 4. Hinkal Feature Mapping (verified against the docs)

| Hinkal Feature | Specific Role in **Pongo** | Critical Technical Note |
| :--- | :--- | :--- |
| **Private Balance** (`deposit` / shield & unshield) | Holds the project organization's bounty cash | The *"Bounty Pool"* is app-layer budget bookkeeping; there is no separate vault object in Hinkal |
| **Private Send Batch** (`private_send`) | **Payout Mode A:** pay one or many recipients (Finder + Triager) to public BNB addresses with *private routing* | Recipients do not need a Hinkal account; funds land at the recipient's public address |
| **Private Transfer** (`private_transfer`) | **Payout Mode B1:** direct *private → private* transfer into the researcher's Hinkal private balance | Recipient must be a registered Hinkal user |
| **depositForOther** | **Payout Mode B2:** shield *public → private balance* owned by the researcher | Must forward the `recipientInfo` string (from `getRecipientInfo()`) raw, without trimming/re-checksumming |
| **Scheduled Send** (`txCompletionTime` + `scheduleId`) | Optional *completion deadline* for the relayer + live status tracker (`getSendStatus(scheduleId)`) | `txCompletionTime` is the relayer's completion deadline, **not** an embargo. Embargo (`releaseAt`) is handled at the app layer |
| **Viewing Key** | *Read-only* `/audit` page for protocol accountants & researcher taxes | Separate from the *spending key* (read-only, cannot spend funds) |
| **WaaS (Optional)** | Org management, Roles (Security Lead vs Finance), Policy via enclave (`X-Stamp` Ed25519) | The core is built modularly on the **Hinkal SDK** first so it is not blocked by enterprise *onboarding* |

---

## 5. Privacy Design & Trust Limits

> [!NOTE]
> This section is shown directly in the Pongo UI (the **Privacy Model** tab) and in `README.md` to answer Hinkal's scoring rubric transparently.

* **Protected:**
  1. The on-chain *sender-recipient graph* between the protocol treasury wallet and the *white-hat researcher* wallet.
  2. The protocol's operating bounty balance and per-researcher split amounts within a batch.
  3. The recipient's final balance if the researcher chooses **Payout Mode B** (`private_transfer` / `depositForOther`).
* **Honest Limits:**
  1. **Embargo (`releaseAt`)** is an *app-layer queue + role approval gate* (not a *trustless smart-contract timelock*).
  2. **`txCompletionTime`** sets the relayer's target completion time, not a post-date claim lock.
  3. In **Payout Mode A (`private_send`)**, funds land at a public BNB address — the Pongo UI warns researchers to use a *fresh address*.
  4. The initial *top-up/shield* activity is still recorded on-chain when it happens, so protocols should pre-fund their *private balance* before an incident occurs.

---

## 6. MVP Sitemap & Concise Database Schema

### Main Pages (4 Routes + 1 Info Panel)
1. **`/` — Explore Bounties:** list of active bug bounty programs (with 2–3 *showcase listings*), severity/status filters, and a **Create Bounty Program** button.
2. **`/programs/[id]` — Program Detail & Submit:** contract scope, reward table per severity (`Critical / High / Medium / Low`), and a bug report submission form + payout destination choice (*Fresh Public BNB Address* or *Hinkal `recipientInfo`*).
3. **`/dashboard` — Protocol Console:**
   * *Private Balance Card* (private balance + Shield/Top-up button).
   * *Triage & Embargo Queue* (change report status, set `releaseAt`, see the embargo countdown).
   * *Payout Executor & Live Tracker* (pick 1 or many recipients, choose Mode A/B, optional `txCompletionTime`, poll `scheduleId` status).
4. **`/audit` — Selective Disclosure Verifier:** input a Viewing Key to view a legitimate summary of transactions (*read-only*).

### Core Database Tables (Prisma + SQLite/PostgreSQL)
* `programs`: `id`, `name`, `slug`, `ownerWallet`, `scopeJson`, `rewardTiersJson`, `allocatedBudget`, `status`, `createdAt`
* `reports`: `id`, `programId`, `title`, `severity`, `pocSummary`, `payoutMode` (`PUBLIC_ROUTING` | `SHIELDED_BALANCE`), `recipientAddress`, `recipientInfoRaw`, `status` (`SUBMITTED` | `TRIAGING` | `EMBARGOED` | `READY` | `PAID` | `REJECTED`), `releaseAt`, `createdAt`
* `payouts`: `id`, `programId`, `reportIdsJson`, `recipientsJson`, `totalAmount`, `tokenAddress`, `mode` (`PRIVATE_SEND_BATCH` | `PRIVATE_TRANSFER` | `DEPOSIT_FOR_OTHER`), `txCompletionTime`, `scheduleId`, `txHash`, `status`, `createdAt`
* `approval_logs`: `id`, `entityId`, `actorRole` (`SECURITY_LEAD` | `FINANCE`), `action`, `timestamp`

---

## 7. Six-Stage Execution Plan & Agent Roles (27 Dec 2026 – 14 Jan 2027)

> [!TIP]
> **Technical Decision:** Pongo **does not create a custom smart contract to hold funds** — all private transactions run directly through Hinkal's official smart contracts on BNB Mainnet (`chainId: 56`).

| Stage | Work Focus | PIC / Agent | Measurable Output |
| :---: | :--- | :---: | :--- |
| **1** | **Hinkal Research & POC Integration** *(instead of a smart contract)* — verify the SDK/WaaS on BNB Mainnet (`Private Balance`, `private_send`, `private_transfer` / `depositForOther`, `scheduleId`, `Viewing Key`) | **Hermes** | Working POC verified on BNB Mainnet |
| **2** | **Backend & Web Logic Coding** — database (`programs`, `reports`, `payouts`, `approval_logs`), triage API, app-layer embargo (`releaseAt`), and the Hinkal Adapter | **Hermes** | API & business logic ready to wire into the frontend |
| **3** | **Logic-to-UI/UX Integration** — the 4 main pages (`/`, `/programs/[id]`, `/dashboard`, `/audit`) + *Privacy Model & Limits* panel + wallet connect | **Hermes** | End-to-end app running smoothly in the browser |
| **4** | **Web & Privacy Flow Audit** — security review (auth/role, input validation, `recipientInfo`/key safety, accuracy of privacy claims & limits) | **Mistral** | Clean audit report & all critical findings fixed |
| **5** | **Live Testing on BNB Mainnet** — real transactions with small amounts (\$1–\$5), poll `scheduleId` to `completed`, verify the Viewing Key | **Team / Final QA** | BNB Mainnet tx hash evidence & verified screenshots |
| **6** | **GitHub Bundle & Demo Video Production** — tidy repo & `README.md` (including Privacy Design & Limits), deploy the live web, produce a 2–3 minute pitch/demo video, write the X post, submit to HackQuest (target **14 Jan 2027**) | **Antigravity** | All 4 mandatory HackQuest links complete & judge-ready |


---

*Note: this file is an English translation of the original Indonesian blueprint written by Nes; structure and substance are unchanged. The original also listed the database fields `approval_logs.actorRole` values etc. — kept verbatim above.*
