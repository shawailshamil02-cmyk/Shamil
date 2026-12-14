# Zanzibar Online Market (ZOM) Security Specification

## 1. Data Invariants
1. A user cannot self-assign `role: "admin"` or `status: "approved"` upon registration; `users/{userId}` creates must set `role: "customer"` or `role: "merchant"` with `status: "pending"` (for merchants) or `"active"` (for customers).
2. A merchant cannot create a product (`products/{productId}`) or video (`videos/{videoId}`) unless the referenced merchant document exists, belongs to `request.auth.uid`, and has `status == "approved"`.
3. Private PII (`users/{userId}/private/info`), merchant KYC (`merchant_kyc/{merchantId}`), and merchant profit margins (`merchant_profits/{productId}`) are strictly readable and writable only by the owner (`request.auth.uid`) or Admin.
4. Orders (`orders/{orderId}`) are readable only by `customerId`, `merchantOwnerId`, or Admin; payment confirmation (`paid_confirmed`) and delivery ETA can only be updated by `merchantOwnerId` or Admin; delivery receipt confirmation (`delivered`) can only be updated by `customerId` (after payment is confirmed) or Admin.
5. Merchants-only chat room (`/chats/{roomId}/messages/{messageId}` where room `type == "merchants_only"`) blocks customers from reading or writing messages.
6. Only Admin can start, update, or end `live_sessions/{sessionId}`.
7. Every document ID path variable must satisfy `^[a-zA-Z0-9_\-]+$` (`<= 128` chars) and all timestamps (`createdAt`, `updatedAt`) must equal `request.time`.

## 2. Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. **Privilege Escalation**: Unprivileged customer creates `/users/{uid}` with `role: "admin"`.
2. **Self-Approval**: Unapproved merchant creates `/merchants/{id}` with `status: "approved"`.
3. **Unverified Email**: Unverified Firebase token (`email_verified: false`) writes `/orders/{id}`.
4. **Shadow Field Injection**: Merchant updates `/products/{id}` including `{ "adminFeatured": true }`.
5. **Owner Spoofing**: Attacker creates `/products/{id}` with `ownerId: "victim_uid"`.
6. **PII Scraping**: Customer reads `/merchant_kyc/{merchantId}` belonging to another merchant.
7. **Profit Leak**: Customer reads `/merchant_profits/{productId}` to inspect merchant margin.
8. **Customer Order Tampering**: Customer updates `/orders/{id}` to `paymentStatus: "paid_confirmed"`.
9. **Terminal State Bypass**: Merchant updates an order already in `deliveryStatus: "delivered"`.
10. **Merchants Group Intrusion**: Customer reads or posts into a `merchants_only` chat room.
11. **Unauthorized Live Stream**: Merchant or customer creates `/live_sessions/live_1`.
12. **Resource Poisoning / ID Injection**: Attacker writes a 1.5KB string into `productId` or `text > 2000` chars.
