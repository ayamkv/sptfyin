# Archived monetization proposal

Owner: @ayamkv
Last updated: 2026-12-19
Audience: product, engineering
Status: archived

> The [current roadmap](../product/roadmap.md) supersedes this proposal. sptfy.in is free and monetization is undecided. The pricing, limits, billing rules and rollout steps below record earlier ideas only.

## Historical proposal

## Executive Summary

sptfy.in will transition from a completely free service to a **freemium model** with three tiers: Guest (anonymous), Free (account-based), and Pro (paid subscription). This roadmap outlines feature differentiation, pricing strategy, technical implementation, and phased rollout.

**Target Market:**

- **Free Users**: Hobbyists, casual Spotify users, indie musicians
- **Pro Users**: Playlist curators, digital marketers, musicians/artists, content creators

---

## Tier Structure

### 1. Guest Plan (Anonymous - No Account)

**Positioning**: Entry-level, highly limited to encourage account creation

| Feature               | Limitation                                       |
| --------------------- | ------------------------------------------------ |
| **Dashboard Access**  | ❌ No access                                     |
| **Link Creation**     | ✅ Unlimited with strict rate limiting           |
| **Bulk Operations**   | ❌ No bulk add, delete, or CSV                   |
| **Analytics**         | ⚠️ Logs only 5 clicks total per link, basic view |
| **Branded Subdomain** | ✅ Available (`*.sptfy.in`)                      |
| **Public Profile**    | ❌ Not available                                 |
| **API Access**        | ❌ Not available                                 |

**Rate Limits:**

- 5 links per hour per IP
- 20 links per day per IP

---

### 2. Free Plan (Account Required)

**Positioning**: Core functionality for engaged users, gateway to Pro

| Feature               | Limitation                                            |
| --------------------- | ----------------------------------------------------- |
| **Dashboard Access**  | ✅ Full access                                        |
| **Link Count**        | ✅ Unlimited (relaxed rate limits)                    |
| **Bulk Add**          | ✅ Up to 3 links per operation                        |
| **Bulk Delete**       | ✅ Up to 5 links per operation                        |
| **CSV Import/Export** | ❌ Not available                                      |
| **Analytics**         | ✅ Basic analytics (views, referrers, 30-day history) |
| **Branded Subdomain** | ✅ Available (e.g., `artist.sptfy.in/your-link`)      |
| **Public Profile**    | ✅ Available with watermark                           |
| **API Access**        | ❌ Not available                                      |

**Rate Limits:**

- 30 links per hour
- 100 links per day

**Watermarked Features:**

- Public profile shows "Created with sptfy.in Free" badge
- QR codes include small watermark

---

### 3. Pro Plan (Paid Subscription)

**Pricing:**

- **Monthly**: $5 USD/month
- **Annual - Early Supporter**: $10 USD/year (83% savings, ~$0.83/month) - Limited time offer
- **Annual - Regular**: $15 USD/year (75% savings, ~$1.25/month)

> **Note:** Early Supporter pricing is available for the first 100 paid Polar subscribers or until public launch, whichever comes first. Manual Pro grants do not count toward this limit. Early Supporter subscribers keep the $10/year price while their subscription stays active; canceling loses the grandfathered price.

**Positioning**: Power users, professionals, marketers

| Feature               | Details                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| **Dashboard Access**  | ✅ Full access with priority loading                                                           |
| **Link Count**        | ✅ Unlimited (highest rate limits)                                                             |
| **Bulk Add**          | ✅ Up to 50 links per operation                                                                |
| **Bulk Delete**       | ✅ Up to 50 links per operation                                                                |
| **CSV Import/Export** | ✅ Template-based CSV import/export                                                            |
| **Analytics**         | ✅ Advanced analytics (referrers, geo heatmaps, UTM tracking, click timelines, 1-year history) |
| **Branded Subdomain** | ✅ Available                                                                                   |
| **Public Profile**    | ✅ Clean, no watermark                                                                         |
| **API Access**        | ✅ REST API with API keys (1000 requests/day)                                                  |
| **Support**           | ✅ Priority support (24-48h response)                                                          |
| **Early Access**      | ✅ Beta features access                                                                        |

**Rate Limits:**

- 100 links per hour
- 500 links per day

---

## Feature Comparison Matrix

