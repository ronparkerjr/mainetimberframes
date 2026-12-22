# Maine Timber Frames

Website redesign preview: https://ronparkerjr.github.io/mainetimberframes/

Plain HTML, CSS and JavaScript with no build step. Edit a file, push to `main`, and GitHub Pages updates.

- `*.html`: one file per page. The header and footer are repeated in each.
- `assets/css/site.css`: all styles. Colors and type are variables at the top.
- `assets/js/timber.js`: the live 3D scenes (the barn raising and the mortise and tenon joint), written in WebGL with no libraries.
- `assets/js/site.js`: menus, animation controls, photo viewer and contact form.
- `assets/img`: logo and photographs. Each photograph has a small version ending in `-s`.
- `assets/fonts`: Marcellus and Alegreya Sans, SIL Open Font License.

## Before launch

- Remove the `noindex` line from every page.
- Change `https://ronparkerjr.github.io/mainetimberframes/` to the final domain, and delete the `<base>` line in `404.html`.
- The contact form opens the visitor's email app. Connect it to a form service if messages should be sent directly.
- Redirect the old addresses: `/design-services` to `/design.html`, `/timber-frame-construction` to `/construction.html`, `/about-us` to `/about.html`, `/contact-us` to `/contact.html`, `/commercial-structures` to `/commercial.html`, `/news` to `/current.html`.
