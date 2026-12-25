# Reissue Watch

Open **The Dig → Reissue Watch**. Use **Check labels** to request a scan from Background work, or let it run daily. Only the watch changes: these records do not add buzz or year-end votes and no purchase or wantlist action is automatic.

The scanner checks public product feeds for Numero Group (Pre-Orders and Grail Reissues) and Light in the Attic (Just Added and its own label catalog), up to 45 products per collection. Light in the Attic also sells other labels; those listings are deliberately skipped. Explicit publisher evidence is required for a vinyl reissue. The scan opts to miss uncertain cases rather than turn an ordinary restock or archival first release into a reissue. The existing **Left out** country-genre and artist filters apply.

Rows link to the original official product page. Product IDs distinguish label editions; color/format variants on a label's same product page are grouped, not treated as separate confirmed pressings. A clearly identified original album year and the label's reissue date/year are independent. Unverified values stay unknown; creation, publishing, update, and shipping timestamps are not pressing dates. Recent storefront rows aren't automatically treated as recent releases.

Only extracted metadata is saved (not descriptions, prices, covers, or purchase information). Detail lookups for artist credits are capped; unresolved credits stay unknown. If a label can't be checked, the most recent working snapshot remains and is marked as such. The job may be disabled with `REISSUE_WATCH=0`.
