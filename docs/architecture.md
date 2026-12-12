[Docs](README.md) / Architecture · [한국어](architecture.ko.md)

# Follow a tab through the code

Why can you move a tab into Split View without opening the page again? Yeoyu separates **tab identity**, **the running page**, and **its position on screen**.

| Question | Owner | State |
| --- | --- | --- |
| Which tab is it? | [Rust domain](../native/src/domain.rs) | ID, Space, address, pin status |
| What page is running? | [Android session registry](../android/app/src/main/java/dev/browser/GeckoSessionRegistry.kt) | `GeckoSession` associated with the tab ID |
| Where does it appear? | [React Native UI](../src/App.tsx) | Current split, focus, visible panes |

## When you open a new tab

1. React Native calls `createTab` on [BrowserController](../src/app/lib/BrowserController.ts). If no Space is specified, the controller uses the active one.
2. The controller queues mutations in order. `tabCreate` calls Rust's [`tab_create`](../native/src/lib.rs) through generated JSI bindings.
3. Rust validates the change and returns a snapshot with a revision number. Rust doesn't create Android views or write directly to disk.
4. The controller coordinates storage and session updates using the snapshot. It orders writes and retries failures. Android connects visible panes to sessions by tab ID.

The same session can appear in the main pane, a split pane, or a small video surface. Detaching the view doesn't end the session. Under memory pressure, Yeoyu protects visible and private tabs, active playback, recording and uploads, and tabs with pending dialogs or permissions.

## When you reopen a split group

React holds the current pane layout. When you choose **Save Split View as group**, Rust stores the addresses and titles of two to four non-private tabs, the orientation, and the divider ratios in a `SplitGroup` belonging to a Space.

In the [UI](../src/App.tsx), `openSplitGroup` calls `createTab` once per saved pane and applies the layout to the new IDs. That's why the [quick start](learn.md) works even after you close the originals. It doesn't restore the old `GeckoSession` objects.

## What gets saved?

- **Regular tabs:** Corrupt snapshots go into quarantine instead of loading as normal state.
- **Private tabs:** These use a separate collection in memory and private Gecko sessions. They stay out of normal snapshots and history. Site permissions don't persist.
- **Imports:** The [archive code](../native/src/archive.rs) checks size and content and allocates fresh IDs. The controller saves the prepared state before committing the import. See [what the file includes](data.md).

## Android details

**Windows.** Each Activity owns its surface, keyboard bounds, permissions, and file picker results. Windows share one React host, which pauses only when no root remains resumed. A result for a closed window can't go to a different window.

**Packaged extensions.** The first document waits up to four seconds for `reader-mode@yeoyu` and `video-pip@yeoyu` to finish initialization. Failure counts as completion. Replaying a port queued before an extension restart can call a destroyed dispatcher and crash in `EventDispatcher.shutdownNative`. Yeoyu requests private browsing permission once per profile.

## Where should a change go?

`src/app/` connects features. Put code for a single feature such as tabs or sync in `src/domains/<domain>/`. Use `src/shared/` for code shared by multiple features.

| Directory | Responsibility |
| --- | --- |
| `component/` | Screens and input |
| `hooks/` | React state and effect lifetimes |
| `lib/` | Policies, stores, and adapters |
| `constants/` | Fixed UI and policy values |
| `query/` | Derive display values from state without network requests or writes |

Create only the directories you need. TypeScript and Metro map `@/*` to `src/*`, `@modules/*` to `modules/*`, `@generated/*` to `generated/*`, and `@styles/global.css` to `global.css`. Change [tsconfig.json](../tsconfig.json) and [metro.config.js](../metro.config.js) together. Metro resolves generated `.js` imports to TypeScript sources.

### Why the address bar starts with no selection

Type `page` in Quick Open. An open tab may match, but `Enter` still searches for `page`. Press `↓` to select the tab first, then `Enter` switches to it. `Tab` after a site search keyword keeps the input open for the search terms. `Esc` dismisses Quick Open.

Keep [AddressBox](../src/domains/navigation/component/AddressBox.tsx) for this behavior. In `@unikit-bridge/ui` 0.6.0, `Command` activates the first available item when nothing is selected and clears the filter on `Esc`. A single selection in `Combobox` commits the item and closes the list. Either replacement would need a separate keyboard and selection model for the address bar.

Keep focus and Korean IME composition on the native `TextInput`. When changing results, check that the selected row stays visible and exposes its label and selection state to assistive technology. Run the [keyboard tests](../tests/addressBox.test.ts) with `bun test tests/addressBox.test.ts`.

### UI styles

Uniwind compiles Tailwind styles from `global.css`. Define shared variants with [CVA](../src/shared/ui/lib/variants.ts) and merge conditional classes with `cn`. Give each window and nested Space a `ThemeScope` so its colors don't affect other windows. Compute animation values, measurements, keyboard bounds, and native view properties at runtime.

[Theme](../src/shared/ui/constants/theme.ts) · [Contrast checks](../src/shared/ui/lib/themeGates.ts) · [Motion](../src/shared/ui/lib/motion.ts) · [Swipe rules](swipe-gestures-policy.md)

#### Use window colors in UniKit components

Import components from `@unikit-bridge/ui`. The `@source` rule in [global.css](../global.css) includes the package's default classes. `@theme inline` maps their colors to roles in the current `ThemeScope`. `<Separator />` and the border of `<Input />` use the window's `cardBorder` without a `className` override. The `border-input` utility avoids defining `--color-input`, which would override the font size of `text-input`. When introducing a color role, update the mapping and the [theme tests](../tests/themeScope.test.tsx) together.

`@source` also activates the package's spacing and alignment. Settings cards use `gap-0 py-0` so rows meet at their dividers. Badges in centered rows override `native:self-start` with the matching prefix, `native:self-center`. Dialog buttons use `h-auto min-h-[44px]` to accommodate long labels. For cards with their own padding, merge classes with `cn` as in [ExtensionsSettings](../src/domains/extensions/component/ExtensionsSettings.tsx) rather than concatenating strings.

- Build each Space's palette with `resolveTheme`. It starts from `themes[appearance]` or `darkThemes[appearance]` in the [app theme](../src/shared/ui/constants/theme.ts), then applies the selected color source. UniKit 0.6.0's `UnikitThemeProvider` manages light and dark modes but doesn't accept a palette per window. Add a new color role to the `Theme` type and both records.
- Start with the package's `variant` for UniKit components. For browser controls, combine local CVA variants with [cn](../src/shared/ui/lib/cn.ts). It distinguishes font sizes such as `text-input` from text colors.
- The npm package exports every component we use. Keep a single copy. Consider maintaining a registry copy only if a required component is absent from the package.

### Rust and TypeScript bindings

[unikit.json](../unikit.json) configures the bindings. Don't edit generated files in `generated/` or `modules/unikit-jsi/` by hand. After [setup](development.md), regenerate and check them:

```sh
bun run codegen
bun run codegen --check
```

**Next:** [Check your changes](development.md#check-your-changes)
