# Complexity assessment — EPMCDME-16078 (actual, post-implementation)

**Size: M — total 16 (band 15–20, about 2–3 days).** No split needed; no red flags.

| Dimension | Score | Label | Why |
|---|---|---|---|
| Component scope | 3 | M | Members tab, filters, bulk actions and the shared `NavigationMore`/`StatusBadge`, in one repo along existing patterns |
| Requirements clarity | 2 | S | Ticket was clear; the filter design changed twice during review (tabs, checkbox, Account type multi-select) |
| Technical risk | 3 | M | Fetch-all path keeps totals and select-all correct when service accounts are excluded; backend 403 deferred |
| File change estimate | 5 | XL | 12 `src` files (+476/−42), of which 5 are tests; changes are concentrated in one UI area |
| Dependencies | 1 | XS | No new packages; the backend 403 lives in the sibling `../codemie` repo |
| Affected layers | 2 | S | UI only |

## Notes

- This is a post-implementation estimate. The assessor scored it from the diffstat and the task description and did not read the changed source, so the component, risk and layer scores are estimates.
- The raw scores are in `actual-complexity.json`.
- Main residual risk: `GET /v1/admin/users` still lets any signed-in user list another project's members. That fix is out of scope for this UI task.
