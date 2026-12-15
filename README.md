[한국어](README.ko.md)

# Yeoyu · 여유

Yeoyu is a browser for reading pages side by side on an Android tablet. Put a travel itinerary next to a map, save the pair, and open both pages in the same layout tomorrow.

[Quick start](docs/learn.md) · [All docs](docs/README.md) · [Run from source](docs/development.md)

![Two pages open side by side in Yeoyu](docs/images/split.png)

> [!WARNING]
> Yeoyu is experimental and has not had a security audit. Back up important data before testing. See [GitHub Releases](https://github.com/loopy-lim/yeoyu/releases) for test APKs and what was verified for each build.

## Where should a tab go?

- Use a **regular tab** for a page you need today.
- **Pin a tab** in your travel Space if you return to it whenever you plan a trip. A Space keeps related tabs together.
- Add a page to **Favorites** if you need it in every Space.

Try [Spaces and Split View](docs/learn.md). To learn how logins stay separate and what leaves your device, see [Data and sync](docs/data.md).

## Work on Yeoyu

Run the [experimental desktop app](docs/project-status.md#experimental-desktop-builds) with `bun run desktop`. Basic navigation and split view have been tested on Linux.

NSH 0.9.0 draws the sidebar and lays out the panes. Android displays web pages with GeckoView. Rust manages tabs and Spaces.

- [Build and run](docs/development.md) your first APK on a device.
- [Follow a tab through the code](docs/architecture.md) to see what each layer does.
- [Check feature support](docs/project-status.md) and see what still needs device testing.

[Contribute](CONTRIBUTING.md) · [Report a security issue](SECURITY.md) · [Apache License 2.0](LICENSE)

Yeoyu is not affiliated with or endorsed by The Browser Company, Arc, Mozilla, or Google. Third parties retain their licenses and trademarks.