| Feature            | Guest                     | Free             | Pro                 |
| ------------------ | ------------------------- | ---------------- | ------------------- |
| Link Creation      | Unlimited (strict limits) | Unlimited        | Unlimited           |
| Dashboard          | ❌                        | ✅               | ✅                  |
| Bulk Add           | ❌                        | 3 links          | 50 links            |
| Bulk Delete        | ❌                        | 5 links          | 50 links            |
| CSV Import         | ❌                        | ❌               | ✅                  |
| CSV Export         | ❌                        | ❌               | ✅                  |
| Basic Analytics    | 5 clicks only             | ✅               | ✅                  |
| Advanced Analytics | ❌                        | ❌               | ✅                  |
| Branded Subdomain  | ✅                        | ✅               | ✅                  |
| Public Profile     | ❌                        | ✅ (watermarked) | ✅ (clean)          |
| API Access         | ❌                        | ❌               | ✅                  |
| Priority Support   | ❌                        | ❌               | ✅                  |
| **Price**          | Free                      | Free             | $5/mo or $10/$15/yr |

---

## Technical Implementation Plan

### Phase 1: Database Schema Updates

**Users Collection Modifications:**

```javascript
// New fields to add to users collection
{
  "plan_tier": "enum(guest, free, pro)",  // default: free (for oauth users)
  "subscription_status": "enum(active, canceled, past_due, unpaid, revoked)",
  "subscription_start": "datetime",
  "subscription_end": "datetime",
  "polar_subscription_id": "string",
  "polar_customer_id": "string",
  "custom_domains": "number",  // reserved for future BYOD custom domain support
  "api_key": "string",  // encrypted, for Pro users
  "rate_limit_tier": "enum(guest, free, pro)"  // separate from plan for flexibility
}
```

**Links Collection (random_short):**

```javascript
// Existing fields work, but add tracking
{
  "plan_tier_at_creation": "enum(guest, free, pro)",  // for analytics
  "analytics_retention_days": "number"  // 5 (guest), 30 (free), 365 (pro)
}
```

### Phase 2: Payment Integration (Polar.sh)

**Why Polar.sh?**

- ✅ Developer-friendly with modern APIs
- ✅ Indonesia availability (community-proven via testimonials)
- ✅ Flexible payouts without minimum thresholds
- ✅ Simple checkout experience
- ✅ Webhook support for subscription events

**Implementation:**

1. Set up Polar.sh account and products (Monthly/Annual plans)
2. Implement Polar.sh Checkout overlay/embed
3. Webhook handlers for:
   - `checkout.created`
   - `subscription.active`
   - `subscription.updated` (upgrades/downgrades)
   - `subscription.past_due`
   - `subscription.canceled`
   - `subscription.revoked`

Past due subscriptions keep Pro access during Polar's payment retry window. Canceled subscriptions keep Pro access until `subscription_end`, then recompute to Free unless the account also has an active Manual Grant. If Polar marks the subscription unpaid or revoked, subscription-backed Pro access is removed unless the account also has an active Manual Grant. A revoked subscription, including fraud or chargeback revocation, does not override an active Manual Grant; admins must explicitly remove the Manual Grant when they want Pro removed too. Polar checkout and subscription activation must not clear Manual Grant fields; Manual Grants remain active until an admin explicitly removes or expires them.

Manual Grant fields on the user record store current effective state for fast entitlement checks. Manual Grant history lives in a generic append-only admin/support audit collection, not a separate Manual Grant state collection. Every grant, expiry change, deactivation, or removal must create an audit entry with `action_type` values such as `manual_grant.created`, `manual_grant.expiry_changed`, `manual_grant.deactivated`, and `manual_grant.removed`, plus actor, reason, timestamp, target user, previous values, and new values. Audit entries must not be edited or deleted; corrections are recorded as new audit entries.

**Subscription Flow:**

```
User clicks "Upgrade to Pro"
→ Polar.sh Checkout (overlay or redirect)
→ Payment success
→ Webhook updates user.plan_tier = "pro"
→ User redirected to success page
→ Dashboard shows Pro features unlocked
```

### Phase 3: Feature Gating Implementation

**Approach: Middleware + Component-level checks**

**1. Server-side Middleware (hooks/routes):**

```javascript
// In API endpoints, check plan tier
function checkPlanAccess(user, requiredTier) {
	const tiers = { guest: 0, free: 1, pro: 2 };
	if (tiers[user.plan_tier] < tiers[requiredTier]) {
		throw new Error(`This feature requires ${requiredTier} plan`);
	}
}
```

**2. Frontend Component Gating:**

```svelte
{#if $userStore.plan_tier === 'pro'}
	<CsvImportButton />
{:else}
	<ProFeatureTeaser feature="csv-import" />
{/if}
```

