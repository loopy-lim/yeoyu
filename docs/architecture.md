[한국어](architecture.ko.md)

# Architecture

## Design goal

Yeoyu keeps the durable browser model independent from the web engine and UI framework. This makes workspace rules testable without Android, while Android remains responsible for engine objects that cannot be serialized or moved into Rust.

## Runtime boundaries

| Layer | Owns | Does not own |
| --- | --- | --- |
| React Native (`src/`) | Browser chrome, overlays, user intent, controller orchestration, visible split layout | Durable domain rules or live Gecko engine objects |
| Browser controller | Typed storage/native ports, command ordering, save retries, reconciliation | UI rendering or Rust state-transition rules |
| Rust (`native/`) | Workspace, tab, bookmark, folder and keymap identities; validation; revisions; import preparation | Android views, `GeckoSession`, network or disk APIs |
| Generated JSI (`generated/`, `modules/unikit-jsi/`) | Typed transport between TypeScript and Rust | Product policy |
| Android (`android/`) | `GeckoSession` registry, browser surfaces, system intents, permissions, files, downloads and media integration | Durable workspace semantics |

## Frontend directories

`src/App.tsx` and `src/app/` connect the product domains to the Android platform. Product features such as tabs, Spaces, navigation, and Sync live in `src/domains/<domain>/`. UI and platform code used across domains lives in `src/shared/`.

| Directory | Responsibility |
| --- | --- |
| `component/` | Domain screens and interactions |
| `hooks/` | React state and effect lifetimes |
| `lib/` | Domain policy, stores, and adapters |
| `constants/` | Fixed values shared by the UI or policy |
| `query/` | Pure functions that turn current state into data for screens or commands |

Create only the directories a domain needs. Keep network calls and writes out of read queries. Rust still owns the serializable browser domain.

## State flow

1. A UI action is translated into a typed browser command.
2. The controller sends domain mutations through generated JSI and engine commands through Android ports.
3. Rust validates the transition and returns a revisioned snapshot.
4. The controller persists the snapshot through its storage port.
5. Android reconciles visible panes and live Gecko sessions with stable tab IDs.

Persistence is ordered and retried. Corrupt snapshots are rejected and quarantined; the controller does not publish a durable import until its prepared state has been saved. Live engine state and serializable domain state are therefore related, but never treated as the same object.

## Browser sessions and views

Each tab has a stable Rust-owned ID. Android maps that ID to a live `GeckoSession`, and a session can move among the main pane, a split pane, and a small media surface without creating a new tab. Detaching a view does not automatically destroy the session.

Split layout is presentational React state. Saved split groups are not part of the durable model. A tab can be protected from release when it is visible, private, playing media, recording, uploading, showing a dialog, handling a permission, or otherwise unsafe to restore.

A content script of `reader-mode@yeoyu` or `video-pip@yeoyu` that connects a port before its session has a delegate is queued by GeckoView and replayed when the delegate is attached. If the extension restarts in between, the port's native dispatcher is already destroyed and the replay kills the process with an `EventDispatcher.shutdownNative` NPE. Yeoyu therefore requests private-browsing permission once per profile and loads a session's first document only after both extensions settle. Settling includes failure, and the wait ends after 4 seconds.

Separate Android windows keep stable window/tab ownership while sharing one React host. Each Activity retains its own surface and lifecycle; the host follows the active owner and pauses only when no root remains resumed. Permission requests and file-picker results are routed to their owning window, with stale or closed owners rejected. Input viewport measurements also belong to each Activity, so an on-screen keyboard changes only the affected window's overlays.

## Privacy boundary

Private tabs use Gecko private sessions and a separate in-memory collection. They are excluded from normal snapshots and history. Private permissions are one-time; persistent site settings are unavailable from a private page. Explicit actions such as saving a download or bookmark can still create durable data and must be explained in the UI.

Work-archive export intentionally omits private tabs, cookies, credentials, permission grants, history, opaque Gecko state, and device-local IDs. Import is bounded, validated, previewed, and appended using fresh IDs.

## Generated code

Unikit is pinned by commit and bootstrapped into the ignored `.deps/unikit-bridge` directory. `unikit.json` is the source configuration for generated contracts. Files under `generated/` and generated bridge outputs should not be edited by hand.

```sh
bun run codegen
bun run codegen --check
```

## UI quality gates

React Native chrome uses Uniwind to compile Tailwind classes from `global.css`. Shared component variants use CVA in `src/shared/ui/lib/variants.ts`; `cn` combines conditional classes and resolves conflicting utilities. `ThemeScope` maps semantic theme roles to scoped variables for each React root or nested Space, preserving independent window colors.

Theme roles, contrast, and motion remain defined in `src/shared/ui/constants/theme.ts`, `src/shared/ui/lib/themeGates.ts`, and `src/shared/ui/lib/motion.ts`. Runtime styles are reserved for values that depend on animation, measured geometry, keyboard bounds, or native view adapters. `scripts/contrast-check.ts`, TypeScript tests, compiled-style layout checks, and geometry checks enforce the machine-verifiable subset. Device screenshots can demonstrate a particular build, but they are not a substitute for current source checks.

## Test seams

- Rust domain tests cover validation, identity, migration, archive, and state-transition rules.
- Bun tests cover controllers, browser policies, UI models, hooks, and generated contracts.
- Python checks cover layout and acceptance helpers.
- Android JUnit tests cover native session, storage, permission, media, activity, and packaged-extension startup-order policies.
- Physical-device acceptance remains a separate gate because unit tests and APK assembly do not prove engine/provider/device behavior.
