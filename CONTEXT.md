# sptfy.in Product Context

This context defines product and monetization language for sptfy.in so access, billing, and feature limits use the same terms.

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
