[Docs](README.md) / Quick start · [한국어](learn.ko.md)

# Read two pages side by side

Imagine you're reading a travel itinerary and find a link to a map. How do you check the route without losing your place? You'll open the map beside the itinerary, then save the layout for tomorrow.

Use an Android 8 or newer tablet in landscape. Back up important data before opening a [test build](https://github.com/loopy-lim/yeoyu/releases). You can start a split by touch. The steps for saving it use a hardware keyboard.

## 1. Open a link beside the page

1. Open a page with links in a regular tab. If you don't have an itinerary, try an article in the [React docs](https://react.dev/learn).
2. Press and hold a link to another article.
3. Choose **Open link in split view**.

The original article stays open beside the linked page. Scroll one page. The other keeps its place.

![Two pages with a divider between them](images/split.png)

Already have both pages open? Press and hold the first tab in the sidebar and choose **Open in Split View**. Under **Choose a tab to split with**, select the second tab. You can't pair a regular tab with a private one.

## 2. Save the pair

1. Drag the divider to give one page more room.
2. Press `Ctrl+K` to search commands. Choose **Save Split View as group**.
3. Enter `Trip planning` and choose **Save**.
4. Press `Ctrl+Alt+U` to leave Split View. Both tabs stay open.

For three or four regular tabs, choose **Arrange up to four tabs in a grid**, drag either divider, then save the group the same way. Private tabs cannot be saved in a group.

## 3. Open the layout again

In the same Space, press `Ctrl+K`, choose **Saved Split Groups**, and select `Trip planning`. The pages open with the orientation and proportions you saved.

A group remembers **addresses and layout**. It opens two new tabs rather than finding the original tabs. You can close the originals and still use the group, but it won't restore unfinished forms or scroll positions.

## Choose toolbar buttons

In **Settings → Appearance → Toolbar buttons**, check the controls you want and use the arrows to reorder them. The expanded sidebar, collapsed toolbar and phone bottom bar share this order. Extension buttons appear when available and space permits.

**Minimal** selects Back and Edit address from the six controls. **Default** restores the original order and shows all six. The reader button follows Edit address. You can still press `Ctrl+L` to edit the address when its button is hidden.

## What if you only need one page?

A Space is a collection of related tabs. Press and hold a regular tab in the sidebar and choose where it belongs:

- **Pin to this Space** keeps the itinerary handy when you're planning a trip.
- **Move to Favorites** makes the map available in every Space.

![The expanded sidebar with tabs](images/expanded.png)

Tap **Open tabs** in the sidebar or collapsed rail. Choose **List** or **Grid**, then tap a title to switch tabs or × to close just that tab. The overview shows the title, site and Space without taking screenshots. Private tabs have their own overview.

In **Settings → Advanced → Memory**, choose 1, 7 or 30 days to archive unused pages. This is off by default. For split and grid panes, the countdown starts when the page leaves the layout. Closing tabs or switching Spaces won’t reopen archived pages. Open **Open tabs → Archived** and select a page to return to the same tab in its Space. Turning archiving off returns all tabs to the list. Archiving only changes which list shows a page. It doesn't close the tab or discard its session. Sites marked to stay in memory are excluded.

In the expanded sidebar, hold a tab briefly and drag it onto a folder or a Space dot at the bottom. Dropping a regular tab in a folder pins it as a bookmark. Moving it to another Space moves the bookmark too, leaving the original folder behind. On a phone, hold and release the tab without dragging, then choose **Pin in folder** or **Move to**. Private tabs can’t be saved to folders.

Switch to another Space and check the sidebar. The favorite is still there. The tab pinned in the original Space isn't.

To spot your travel Space by its background, open the Space list, choose **Edit this space’s colors → Space background → Lagoon**, then tap **Apply**. The gradient appears on new tabs, the empty canvas and the sidebar. You can give another Space a different background. Select **Default** to return just this Space’s background to its usual colors.

## Open a site's links in a particular Space

On a phone or tablet, open **Settings → Browsing and search → Route links to Spaces**. Enter `example.com` for that host alone, or `*.example.com` for its subdomains but not the host itself. Select a Space and save. Rules stay on this device; edit or delete them in the same section. An exact match wins, then the longest matching wildcard. A removed destination is skipped.

A matching address or regular link opens directly in its Space. An ordinary click stays in its tab if it's already in that Space. Links from other apps use regular tabs on a match; otherwise your Little Arc preference applies. Rules match HTTP(S) hostnames, not paths or ports. They do not select a Space for URLs containing credentials.

In-page routing applies to unmodified clicks on links in a visible, connected main-window page, and only when the link opens in the same tab. A link that opens a new tab or window, such as `target="_blank"`, is not routed. Redirects, scripts, forms, frames, downloads, and detached windows are not routed either. Rules never apply to private browsing. Links opened from history or a synced list follow the browsing mode you're in: a regular tab routes them, while a private tab opens them as private tabs without routing. Preview and split actions, restored tabs, and saved Split groups keep their own destinations.

## Keep your theme when switching Spaces

In **Settings → Appearance**, choose a color mode and base appearance. To use the same tint everywhere, apply a custom color and choose **Save current theme**. To follow each Space's palette, select **Current Space** as the color source before saving.

**Sage** and **Midnight** replace the color mode, base appearance, color source and custom color. If you haven’t saved a theme, the app saves your current combination automatically, using the last color you applied rather than any HEX draft. Choose **Restore my theme** to switch back.

This device keeps one combination. If you’re editing a HEX value, choose **Apply custom color** or **Discard draft** before saving. Choose **Replace my theme** to overwrite the saved combination. **Restore default colors** removes it and your custom color without deleting individual Space palettes.

## Default shortcuts

| Action | Keys |
| --- | --- |
| Open a new tab | `Ctrl+T` |
| Enter an address | `Ctrl+L` |
| Search commands | `Ctrl+K` |
| Split side by side or top to bottom | `Ctrl+Alt+H` or `Ctrl+Alt+V` |
| Arrange up to four tabs in a grid | `Ctrl+Alt+G` |
| Leave Split View and keep the tabs | `Ctrl+Alt+U` |

If you've edited your shortcuts, check the current bindings in settings.

**Next:** [Will I stay signed in when I switch Spaces?](data.md)
