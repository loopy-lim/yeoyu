[Docs](README.md) / Data and sync · [한국어](data.ko.md)

# Where does my data go?

Use separate Spaces to sign in to the same site with two accounts. Use a private tab to keep a visit out of your history. They solve different problems.

## Will I stay signed in when I switch Spaces?

Each Space has its own login cookies. Sign in to a map in your travel Space and the same site may ask you to sign in again in your work Space. Switch back to use the original cookies.

Yeoyu doesn't copy previously shared cookies into the new containers. You may need to sign in again after an update. Spaces don't create separate Firefox account profiles.

## What survives a private tab?

Private tabs stay out of normal session snapshots and browsing history. Site permissions are one time only. Files you download and bookmarks you create can remain after you close the tab.

## Where does text I type in the address bar go?

**Settings → Browsing and search → Show online search suggestions** is off by default. When enabled, the address bar and new tab page in regular tabs send text as you type to your selected provider: Google, Naver or DuckDuckGo. This happens before you press Enter. Leave it off when typing sensitive information.

Private tabs, custom engines and site search keywords don't request online suggestions. Turning suggestions off keeps local results and doesn't stop a submitted search from going to the search engine.

## How do I move to a new device?

For bookmarks alone, choose **Export bookmarks as HTML**. Use a work archive to move Spaces, regular and pinned tabs, folders, bookmarks, favorites, and shortcuts.

1. On the old device, open **Settings → Your data and downloads → Your data → Export work archive**.
2. Transfer the file privately. It contains site addresses, so keep it out of public repositories.
3. On the new device, choose **Import bookmarks or work archive** in the same section.
4. Check the Space and tab counts and duplicate addresses in the preview. Review the options to add favorites, replace your current shortcuts, and apply appearance settings.
5. Choose **Add imported data**, then **Import**. Open the tabs on the new device before clearing the old one.

Imported items get new IDs. The archive excludes private tabs, cookies, passwords, site permissions, history, and unfinished forms. You'll need to sign in to sites again.

## How do I organize nested folders?

Press and hold a sidebar folder and choose **New subfolder**. From the same menu, choose another folder’s path or **Move to top level** to move the whole branch. You can’t move a folder into itself or one of its descendants. Removing a folder moves its immediate bookmarks and subfolders up one level. Work archives and bookmark HTML preserve the hierarchy. HTML supports up to 64 levels, including the outer list and the Space.

## What goes to my Firefox account?

If matching folder names or bookmark URLs make it unclear which items belong together, or a move would mix items from different Spaces, sync pauses for those items and their descendants. Other items continue to sync. The pause survives an app restart. You can’t choose the matching items manually in the app yet.

| Item | During sync | With separate approval |
| --- | --- | --- |
| Bookmarks | Send and receive changes, including folder hierarchy. | No extra step. |
| Open tabs | Send regular tabs and receive tabs from other devices. | No extra step. |
| History | Receive account history without uploading local history. | Send up to 100 recent regular visits. |
| Zen Spaces | Receive Spaces. | Create empty Spaces or rename existing ones. Layouts and deletions stay local. |

Each approval sends history or Spaces once. It doesn't enable ongoing uploads. Quick Open shows up to five recent tabs per device. History shows up to 20 entries from other devices.

**Next:** [Feature support and device limits](project-status.md)
