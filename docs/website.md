[Docs](README.md) / Website

# Publish yeoyu.ll3.kr

## Check both languages locally

Open the [English page](../site/index.html) and the [Korean page](../site/ko/index.html) locally. Neither needs a build. Check the language switch, screenshots, and links to the intended [GitHub release](https://github.com/loopy-lim/yeoyu/releases).

If you change [style.css](../site/style.css), update its version in both HTML files. Run `bun test tests/siteStylesheet.test.ts` to check both references.

## Connect the GitHub repository

Once `site/` is on `main`, create a **Pages** project under **Workers & Pages** in Cloudflare. Choose Git integration and authorize access to `loopy-lim/yeoyu`. Use these settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | `site` |
| Build command | Leave empty |
| Build output directory | `.` (the site root) |

Open the assigned `*.pages.dev` address first. Check `/` and `/ko/` and follow the Android download link on each page. There is no GitHub Pages workflow or API token to configure in the repository.

## Attach the domain

1. In the Pages project, open **Custom domains → Set up a custom domain** and enter `yeoyu.ll3.kr`.
2. If the `ll3.kr` zone is in the same Cloudflare account, confirm the proposed CNAME record. Otherwise, after associating the domain in Pages, add `CNAME yeoyu → <assigned-project>.pages.dev` in the authoritative DNS zone. Use the project's actual hostname.
3. Wait until the custom domain shows **Active**, then open `https://yeoyu.ll3.kr/` and verify HTTPS and the release link. No apex record or nameserver change is needed for this subdomain.

See Cloudflare's [static HTML settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [custom domain instructions](https://developers.cloudflare.com/pages/configuration/custom-domains/).
