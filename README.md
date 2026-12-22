# Maine Timber Frames

Website redesign preview: https://ronparkerjr.github.io/mainetimberframes/

Plain HTML, CSS and JavaScript with no build step. Edit a file, push to `main`, and GitHub Pages updates.

- `*.html`: one file per page. The header and footer are repeated in each.
- `assets/css/site.css`: all styles. Colors and type are variables at the top.
- `assets/js/timber.js`: the live 3D scenes (the barn raising and the mortise and tenon joint), written in WebGL with no libraries.
- `assets/js/site.js`: menus, animation controls, photo viewer and contact form.
- `assets/img`: logo and photographs. Each photograph has a small version ending in `-s`.
- `assets/fonts`: Marcellus and Alegreya Sans, SIL Open Font License.

## Search

- Addresses match the current website (`/about-us`, `/design-services` and so on), so its search history carries over. `/news` forwards to `/current-projects`.
- Every page has its own title, description, canonical address and schema.org business data. `sitemap.xml`, `robots.txt` and `llms.txt` cover search engines and AI assistants.
- The preview is hidden from search engines on purpose, so it does not compete with the live site.

## Launch

1. Run `python launch.py` here once. It opens the site to search engines and switches every address to mainetimberframes.com.
2. Point the domain at the site, then submit `sitemap.xml` in Google Search Console and Bing Webmaster Tools.
3. The contact form opens the visitor's email app. Connect it to a form service if messages should be sent directly.