**3. Rate Limiting by Tier:**

- Implement tier-based rate limits in `pb_hooks/random.pb.js`
- Use Polar.sh customer ID or user ID for tracking

### Phase 4: Analytics Implementation

**Data Retention Strategy:**

- Guest: Aggregate only, keep 5 most recent clicks
- Free: 30-day rolling window, basic aggregation
- Pro: 1-year retention, raw data + aggregations

**Analytics Types:**

1. **Basic** (Free): Views, unique visitors, referrers (top 5), countries
2. **Advanced** (Pro):
   - Full referrer tracking
   - Geo heatmaps (city-level)
   - UTM parameter tracking
   - Click timeline graphs
   - Device/browser breakdown
   - Export to CSV

---

## API Design (Pro Feature)

**Authentication:** API Key in header `X-API-Key: your_key_here`

**Endpoints:**

```
POST   /api/v1/links          # Create short link
GET    /api/v1/links          # List user's links (paginated)
PATCH  /api/v1/links/:id      # Update link destination/slug
DELETE /api/v1/links/:id      # Delete link
POST   /api/v1/links/bulk     # Bulk create (max 50)
GET    /api/v1/analytics/:id  # Get analytics for link
```

**Rate Limits:**

- 1000 requests/day per API key
- 100 requests/minute burst limit

---

## Pricing Strategy & Psychology

### Why $5/month and $10/$15/year?

**$5/month:**

- Sweet spot for perceived value - not "cheap" but accessible
- Drives users toward annual plan (better value)
- Professional price point for serious users
- Still competitive with Bitly ($8/mo) while offering more value

**$10/year - Early Supporter:**

- Limited offer for the first 100 paid Polar subscribers or until public launch, whichever comes first
- $10/year remains locked while the Early Supporter subscription stays active
- Creates urgency and rewards early adopters
- 83% discount feels like an exclusive deal
- Builds initial user base and social proof

**$15/year - Regular:**

- Still excellent value at 75% off monthly
- ~$1.25/month is less than a coffee
- Sustainable pricing for long-term viability
- Clear upgrade from Early Supporter ($10→$15 shows value)

**Psychology:**

- $5 monthly pushes users to evaluate annual seriously
- Early Supporter creates FOMO (fear of missing out)
- Price anchoring: $5 vs $10 makes Early Supporter feel like a steal
- Early adopters become advocates with locked-in low price

---

## Launch Strategy

### Phase 1: Foundation (Month 1-2)

- [ ] Implement Guest plan restrictions (no dashboard, limited analytics)
- [ ] Add Polar.sh integration for Pro subscriptions
- [ ] Update user schema with plan fields
- [ ] Implement tier-based rate limiting
- [ ] Feature gate bulk operations (5 free deletes per operation; Pro limits TBD)

### Phase 2: Pro Features (Month 3-4)

- [ ] Build advanced analytics dashboard
- [ ] Implement CSV import/export
- [ ] Create API system with keys
- [ ] Public profile improvements (watermark toggle)
- [ ] BYOD custom domain support (future, demand-validated)

### Phase 3: Launch & Iterate (Month 5+)

- [ ] Soft launch to existing users
- [ ] Gather feedback and adjust limits
- [ ] Add more Pro features based on demand
- [ ] Consider Team/Agency tier if needed
- [ ] Affiliate/referral program for Pro

---

## Success Metrics

**Conversion Goals:**

- 5% of active Free users convert to Pro within 6 months
- 70% of Pro users choose Annual plan
- <5% monthly churn rate

**Key Metrics to Track:**

1. Conversion rate: Free → Pro
2. Churn rate by plan
3. Feature usage (which Pro features are most used?)
4. Support ticket volume (prioritize Pro tickets)
5. Revenue per user (RPU)
6. Lifetime value (LTV)

---

## Risk Mitigation

**Risks & Solutions:**

1. **Stripe not available in Indonesia**
   - ✅ Mitigated: Using Polar.sh (Indonesia-proven via community)

2. **Users angry about free tier restrictions**
   - Solution: Grandfather existing links, only apply to new
   - Clear communication 30 days before changes
   - Offer "early adopter" discount for the first 100 paid Polar subscribers

3. **Payment processing issues**
   - Solution: Polar.sh has responsive support and modern infrastructure
   - Backup: Consider LemonSqueezy as fallback

4. **Technical complexity of feature gating**
   - Solution: Start simple, middleware checks only
   - Iterate on gating as needed

---

## Reliability Workstream: Redirect Continuity During DB Maintenance

### Goal

