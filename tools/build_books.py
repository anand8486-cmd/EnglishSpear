"""Build the Read Aloud books (books/*.json) from Standard Ebooks.

Standard Ebooks (https://standardebooks.org) releases its editions into the public
domain. Only authors who died before 1964 are used. Run from the repository root:

    pip install beautifulsoup4 lxml
    python3 tools/build_books.py

It downloads each book's single-page edition, splits it into chapters and paragraphs,
and prints the BOOKS list to paste into index.html.
"""
import json, os, urllib.request, time
import re, warnings
from bs4 import BeautifulSoup, XMLParsedAsHTMLWarning, NavigableString, Tag
warnings.filterwarnings('ignore', category=XMLParsedAsHTMLWarning)

def clean(t):
    t = t.replace('\u2060', '').replace('\u00ad', '').replace('\u200b', '')
    return re.sub(r'\s+', ' ', t).strip()

def heading_text(node):
    for a in node.find_all('a', attrs={'epub:type': re.compile('noteref')}): a.decompose()
    for c in node.children:
        if isinstance(c, Tag) and c.name in ('h2', 'h3', 'h4', 'h5', 'h6', 'hgroup', 'header'):
            if c.name == 'header':
                h = c.find(['h2', 'h3', 'h4', 'h5', 'h6', 'hgroup'])
                if not h: continue
                c = h
            if c.name == 'hgroup':
                parts = [clean(x.get_text(' ')) for x in c.find_all(['h2', 'h3', 'h4', 'h5', 'h6', 'p'])]
                parts = [p for p in parts if p]
                return '. '.join(parts), c
            return clean(c.get_text(' ')), c
    return '', None

def para_text(el):
    for a in el.find_all('a', attrs={'epub:type': re.compile('noteref')}): a.decompose()
    for br in el.find_all('br'): br.replace_with(' ')
    return clean(el.get_text(''))

def table_rows(tbl):
    out = []
    for tr in tbl.find_all('tr'):
        tds = tr.find_all('td', recursive=False)
        if not tds: continue
        who = clean(tds[0].get_text(' ')) if len(tds) > 1 else ''
        line = para_text(tds[-1])
        if not line: continue
        if not who and tds[-1].find('i', attrs={'epub:type': re.compile('stage-direction')}) and len(clean(tds[-1].get_text())) == len(line):
            continue  # a row that is only a stage direction
        out.append((who + ': ' if who else '') + line)
    return out

ROMAN = re.compile(r'^[IVXLC]+\.?$|^\d+\.?$')

def walk(node, path, chapters, order):
    key = None
    def add(text):
        nonlocal key
        if not text: return
        if key is None:
            parts = [p for p in path if p]
            # "Chapter I" for a bare number on its own; otherwise join the path
            title = ''
            for p in parts:
                if title and ROMAN.match(p): title = title + ', ' + p.rstrip('.')
                elif ROMAN.match(p): title = 'Chapter ' + p.rstrip('.')
                else: title = (title + ': ' + p) if title and not title.startswith('Chapter ') else (title + '. ' + p if title else p)
            key = len(chapters)
            chapters.append({'title': title or 'Part ' + str(key + 1), 'paras': []})
        chapters[key]['paras'].append(text)
    head, hnode = heading_text(node)
    for c in node.children:
        if not isinstance(c, Tag) or c is hnode: continue
        if c.name in ('section', 'article'):
            h, _ = heading_text(c)
            walk(c, path + [h], chapters, order)
            key = None  # text after a sub-section starts a new chapter
        elif c.name in ('p',):
            add(para_text(c))
        elif c.name in ('blockquote', 'div'):
            ps = c.find_all('p')
            if ps:
                for p in ps: add(para_text(p))
            else: add(para_text(c))
        elif c.name == 'table':
            for r in table_rows(c): add(r)
        elif c.name in ('ul', 'ol'):
            for li in c.find_all('li'): add(para_text(li))

