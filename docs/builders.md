# Making your realm fair

Store user data with `p/nym-deleo123/reclaim/owned`. Only the owner of a record can free its bytes, so the refund
goes to whoever paid. Moderators can hide a record but not delete it.

```go
import (
	"gno.land/p/nym-deleo123/reclaim/owned"
	"gno.land/p/nym-deleo123/reclaim/terms"
	"gno.land/r/nym-deleo123/reclaim/registry"
)

var posts = owned.New(terms.Fair())

func AddPost(cur realm, body string) string { return posts.Put(cur.Previous().Address(), "", body) }
func Release(cur realm, id string)          { posts.Release(cur.Previous().Address(), id) } // owner only
func Hide(cur realm, id, why string)        { assertModerator(cur); posts.Hide(cur.Previous().Address(), id, why) }

func RegisterWithReclaim(cur realm) {
	registry.Register(cross(cur), "My board", "Posts you can take back", posts.Terms(),
		func(user address, max int) (int, int64) { return posts.ReleaseN(user, max) },
		func(user address) (int, int64) { return posts.CountOwnedBy(user), posts.EstimatedBytes(user) })
}
```

[`realms/r/nym-deleo123/reclaim/demo/fairbook`](../realms/r/nym-deleo123/reclaim/demo/fairbook) is a complete
example. Once registered, your users can reclaim their records from the Reclaim website in one transaction.

## Storage terms

`p/nym-deleo123/reclaim/terms` lets a realm state, on chain, how it treats deposits. Reclaim shows these terms to
users and uses them in the fairness grade.

| Field | Meaning |
|-------|---------|
| `OwnerCanRelease` | Owners can delete their data and get the refund. Required for "fair". |
| `AdminCanDelete` | Admins can delete user data (and would get the refund). Must be false for "fair". |
| `ModerationMode` | `none`, `hide` (bytes kept), or `evict-owner-release` (hidden, owner has `EvictionWindow` to release). |
| `Expiry` | `none`, `fixed` (`DefaultTTL`), or `owner-set`. |
| `GracePeriod` | After expiry, only the owner may release for this long. |
| `SweepAllowed` | After expiry + grace, anyone may release and keep the refund as a cleanup reward. |
| `Notes` | Plain-language extra information. |

Changing terms adds a version; existing records keep the version they were written under.

## Lint in CI

`reclaim lint <dir>` flags refund capture (someone other than the owner deleting user data), data that can never be
deleted, unbounded growth and missing terms. It writes SARIF for GitHub code scanning:

```yaml
- uses: OyeyipoEmmanuel/reclaim/.github/actions/reclaim-lint@main
  with:
    paths: realms/r/you/yourrealm
```

Every rule and how grades are computed: [analyzer-rules.md](analyzer-rules.md).

## React widgets

`@reclaim/sdk/react` exports `Amount`, `TermsCard`, `FairBadge` and `ReclaimableBadge`. Every amount they show says
where it came from (read from the chain, from deposit events, an estimate or a dry run).
