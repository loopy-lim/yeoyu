# Publish yeoyu.ll3.kr

`site/` is the English landing page. Open `site/index.html` locally to preview it; no dependencies or build step are needed. The site links to [GitHub Releases](https://github.com/loopy-lim/yeoyu/releases) for APKs and their validation notes.

## Connect the GitHub repository

Once `site/` is on `main`, create a **Pages** project under **Workers & Pages** in Cloudflare. Choose Git integration and authorize access to `loopy-lim/yeoyu`. Use these settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | `site` |
| Build command | Leave empty |
| Build output directory | `.` (the site root) |

Open the assigned `*.pages.dev` address first. Check the screenshot and the **View Android builds** link. There is no GitHub Pages workflow or API token to configure in the repository.

## Attach the domain

1. In the Pages project, open **Custom domains → Set up a custom domain** and enter `yeoyu.ll3.kr`.
2. If the `ll3.kr` zone is in the same Cloudflare account, confirm the proposed CNAME record. Otherwise, after associating the domain in Pages, add `CNAME yeoyu → <assigned-project>.pages.dev` in the authoritative DNS zone. Use the project's actual hostname.
3. Wait until the custom domain shows **Active**, then open `https://yeoyu.ll3.kr/` and verify HTTPS and the release link. No apex record or nameserver change is needed for this subdomain.

See Cloudflare's [static HTML settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [custom domain instructions](https://developers.cloudflare.com/pages/configuration/custom-domains/).