def convert(path, skip_titles=()):
    s = open(path, encoding='utf-8').read()
    s = re.sub(r'src="data:[^"]*"', '', s)
    soup = BeautifulSoup(s, 'lxml')
    chapters = []
    for top in soup.body.find_all(['section', 'article'], recursive=True):
        t = top.get('epub:type') or ''
        if 'bodymatter' not in t: continue
        if top.find_parent(['section', 'article']) and 'bodymatter' in (top.find_parent(['section', 'article']).get('epub:type') or ''): continue
        h, _ = heading_text(top)
        if 'halftitlepage' in t: continue
        walk(top, [h], chapters, None)
    chapters = [c for c in chapters if c['paras'] and c['title'] not in skip_titles]
    merged = []
    for c in chapters:
        if merged and merged[-1]['title'] == c['title']: merged[-1]['paras'] += c['paras']
        else: merged.append(c)
    return merged
    return chapters

OUT = 'books/'
CACHE = '/tmp/standard-ebooks/'
# slug, SE path, genre, level, title, author, year, colour, about
B = [
 ('beatrix-potter-tales','beatrix-potter/short-fiction','children','Easy','Peter Rabbit and Other Tales','Beatrix Potter',1902,'#3D6B4A','Peter Rabbit, Squirrel Nutkin, Jemima Puddle-Duck and more.'),
 ('just-so-stories','rudyard-kipling/just-so-stories','children','Easy','Just So Stories','Rudyard Kipling',1902,'#B0632A','How the camel got his hump, and other playful tales.'),
 ('the-happy-prince-and-other-stories','oscar-wilde/childrens-stories','children','Easy','The Happy Prince and Other Stories','Oscar Wilde',1888,'#C98A00','Nine fairy tales, including The Selfish Giant.'),
 ('alice-in-wonderland','lewis-carroll/alices-adventures-in-wonderland/john-tenniel','children','Medium',"Alice's Adventures in Wonderland",'Lewis Carroll',1865,'#23408F','Alice falls down a rabbit-hole into a world of nonsense.'),
 ('the-wind-in-the-willows','kenneth-grahame/the-wind-in-the-willows','children','Medium','The Wind in the Willows','Kenneth Grahame',1908,'#5B4A1F','Mole, Rat, Badger and the reckless Mr. Toad by the river.'),
 ('peter-and-wendy','j-m-barrie/peter-and-wendy','children','Medium','Peter Pan (Peter and Wendy)','J. M. Barrie',1911,'#2E6B5E','The boy who would not grow up, and a trip to Neverland.'),
 ('the-secret-garden','frances-hodgson-burnett/the-secret-garden','children','Medium','The Secret Garden','Frances Hodgson Burnett',1911,'#4A7A2E','A lonely girl finds a locked garden in Yorkshire.'),
 ('black-beauty','anna-sewell/black-beauty','children','Medium','Black Beauty','Anna Sewell',1877,'#2B2B2B','The life of a horse in Victorian England, told by the horse.'),
 ('the-jungle-book','rudyard-kipling/the-jungle-book','children','Medium','The Jungle Book','Rudyard Kipling',1894,'#3F6B2B','Mowgli, raised by wolves, with Baloo and Bagheera.'),
 ('grimms-fairy-tales','jacob-grimm_wilhelm-grimm/household-tales/margaret-hunt','children','Medium',"Grimms' Fairy Tales",'Jacob and Wilhelm Grimm',1812,'#6B2E4A','Over 200 tales: Hansel and Gretel, Rapunzel, Snow-White and more.'),
 ('pride-and-prejudice','jane-austen/pride-and-prejudice','classics','Medium','Pride and Prejudice','Jane Austen',1813,'#7A2E3B','Elizabeth Bennet and the proud Mr. Darcy.'),
 ('a-christmas-carol','charles-dickens/a-christmas-carol','classics','Medium','A Christmas Carol','Charles Dickens',1843,'#1F4D3A','Three ghosts visit the miserly Ebenezer Scrooge.'),
 ('emma','jane-austen/emma','classics','Hard','Emma','Jane Austen',1815,'#8C4A6B',"A clever young woman who loves to arrange other people's marriages."),
 ('sense-and-sensibility','jane-austen/sense-and-sensibility','classics','Hard','Sense and Sensibility','Jane Austen',1811,'#4A5A8C','Two sisters, one sensible and one romantic, find love.'),
 ('persuasion','jane-austen/persuasion','classics','Hard','Persuasion','Jane Austen',1817,'#2E5E6B','Anne Elliot meets again the man she was persuaded to refuse.'),
 ('great-expectations','charles-dickens/great-expectations','classics','Hard','Great Expectations','Charles Dickens',1861,'#5A3A2B','Pip, an orphan, is raised up to become a gentleman.'),
 ('jane-eyre','charlotte-bronte/jane-eyre','classics','Hard','Jane Eyre','Charlotte Brontë',1847,'#6B3A5A','A governess, Mr. Rochester, and a secret at Thornfield Hall.'),
 ('wuthering-heights','emily-bronte/wuthering-heights','classics','Hard','Wuthering Heights','Emily Brontë',1847,'#3A4A5A','Wild love and revenge on the Yorkshire moors.'),
 ('adventures-of-sherlock-holmes','arthur-conan-doyle/the-adventures-of-sherlock-holmes','mystery','Medium','The Adventures of Sherlock Holmes','Arthur Conan Doyle',1892,'#2B2B3A','Twelve cases for the great detective and Dr. Watson.'),
 ('the-hound-of-the-baskervilles','arthur-conan-doyle/the-hound-of-the-baskervilles','mystery','Medium','The Hound of the Baskervilles','Arthur Conan Doyle',1902,'#3A2B1F','A ghostly hound haunts a family on Dartmoor.'),
 ('a-study-in-scarlet','arthur-conan-doyle/a-study-in-scarlet','mystery','Medium','A Study in Scarlet','Arthur Conan Doyle',1887,'#8C2E2E','The very first Sherlock Holmes story.'),
 ('the-sign-of-the-four','arthur-conan-doyle/the-sign-of-the-four','mystery','Medium','The Sign of the Four','Arthur Conan Doyle',1890,'#4A3A6B','Stolen treasure, a secret pact and a chase on the Thames.'),
 ('the-innocence-of-father-brown','g-k-chesterton/the-innocence-of-father-brown','mystery','Medium','The Innocence of Father Brown','G. K. Chesterton',1911,'#3A3A2B','A quiet priest solves crimes by understanding people.'),
 ('the-moonstone','wilkie-collins/the-moonstone','mystery','Hard','The Moonstone','Wilkie Collins',1868,'#2E4A6B','A stolen Indian diamond: one of the first detective novels.'),
 ('treasure-island','robert-louis-stevenson/treasure-island','adventure','Medium','Treasure Island','Robert Louis Stevenson',1883,'#8C5A1F','Jim Hawkins, Long John Silver and a pirate treasure map.'),
 ('kidnapped','robert-louis-stevenson/kidnapped','adventure','Medium','Kidnapped','Robert Louis Stevenson',1886,'#4A5A2E','A young Scot is kidnapped and escapes across the Highlands.'),
 ('the-thirty-nine-steps','john-buchan/the-thirty-nine-steps','adventure','Medium','The Thirty-Nine Steps','John Buchan',1915,'#2B3A4A','Richard Hannay on the run from spies across Scotland.'),
 ('the-call-of-the-wild','jack-london/the-call-of-the-wild','adventure','Medium','The Call of the Wild','Jack London',1903,'#5A6B7A','Buck, a pet dog, becomes a sled dog in the Yukon.'),
 ('the-scarlet-pimpernel','baroness-orczy/the-scarlet-pimpernel','adventure','Medium','The Scarlet Pimpernel','Baroness Orczy',1905,'#A0182E','A secret English hero rescues people from the French Revolution.'),
 ('king-solomons-mines','h-rider-haggard/king-solomons-mines','adventure','Medium',"King Solomon's Mines",'H. Rider Haggard',1885,'#7A6B2E','Three men search Africa for a legendary diamond mine.'),
 ('the-man-who-was-thursday','g-k-chesterton/the-man-who-was-thursday','adventure','Medium','The Man Who Was Thursday','G. K. Chesterton',1908,'#4B2B5A','A poet-detective joins a secret council of anarchists in London.'),
 ('robinson-crusoe','daniel-defoe/the-life-and-adventures-of-robinson-crusoe','adventure','Hard','Robinson Crusoe','Daniel Defoe',1719,'#6B5A3A','A sailor survives for years alone on a desert island.'),
 ('the-time-machine','h-g-wells/the-time-machine','scifi','Medium','The Time Machine','H. G. Wells',1895,'#2E5A6B','An inventor travels to the year 802,701.'),
 ('the-war-of-the-worlds','h-g-wells/the-war-of-the-worlds','scifi','Medium','The War of the Worlds','H. G. Wells',1898,'#6B2E2E','Martians land in Surrey and attack England.'),
 ('the-invisible-man','h-g-wells/the-invisible-man','scifi','Medium','The Invisible Man','H. G. Wells',1897,'#5A5A6B','A scientist makes himself invisible, and cannot undo it.'),
 ('the-lost-world','arthur-conan-doyle/the-lost-world','scifi','Medium','The Lost World','Arthur Conan Doyle',1912,'#3A6B3A','Explorers find dinosaurs living on a South American plateau.'),
 ('frankenstein','mary-shelley/frankenstein','scifi','Hard','Frankenstein','Mary Shelley',1818,'#3A4A3A','A young scientist creates a living creature, with tragic results.'),
 ('dr-jekyll-and-mr-hyde','robert-louis-stevenson/the-strange-case-of-dr-jekyll-and-mr-hyde','horror','Medium','The Strange Case of Dr. Jekyll and Mr. Hyde','Robert Louis Stevenson',1886,'#2B1F2B','A respected doctor and his monstrous other self.'),
 ('the-picture-of-dorian-gray','oscar-wilde/the-picture-of-dorian-gray','horror','Hard','The Picture of Dorian Gray','Oscar Wilde',1890,'#5A2E4A','A portrait ages while its beautiful owner stays young.'),
 ('dracula','bram-stoker/dracula','horror','Hard','Dracula','Bram Stoker',1897,'#4A0F1A','The count from Transylvania comes to England.'),
 ('the-turn-of-the-screw','henry-james/the-turn-of-the-screw','horror','Hard','The Turn of the Screw','Henry James',1898,'#3A3A4A','A governess believes two children are haunted.'),
 ('three-men-in-a-boat','jerome-k-jerome/three-men-in-a-boat','humour','Medium','Three Men in a Boat','Jerome K. Jerome',1889,'#2E6B8C','Three friends and a dog take a comic trip up the Thames.'),
 ('the-importance-of-being-earnest','oscar-wilde/the-importance-of-being-earnest','humour','Medium','The Importance of Being Earnest','Oscar Wilde',1895,'#8C6B2E',"Wilde's comedy of false names, in three acts. Great for conversation."),
 ('lyrical-ballads','william-wordsworth_samuel-taylor-coleridge/lyrical-ballads','poetry','Medium','Lyrical Ballads','William Wordsworth and Samuel Taylor Coleridge',1798,'#6B7A2E','Including Tintern Abbey and The Rime of the Ancient Mariner.'),
 ('keats-poems','john-keats/poetry','poetry','Hard','Poems of John Keats','John Keats',1820,'#7A4A2E','Odes, sonnets and longer poems by the great Romantic poet.'),
 ('yeats-poems','w-b-yeats/poetry','poetry','Hard','Poems of W. B. Yeats','W. B. Yeats',1933,'#2E4A3A','From The Lake Isle of Innisfree to The Tower.'),
]
os.makedirs(CACHE, exist_ok=True)
cat = []
for slug, path, genre, level, title, author, year, colour, about in B:
    raw = CACHE + path.replace('/', '_') + '.html'
    if not os.path.exists(raw):
        req = urllib.request.Request('https://standardebooks.org/ebooks/' + path + '/text/single-page', headers={'User-Agent': 'read-aloud-book-builder'})
        open(raw, 'wb').write(urllib.request.urlopen(req, timeout=120).read())
        time.sleep(1)
    ch = convert(raw)
    assert ch, slug
    data = {'title': title, 'author': author, 'year': year, 'source': 'Standard Ebooks', 'url': 'https://standardebooks.org/ebooks/' + path, 'chapters': ch}
    json.dump(data, open(OUT + slug + '.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    cat.append(f"  {{ slug: '{slug}', genre: '{genre}', level: '{level}', title: {json.dumps(title, ensure_ascii=False)}, author: {json.dumps(author, ensure_ascii=False)}, year: {year}, colour: '{colour}', about: {json.dumps(about, ensure_ascii=False)} }}")
print('const BOOKS = [\n' + ',\n'.join(cat) + '\n];')
print(len(B), 'books')
