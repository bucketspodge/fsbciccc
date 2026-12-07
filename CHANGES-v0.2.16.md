# v0.2.16 - Team naming independent of draft settings

- Fresh competitions default to Ben, Rodney, Matt and Mitch. Existing saved names are never reset on deployment.
- Admin > Team names is independent of Series & draft and remains editable at every draft and Test phase. Use manager names fills the four fields without saving; Save team names requires confirmation. The existing settings action continues to support older clients before the draft, while the new settings form does not submit names.
- After the draft is complete, each manager can rename their own team under My team or Account. Commissioners cannot rename another team or use the admin batch action. Account login names stay fixed.
- Blank, overlong and duplicate (case-insensitive) names are rejected on the server. Names are trimmed. Name changes are recorded in the activity log. No team ID, colour, ownership, scores, lineup or archive changes are needed.
- No D1 migration, secret changes or reimport. Keep the existing production wrangler.toml and runtime secrets. Back up before deployment; refresh after deploying. To draft under manager names, use Admin > Team names > Use manager names > Save team names and confirm.
- 78/78 local automated tests passed on Node 22, including a real completed draft and authenticated manager rename with permission checks. Browser smoke test blocked by local administrator browser policy (ERR_BLOCKED_BY_ADMINISTRATOR); live visual verification remains necessary. No live production deployment was performed.
