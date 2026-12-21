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
 ('through-the-looking-glass','lewis-carroll/through-the-looking-glass/john-tenniel','children','Medium','Through the Looking-Glass','Lewis Carroll',1871,'#2E3A8C','Alice steps through a mirror into a world laid out like a chessboard.'),
 ('the-wonderful-wizard-of-oz','l-frank-baum/the-wonderful-wizard-of-oz','children','Easy','The Wonderful Wizard of Oz','L. Frank Baum',1900,'#2E8C4A','Dorothy follows the yellow brick road to the Emerald City.'),
 ('the-story-of-doctor-dolittle','hugh-lofting/the-story-of-doctor-dolittle','children','Easy','The Story of Doctor Dolittle','Hugh Lofting',1920,'#8C6B2E','A doctor who can talk to animals sails to Africa.'),
 ('the-railway-children','e-nesbit/the-railway-children','children','Easy','The Railway Children','E. Nesbit',1906,'#7A3A2E','Three children move to the country and make friends with the railway.'),
 ('five-children-and-it','e-nesbit/five-children-and-it','children','Easy','Five Children and It','E. Nesbit',1902,'#B08A2E','A grumpy sand-fairy grants one wish a day.'),
 ('the-princess-and-the-goblin','george-macdonald/the-princess-and-the-goblin','children','Medium','The Princess and the Goblin','George MacDonald',1872,'#5A3A7A','Princess Irene and Curdie the miner boy outwit the goblins.'),
 ('anne-of-green-gables','l-m-montgomery/anne-of-green-gables','children','Medium','Anne of Green Gables','L. M. Montgomery',1908,'#3A7A3A','A talkative red-haired orphan finds a home on a farm.'),
 ('little-women','louisa-may-alcott/little-women','children','Medium','Little Women','Louisa May Alcott',1868,'#8C3A5A','Meg, Jo, Beth and Amy grow up during the American Civil War.'),
 ('the-adventures-of-tom-sawyer','mark-twain/the-adventures-of-tom-sawyer','children','Medium','The Adventures of Tom Sawyer','Mark Twain',1876,'#6B4A2E','A mischievous boy on the Mississippi River.'),
 ('the-water-babies','charles-kingsley/the-water-babies','children','Medium','The Water-Babies','Charles Kingsley',1863,'#2E6B8C','A young chimney sweep becomes a water-baby in a magical river.'),
 ('northanger-abbey','jane-austen/northanger-abbey','classics','Medium','Northanger Abbey','Jane Austen',1817,'#6B5A8C','A young reader of Gothic novels visits a real abbey.'),
 ('mansfield-park','jane-austen/mansfield-park','classics','Hard','Mansfield Park','Jane Austen',1814,'#5A6B4A','Shy Fanny Price grows up with her rich cousins.'),
 ('oliver-twist','charles-dickens/oliver-twist','classics','Medium','Oliver Twist','Charles Dickens',1838,'#4A3A2E','An orphan in London falls in with Fagin and his young thieves.'),
 ('a-tale-of-two-cities','charles-dickens/a-tale-of-two-cities','classics','Hard','A Tale of Two Cities','Charles Dickens',1859,'#7A2E2E','London and Paris in the time of the French Revolution.'),
 ('david-copperfield','charles-dickens/david-copperfield','classics','Hard','David Copperfield','Charles Dickens',1850,'#3A5A7A','Dickens\'s favourite: a boy\'s life from hard childhood to success.'),
 ('silas-marner','george-eliot/silas-marner','classics','Medium','Silas Marner','George Eliot',1861,'#7A6B4A','A lonely weaver loses his gold and finds a child.'),
 ('middlemarch','george-eliot/middlemarch','classics','Hard','Middlemarch','George Eliot',1871,'#4A4A6B','Life, love and ambition in an English country town.'),
 ('far-from-the-madding-crowd','thomas-hardy/far-from-the-madding-crowd','classics','Hard','Far from the Madding Crowd','Thomas Hardy',1874,'#5A7A3A','Bathsheba Everdene and her three very different suitors.'),
 ('tess-of-the-durbervilles','thomas-hardy/tess-of-the-durbervilles','classics','Hard',"Tess of the d'Urbervilles",'Thomas Hardy',1891,'#8C4A3A','A country girl\'s tragic life in Victorian Wessex.'),
 ('north-and-south','elizabeth-gaskell/north-and-south','classics','Hard','North and South','Elizabeth Gaskell',1855,'#3A4A5A','A southern girl moves to an industrial northern town.'),
 ('cranford','elizabeth-gaskell/cranford','classics','Medium','Cranford','Elizabeth Gaskell',1853,'#8C7A5A','Gentle, funny sketches of the ladies of a small English town.'),
 ('the-warden','anthony-trollope/the-warden','classics','Medium','The Warden','Anthony Trollope',1855,'#5A4A3A','A kind clergyman is caught up in a newspaper scandal.'),
 ('the-memoirs-of-sherlock-holmes','arthur-conan-doyle/the-memoirs-of-sherlock-holmes','mystery','Medium','The Memoirs of Sherlock Holmes','Arthur Conan Doyle',1894,'#3A2B3A','More cases, ending with Holmes\'s duel with Moriarty.'),
 ('the-return-of-sherlock-holmes','arthur-conan-doyle/the-return-of-sherlock-holmes','mystery','Medium','The Return of Sherlock Holmes','Arthur Conan Doyle',1905,'#2B3A3A','Holmes comes back, starting with The Empty House.'),
 ('the-valley-of-fear','arthur-conan-doyle/the-valley-of-fear','mystery','Medium','The Valley of Fear','Arthur Conan Doyle',1915,'#4A2B2B','A coded warning and a murder in a moated manor house.'),
 ('his-last-bow','arthur-conan-doyle/his-last-bow','mystery','Medium','His Last Bow','Arthur Conan Doyle',1917,'#2B2B4A','Later Holmes cases, ending with a wartime spy hunt.'),
 ('the-wisdom-of-father-brown','g-k-chesterton/the-wisdom-of-father-brown','mystery','Medium','The Wisdom of Father Brown','G. K. Chesterton',1914,'#3A3A2B','Twelve more puzzles for the quiet priest-detective.'),
 ('the-woman-in-white','wilkie-collins/the-woman-in-white','mystery','Hard','The Woman in White','Wilkie Collins',1859,'#6B6B7A','A mysterious woman in white on a moonlit road near London.'),
 ('trents-last-case','e-c-bentley/trents-last-case','mystery','Medium',"Trent's Last Case",'E. C. Bentley',1913,'#4A5A4A','An artist-detective investigates a millionaire\'s death.'),
 ('the-secret-agent','joseph-conrad/the-secret-agent','mystery','Hard','The Secret Agent','Joseph Conrad',1907,'#2B2B2B','Spies and anarchists in the back streets of London.'),
 ('around-the-world-in-eighty-days','jules-verne/around-the-world-in-eighty-days/george-makepeace-towle','adventure','Medium','Around the World in Eighty Days','Jules Verne',1873,'#2E7A8C','Phileas Fogg bets he can circle the globe in 80 days.'),
 ('the-three-musketeers','alexandre-dumas/the-three-musketeers/william-robson','adventure','Hard','The Three Musketeers','Alexandre Dumas',1844,'#3A4A8C','D\'Artagnan joins Athos, Porthos and Aramis. All for one!'),
 ('the-count-of-monte-cristo','alexandre-dumas/the-count-of-monte-cristo/chapman-and-hall','adventure','Hard','The Count of Monte Cristo','Alexandre Dumas',1844,'#1F3A3A','A wrongly jailed sailor escapes and plans his revenge.'),
 ('gullivers-travels','jonathan-swift/gullivers-travels','adventure','Hard',"Gulliver's Travels",'Jonathan Swift',1726,'#6B5A2E','Voyages to the land of tiny people, giants and talking horses.'),
 ('the-black-arrow','robert-louis-stevenson/the-black-arrow','adventure','Medium','The Black Arrow','Robert Louis Stevenson',1888,'#2B1F1F','Outlaws and knights in the Wars of the Roses.'),
 ('the-prisoner-of-zenda','anthony-hope/the-prisoner-of-zenda','adventure','Medium','The Prisoner of Zenda','Anthony Hope',1894,'#7A2E4A','An Englishman must pretend to be a kidnapped king.'),
 ('captain-blood','rafael-sabatini/captain-blood','adventure','Medium','Captain Blood','Rafael Sabatini',1922,'#8C1F1F','A doctor sold into slavery becomes a famous pirate.'),
 ('white-fang','jack-london/white-fang','adventure','Medium','White Fang','Jack London',1906,'#6B7A8C','A wild wolf-dog slowly learns to trust people.'),
 ('kim','rudyard-kipling/kim','adventure','Hard','Kim','Rudyard Kipling',1901,'#B0632A','An orphan boy travels India with a holy man, and joins the spy game.'),
 ('captains-courageous','rudyard-kipling/captains-courageous','adventure','Medium','Captains Courageous','Rudyard Kipling',1897,'#2E5A7A','A spoilt rich boy falls overboard and is saved by fishermen.'),
 ('the-adventures-of-huckleberry-finn','mark-twain/the-adventures-of-huckleberry-finn','adventure','Hard','The Adventures of Huckleberry Finn','Mark Twain',1884,'#5A4A2E','Huck and Jim float down the Mississippi on a raft.'),
 ('the-island-of-doctor-moreau','h-g-wells/the-island-of-doctor-moreau','scifi','Medium','The Island of Doctor Moreau','H. G. Wells',1896,'#3A5A3A','A shipwrecked man finds a scientist making animals into people.'),
 ('the-first-men-in-the-moon','h-g-wells/the-first-men-in-the-moon','scifi','Medium','The First Men in the Moon','H. G. Wells',1901,'#4A4A5A','Two Englishmen fly to the Moon and find who lives there.'),
 ('the-food-of-the-gods','h-g-wells/the-food-of-the-gods','scifi','Medium','The Food of the Gods','H. G. Wells',1904,'#7A8C2E','A new food makes everything that eats it grow huge.'),
 ('a-princess-of-mars','edgar-rice-burroughs/a-princess-of-mars','scifi','Medium','A Princess of Mars','Edgar Rice Burroughs',1912,'#A04A2E','John Carter wakes up on Mars among warring tribes.'),
 ('the-land-that-time-forgot','edgar-rice-burroughs/the-land-that-time-forgot','scifi','Medium','The Land That Time Forgot','Edgar Rice Burroughs',1918,'#4A6B2E','A submarine crew finds an island where dinosaurs still live.'),
 ('flatland','edwin-a-abbott/flatland','scifi','Hard','Flatland','Edwin A. Abbott',1884,'#2E2E6B','A square in a two-dimensional world discovers a third dimension.'),
 ('the-last-man','mary-shelley/the-last-man','scifi','Hard','The Last Man','Mary Shelley',1826,'#4A3A3A','A plague sweeps the world of the future.'),
 ('ghost-stories-of-m-r-james','m-r-james/short-fiction','horror','Medium','Ghost Stories','M. R. James',1904,'#2B2B3A','Classic English ghost stories, including "Oh, Whistle, and I\'ll Come to You".'),
 ('ghost-stories-of-e-f-benson','e-f-benson/ghost-stories','horror','Medium','Ghost Stories','E. F. Benson',1928,'#3A2B3A','Spooky tales from country houses and seaside towns.'),
 ('le-fanu-stories','j-sheridan-le-fanu/short-fiction','horror','Hard','Carmilla and Other Stories','J. Sheridan Le Fanu',1872,'#5A1F2E','Includes Carmilla, the vampire story that came before Dracula.'),
 ('uncle-silas','j-sheridan-le-fanu/uncle-silas','horror','Hard','Uncle Silas','J. Sheridan Le Fanu',1864,'#3A2E2E','A young heiress is sent to live with her sinister uncle.'),
 ('tales-of-edgar-allan-poe','edgar-allan-poe/short-fiction','horror','Hard','Tales of Mystery and Terror','Edgar Allan Poe',1845,'#1F1F2B','The Tell-Tale Heart, The Fall of the House of Usher and more.'),
 ('the-lady-of-the-barge','w-w-jacobs/the-lady-of-the-barge','horror','Medium','The Lady of the Barge','W. W. Jacobs',1902,'#4A5A6B','Short tales, including the famous horror story The Monkey\'s Paw.'),
 ('the-castle-of-otranto','horace-walpole/the-castle-of-otranto','horror','Hard','The Castle of Otranto','Horace Walpole',1764,'#5A4A4A','The very first Gothic novel: a cursed castle and a giant helmet.'),
 ('pygmalion','george-bernard-shaw/pygmalion','humour','Medium','Pygmalion','George Bernard Shaw',1913,'#C8102E','A professor bets he can teach a flower girl to speak like a duchess. Perfect for RP!'),
 ('arms-and-the-man','george-bernard-shaw/arms-and-the-man','humour','Medium','Arms and the Man','George Bernard Shaw',1894,'#6B4A3A','A comedy about a soldier who carries chocolates instead of bullets.'),
 ('an-ideal-husband','oscar-wilde/an-ideal-husband','humour','Medium','An Ideal Husband','Oscar Wilde',1895,'#7A5A8C','A politician\'s secret past comes back to haunt him.'),
 ('lady-windermeres-fan','oscar-wilde/lady-windermeres-fan','humour','Medium',"Lady Windermere's Fan",'Oscar Wilde',1892,'#8C5A6B','A fan, a birthday ball and a scandal in London society.'),
 ('a-woman-of-no-importance','oscar-wilde/a-woman-of-no-importance','humour','Medium','A Woman of No Importance','Oscar Wilde',1893,'#5A6B8C','Witty talk at a country-house party hides an old secret.'),
 ('saki-stories','saki/short-fiction','humour','Medium','Short Stories of Saki','Saki',1911,'#3A6B5A','Sharp, funny stories such as The Open Window.'),
 ('sunshine-sketches','stephen-leacock/sunshine-sketches-of-a-little-town','humour','Medium','Sunshine Sketches of a Little Town','Stephen Leacock',1912,'#C98A00','Gentle comedy about the people of a small lakeside town.'),
 ('a-midsummer-nights-dream','william-shakespeare/a-midsummer-nights-dream','humour','Hard',"A Midsummer Night's Dream",'William Shakespeare',1600,'#4A6B3A','Lovers, fairies and a man with a donkey\'s head in an enchanted wood.'),
 ('twelfth-night','william-shakespeare/twelfth-night','humour','Hard','Twelfth Night','William Shakespeare',1602,'#6B3A7A','Shipwrecked twins and a mix-up of love and disguise.'),
 ('much-ado-about-nothing','william-shakespeare/much-ado-about-nothing','humour','Hard','Much Ado About Nothing','William Shakespeare',1600,'#8C6B3A','Beatrice and Benedick trade insults, and fall in love.'),
 ('romeo-and-juliet','william-shakespeare/romeo-and-juliet','humour','Hard','Romeo and Juliet','William Shakespeare',1597,'#8C1F3A','Two young lovers from feuding families in Verona.'),
 ('hamlet','william-shakespeare/hamlet','humour','Hard','Hamlet','William Shakespeare',1603,'#2B2B3A','The Prince of Denmark seeks revenge for his father\'s murder.'),
 ('macbeth','william-shakespeare/macbeth','humour','Hard','Macbeth','William Shakespeare',1623,'#4A1F1F','Three witches, a prophecy and a murdered king.'),
 ('nonsense-books','edward-lear/nonsense-books','poetry','Easy','The Nonsense Books','Edward Lear',1846,'#C98A00','Limericks and silly songs, including The Owl and the Pussycat.'),
 ('shakespeare-poems','william-shakespeare/poetry','poetry','Hard',"Shakespeare's Sonnets and Poems",'William Shakespeare',1609,'#5A2E4A','All 154 sonnets, plus Venus and Adonis.'),
 ('wilde-poems','oscar-wilde/poetry','poetry','Medium','Poems of Oscar Wilde','Oscar Wilde',1881,'#3A5A6B','Including The Ballad of Reading Gaol.'),
 ('owen-poems','wilfred-owen/poetry','poetry','Medium','Poems of Wilfred Owen','Wilfred Owen',1920,'#5A5A4A','Poems of the First World War, including Dulce et Decorum Est.'),
 ('idylls-of-the-king','alfred-lord-tennyson/idylls-of-the-king','poetry','Hard','Idylls of the King','Alfred, Lord Tennyson',1885,'#4A3A6B','King Arthur and his knights, told in verse.'),
 ('gray-poems','thomas-gray/poetry','poetry','Hard','Poems of Thomas Gray','Thomas Gray',1768,'#6B6B4A','Including the famous Elegy Written in a Country Churchyard.'),
 ('arnold-poems','matthew-arnold/poetry','poetry','Hard','Poems of Matthew Arnold','Matthew Arnold',1867,'#3A4A4A','Including Dover Beach.'),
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
