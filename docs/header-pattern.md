# Shared header pattern (Loop, flow, Lens, Compass, Atlas)

All five simmodlr apps draw the right-hand side of their top bar the same
way, so a person moving between them finds every control in the same
place, on desktop and on a phone.

```
[app-specific, e.g. 🔔] [? Help] [avatar + name] [⚙ Settings] [••• More]
```

| Element | Rule |
|---|---|
| App-specific buttons | Optional, to the left of Help (Lens and Atlas: notifications bell). |
| Help | A visible button, never a menu row. Opens the app's own help. |
| Avatar | 28px circle, filled with the shared `profiles.color` (accent when unset), white initials (`profiles.initials`, else derived). Not interactive; `title` = full name. |
| Name | Shown beside the avatar on desktop; hidden at ≤640px. The only thing that changes on mobile. |
| Settings | Its own gear button, never in the menu. |
| ••• More | Menu: Feedback, About {App} · divider · Admin panel (admins only), Sign out (outlined button). |

Icon buttons (Help, Settings, More, and any app-specific ones) are 40×40px
circles with a 1px border, transparent background, muted icon colour and
18px icons. Menu geometry is unchanged from the earlier HeaderAccountMenu
spec: 12px radius, 44px rows, 240px min / 70vw max width,
`0 4px 16px rgba(0,0,0,0.12)` shadow.

Loop's implementation: `src/ui/shared/TopBarActions.jsx` and
`src/ui/shared/HeaderAccountMenu.jsx`.
