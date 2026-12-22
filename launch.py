"""Run once in this folder when the site moves to mainetimberframes.com:  python launch.py
It opens the site to search engines and swaps the preview address for the real one."""
import glob, os
PREVIEW, HOME = 'https://ronparkerjr.github.io/mainetimberframes/', 'https://mainetimberframes.com/'
NOTE = '<!-- Preview build: remove this line at launch so search engines can list the site -->\n'
for f in ['about.html', 'contact.html', 'design.html', 'construction.html', 'commercial.html', 'current.html']:  # forwards that only the preview needed
    if os.path.exists(f): os.remove(f)
for f in glob.glob('*.html'):
    s = open(f, encoding='utf8').read()
    robots = 'noindex' if f == '404.html' else 'index, follow, max-image-preview:large, max-snippet:-1'
    s = s.replace(NOTE, '').replace('content="noindex, nofollow"', f'content="{robots}"')
    s = s.replace(PREVIEW, HOME).replace('<base href="/mainetimberframes/">', '<base href="/">')
    open(f, 'w', encoding='utf8', newline='\n').write(s)
print('Ready. Commit and push, then submit', HOME + 'sitemap.xml', 'in Google Search Console and Bing Webmaster Tools.')