Keep `GET /[slug]` redirect reads online during PocketBase maintenance or temporary DB outage windows.

### Scope

- Redirect reads stay available for existing links.
- Link write operations are paused during maintenance (`create`, `edit`, `delete`).
- Analytics writes are paused during maintenance (`analytics` inserts and `utm_view` increments).
- No analytics replay queue during maintenance (intentional temporary analytics gap).

### Milestones

1. **Redirect hardening (fail-open on analytics failures)**
   - Redirects must not fail if analytics write/update fails.
   - Return 404 only for true missing slugs.
   - Return 503 when slug resolution is unavailable because the DB is down.

2. **Cached slug reads for outage resilience**
   - Add edge cache/KV mapping for `slug -> destination`.
   - Use DB lookup as fallback when available.

3. **Maintenance behavior docs + verification**
   - Document route behavior matrix in runbook/docs.
   - Add explicit maintenance verification steps for redirect continuity.

### Success Criteria

- Existing links keep redirecting during planned DB maintenance.
- No redirect failures caused by analytics write failures.
- Maintenance messaging clearly states analytics are temporarily paused.

---

## Open Questions

1. **Guest to Free conversion:** Should we require email verification for Free accounts?
2. **Free tier limits:** Bulk delete currently allows 5 links per operation; should bulk add use the same limit?
3. **Pro API limits:** 1000 requests/day - too high or too low?
4. **Trial period:** Should Pro have a 7-day free trial?
5. **Refund policy:** 7-day money-back guarantee?
6. **Team accounts:** Should we support multiple users under one Pro account?
7. **BYOD domains:** Should user-owned domains (`yourdomain.com`) be introduced later as Pro+?

---

## Next Steps

1. **Review & approve this roadmap**
2. **Create beads issues for implementation phases**
3. **Set up Polar.sh account and product configuration**
4. **Design UI for plan selection and upgrade prompts**
5. **Begin Phase 1 development** (Guest plan restrictions)

---

**Document Owner:** @ayamkv  
**Review Date:** Monthly until launch  
**Status:** Approved - Implementation in Progress

## Historical terminology

## Language

**Access Tier**:
A visitor's current product entitlement category. Guests are anonymous; signed-in accounts can be Free or Pro.
_Avoid_: Plan tier

**Account Tier**:
The stored effective tier for a signed-in account after subscription and manual grant state are considered. Account Tier can be Free or Pro, because Guest is not an account.
_Avoid_: Guest tier, account plan

**Guest**:
An anonymous visitor using sptfy.in without a signed-in account. A Guest is not stored as a user account.
_Avoid_: Guest account, guest user

**Free**:
A signed-in account without Pro entitlement.
_Avoid_: Basic, standard

**Pro**:
A signed-in account with Pro entitlement. Most Pro accounts come from a paid subscription, but Pro can also be granted manually.
_Avoid_: Paid user, premium

**Pro Entitlement**:
The right for a signed-in account to use Pro features. Pro Entitlement can come from a subscription or a manual grant.
_Avoid_: Paid status

**Subscription**:
A billing relationship managed through Polar. A subscription is the normal way to receive Pro entitlement, but it is not the only way.
_Avoid_: Payment, plan

**Past Due Subscription**:
A subscription in Polar's payment retry state. It continues to provide Pro entitlement until Polar marks it unpaid or revoked.
_Avoid_: Failed subscription

**Canceled Subscription**:
A subscription that will not renew but still provides Pro entitlement until its paid-through end date. After that date, it no longer provides Pro entitlement unless another active source exists.
_Avoid_: Revoked subscription

**Early Supporter**:
A discounted annual subscription offer for the first 100 paid Polar subscribers or until public launch, whichever comes first. The price stays locked while that subscription remains active; Manual Grants do not count toward the subscriber limit.
_Avoid_: Early Pro, manual supporter

**Manual Grant**:
An admin-granted Pro entitlement that is independent of any subscription. A Manual Grant can be indefinite or time-limited, remains active when a subscription is added, keeps Pro active while it is active even when a subscription is inactive, unpaid, or revoked, and stores current state separately from append-only support audit history.
_Avoid_: Free Pro, fake subscription

**Admin Audit Entry**:
An append-only record of an admin or support action. Admin Audit Entries are generic and use an action type to distinguish events such as Manual Grant changes.
_Avoid_: Manual grant log

**Expired Manual Grant**:
A time-limited Manual Grant whose expiry has passed. It no longer gives Pro entitlement, but remains part of the account's support history.
_Avoid_: Deleted grant
