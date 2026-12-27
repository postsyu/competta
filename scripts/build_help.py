"""help/*.md からヘルプページ（public/help/*.html）を作る。

使い方:  pip install markdown  →  python3 scripts/build_help.py
生成した public/help/*.html はリポジトリに含めて公開する（ログイン不要で読める）。
画像は public/help/img/ に直接置く。
"""
import html
import pathlib
import re

import os

import markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'help'
OUT = ROOT / 'public' / 'help'

PAGES = {
    'organizer': '主催者向け',
    'player': '参加者向け',
    'manual': '利用マニュアル',
}

# 読み物（ゴルフコンペの進め方などの記事）。ナビは記事どうしを並べる
ARTICLES = {
    'live': '途中経過の見せ方',
    'kanji': '幹事の段取り',
    'annai': '案内文の例文',
    'rules': 'おまけルール集',
    'hyosho': '表彰式の台本',
}

# 読み物の（公開日, 更新日）。原稿の中身を直したら更新日も変える
DATES = {
    'live': ('2026-12-28', '2026-12-28'),
    'kanji': ('2026-11-29', '2026-12-28'),
    'annai': ('2026-12-28', '2026-12-28'),
    'rules': ('2026-11-29', '2026-12-28'),
    'hyosho': ('2026-12-28', '2026-12-28'),
}

# 読み物の一覧に出す見出しと説明
CARDS = {
    'live': ('離れた組とも盛り上がる、途中経過の見せ方', '英語禁止ホールとニアピン・ドラコンで、実際に盛り上がった場面から'),
    'kanji': ('ゴルフコンペ幹事の段取りガイド', '2か月前の準備から当日の進行、後日のお礼まで'),
    'annai': ('そのまま使える案内文の例文集', 'お誘い、出欠の確認、組合せ、前日、お礼'),
    'rules': ('コンペを盛り上げる「おまけ」ルール集', 'ドラコン・ニアピン・オリンピック・罰ゲーム'),
    'hyosho': ('表彰式の進め方と司会の台本', '発表の順番、読み上げる言葉、困ったときの決め方'),
}

TEMPLATE = """<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#1f6f43">
<meta name="description" content="{desc}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>⛳</text></svg>">
<title>{title}｜Competta ゴルフコンペの記録サービス</title>
<style>
:root {{ --green:#1f6f43; --green-soft:#e7f3ec; --bg:#f4f6f4; --text:#1c2420; --muted:#6b766f; --line:#dfe5e1; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--text); line-height:1.75; -webkit-text-size-adjust:100%;
  font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif; }}
.bar {{ position:sticky; top:0; z-index:5; display:flex; align-items:center; gap:8px;
  padding:calc(8px + env(safe-area-inset-top)) 12px 8px; background:var(--green); color:#fff; overflow-x:auto; }}
.bar .logo {{ font-size:1.4rem; margin-right:auto; border:0; padding:0 4px; }}
.bar a {{ color:#fff; text-decoration:none; font-weight:600; font-size:.88rem; padding:6px 12px;
  border-radius:999px; border:1px solid rgba(255,255,255,.5); white-space:nowrap; }}
.bar a.on {{ background:#fff; color:var(--green); border-color:#fff; }}
main {{ max-width:720px; margin:0 auto; padding:16px 16px 48px; }}
h1 {{ font-size:1.45rem; line-height:1.4; margin:8px 0 12px; }}
h1:not(:first-child) {{ margin-top:40px; padding-top:16px; border-top:3px solid var(--green); }}
h2 {{ font-size:1.15rem; margin:32px 0 8px; padding-left:10px; border-left:5px solid var(--green); }}
h3 {{ font-size:1.02rem; margin:24px 0 6px; }}
a {{ color:var(--green); }}
img {{ width:100%; height:auto; border-radius:12px; margin:12px 0 0; display:block; }}
img + em, p > em:only-child {{ display:block; color:var(--muted); font-size:.85rem; font-style:normal; margin-top:6px; }}
table {{ width:100%; border-collapse:collapse; margin:12px 0; font-size:.9rem; background:#fff; border-radius:10px; overflow:hidden; }}
th, td {{ padding:8px 10px; border-bottom:1px solid var(--line); text-align:left; vertical-align:top; }}
th {{ background:var(--green-soft); white-space:nowrap; }}
td:first-child {{ white-space:nowrap; }}
.table-wrap {{ overflow-x:auto; }}
ul, ol {{ padding-left:1.4em; }}
li {{ margin:4px 0; }}
.toc {{ background:#fff; border-radius:12px; padding:12px 16px; margin:16px 0; }}
.toc ul {{ margin:0; padding-left:1.1em; }}
.toc > ul > li > a {{ font-weight:700; }}
footer, .foot {{ text-align:center; font-size:.85rem; margin-top:16px; }}
.foot a {{ color:var(--muted); }}
.hub {{ display:grid; gap:12px; margin:16px 0; }}
.hub a {{ display:block; background:#fff; border-radius:12px; padding:16px; text-decoration:none; color:var(--text); border:1px solid var(--line); }}
.hub strong {{ display:block; color:var(--green); font-size:1.05rem; margin-bottom:4px; }}
blockquote {{ margin:16px 0; padding:12px 16px; background:#fff7e0; border-left:5px solid #e0a800; border-radius:8px; }}
blockquote p {{ margin:0; }}
.ad {{ margin:32px 0 0; min-height:120px; }}
.ad small {{ display:block; color:var(--muted); font-size:.75rem; }}
.byline {{ color:var(--muted); font-size:.85rem; margin:0 0 16px; }}
pre {{ background:#fff; border:1px solid var(--line); border-radius:10px; padding:12px 14px; white-space:pre-wrap; overflow-wrap:anywhere; font-size:.9rem; line-height:1.7; }}
pre code {{ font-family:inherit; }}
.back {{ display:block; text-align:center; margin:40px 0 0; padding:14px; background:var(--green); color:#fff;
  border-radius:12px; font-weight:700; text-decoration:none; }}
</style>
</head>
<body>
<nav class="bar">
  <a class="logo" href="/">⛳ Competta</a>
  {nav}
</nav>
<main>
{body}
{ad}
<a class="back" href="/">Competta のトップへ</a>
<p class="foot"><a href="/about">運営者について</a>　<a href="/terms">利用規約</a>　<a href="/privacy">プライバシーポリシー</a></p>
</main>
</body>
</html>
"""


def toc_html(tokens) -> str:
    """目次を作る。先頭の見出し（ページのタイトル）自体は載せず、その下の節から並べる"""
    def items(ts):
        return ''.join(
            f'<li><a href="#{t["id"]}">{t["name"]}</a>' + (f'<ul>{items(t["children"])}</ul>' if t['children'] else '') + '</li>'
            for t in ts
        )
    if not tokens:
        return ''
    first, rest = tokens[0], tokens[1:]
    return '<ul>' + items(first['children']) + items(rest) + '</ul>'


def finish(page: str, path: str) -> str:
    """公開用の仕上げ：ヘルプ内のリンクを拡張子なしの URL にそろえ（.html はリダイレクトになるため）、
    検索エンジン向けに正規の URL（canonical）を入れる"""
    page = re.sub(r'href="([a-z]+)\.html(#[^"]*)?"', lambda m: f'href="{m.group(1)}{m.group(2) or ""}"', page)
    return page.replace('</head>', f'<link rel="canonical" href="{SITE}{path}">\n</head>', 1)


def cards_html(names) -> str:
    return '<div class="hub">\n' + '\n'.join(
        f'<a href="{n}.html"><strong>{html.escape(CARDS[n][0])}</strong>{html.escape(CARDS[n][1])}</a>' for n in names
    ) + '\n</div>'


def build(name: str, title: str) -> None:
    md = markdown.Markdown(extensions=['tables', 'toc', 'attr_list', 'fenced_code'], extension_configs={'toc': {'toc_depth': '1-2'}})
    body = md.convert((SRC / f'{name}.md').read_text(encoding='utf-8'))
    # 横に長い表はスクロールできるように包む
    body = re.sub(r'<table>', '<div class="table-wrap"><table>', body).replace('</table>', '</table></div>')
    # 長いマニュアルは最初の見出しの直後に目次を入れる
    if name == 'manual':
        body = body.replace('</h1>', '</h1>\n<div class="toc"><strong>目次</strong>' + toc_html(md.toc_tokens) + '</div>', 1)
    if name in ARTICLES:
        # 見出しの直後に書き手と日付、本文の最後にほかの読み物を入れる
        pub, upd = DATES[name]
        jp = lambda d: '{}年{}月{}日'.format(*map(int, d.split('-')))
        line = f'文：<a href="/about">Competta運営事務局</a>　公開：<time datetime="{pub}">{jp(pub)}</time>'
        if upd != pub:
            line += f'　更新：<time datetime="{upd}">{jp(upd)}</time>'
        body = body.replace('</h1>', f'</h1>\n<p class="byline">{line}</p>', 1)
        body += '\n<h2>ほかの読み物</h2>\n' + cards_html([n for n in ARTICLES if n != name])
    group = ARTICLES if name in ARTICLES else PAGES
    nav = ' '.join(
        f'<a href="{n}.html"{" class=on" if n == name else ""}>{html.escape(t)}</a>' for n, t in group.items()
    )
    desc = DESCRIPTIONS.get(name, '')
    (OUT / f'{name}.html').write_text(
        finish(TEMPLATE.format(title=html.escape(CARDS[name][0] if name in CARDS else title), nav=nav, body=body, desc=html.escape(desc), ad=ad_html()),
               f'/help/{name}'), encoding='utf-8')


# 広告（要件定義書 9章）：ADSENSE_CLIENT と ADSENSE_SLOT を環境変数で渡して実行したときだけ本文の下に入れる
ADSENSE_CLIENT = os.environ.get('ADSENSE_CLIENT', '').strip()
ADSENSE_SLOT = os.environ.get('ADSENSE_SLOT', '').strip()


def ad_html() -> str:
    if not (re.fullmatch(r'ca-pub-\d{10,20}', ADSENSE_CLIENT) and re.fullmatch(r'\d{6,20}', ADSENSE_SLOT)):
        return ''
    return (f'<aside class="ad"><small>広告</small>'
            f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={ADSENSE_CLIENT}" crossorigin="anonymous"></script>'
            f'<ins class="adsbygoogle" style="display:block" data-ad-client="{ADSENSE_CLIENT}" data-ad-slot="{ADSENSE_SLOT}" '
            f'data-ad-format="auto" data-full-width-responsive="true"></ins>'
            f'<script>(adsbygoogle = window.adsbygoogle || []).push({{}});</script></aside>')


DESCRIPTIONS = {
    'index': 'Competta（コンペッタ）の使い方。主催者向け・参加者向けのクイックガイドと利用マニュアル。',
    'organizer': 'Competta の主催者（幹事）向けクイックガイド。Googleでログインしてコンペを作り、参加者の名前を貼り付けて、招待URLをLINEで送るまで。',
    'player': 'Competta の参加者向けクイックガイド。招待URLを開いて名前を選び、罰ゲーム・ドラコン・ニアピン・オリンピックを入力する方法。',
    'manual': 'Competta の利用マニュアル。参加者の入力方法、オリンピックのルール、主催者のコンペ設定、データの保存期間まで。',
    'kanji': 'ゴルフコンペの幹事をはじめて任された人へ。日程とコース選び、案内と出欠、組合せ、賞品、当日の進行、表彰式までの段取りを順番に解説。',
    'live': '英語禁止ホールの回数や、ニアピン・ドラコンの今のトップをラウンド中に共有すると、離れた組とも盛り上がれます。実際のコンペでの場面と、取り入れるコツ、気配りを紹介。',
    'annai': 'ゴルフコンペの案内文の例文集。お誘いと出欠の確認、組合せとルール、前日の確認、お礼まで、LINEやメールに貼り付けて使えます。',
    'hyosho': 'ゴルフコンペの表彰式の進め方。準備すること、発表の順番、そのまま読める司会の台本、同点や重複受賞の決め方をまとめました。',
    'rules': 'ドラコン・ニアピン・オリンピック・罰ゲームなど、ゴルフコンペを盛り上げる「おまけ」のルールと、当日もめないための決め方。',
}

SITE = 'https://golfcompetta.com'


def build_index() -> None:
    body = '''<h1>Competta の使い方</h1>
<p>ゴルフコンペの罰ゲーム・ドラコン・ニアピン・オリンピックを、参加者みんなのスマホで記録して共有する無料のサービスです。</p>
<div class="hub">
<a href="organizer.html"><strong>主催者（幹事）向けクイックガイド</strong>コンペを作って、招待URLをLINEで送るまで</a>
<a href="player.html"><strong>参加者向けクイックガイド</strong>招待URLを開いて、名前を選んで入力するまで</a>
<a href="manual.html"><strong>利用マニュアル</strong>すべての機能と、困ったときの対処</a>
</div>
<h2>触って試す</h2>
<div class="hub">
<a href="/demo"><strong>登録せずに試せるサンプルコンペ</strong>入力・ダッシュボード・表彰式を、架空のコンペで動かせます</a>
</div>
<h2 id="articles">読み物</h2>
''' + cards_html(ARTICLES)
    nav = ' '.join(f'<a href="{n}.html">{html.escape(t)}</a>' for n, t in PAGES.items())
    (OUT / 'index.html').write_text(
        finish(TEMPLATE.format(title='使い方', nav=nav, body=body, desc=html.escape(DESCRIPTIONS['index']), ad=''),
               '/help/'), encoding='utf-8')
    # 以前のリンク（/help/quick.html）からも開けるように残す
    (OUT / 'quick.html').write_text('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=./"><link rel="canonical" href="./"><a href="./">使い方</a>', encoding='utf-8')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for n, t in {**PAGES, **ARTICLES}.items():
        build(n, t)
    build_index()
    # 検索エンジン向けのサイトマップ（ログイン不要で読めるページだけ）
    urls = ['/', '/demo', '/help/', *[f'/help/{n}' for n in {**PAGES, **ARTICLES}], '/about', '/terms', '/privacy']
    (ROOT / 'public' / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'  <url><loc>{SITE}{u}</loc></url>\n' for u in urls) + '</urlset>\n', encoding='utf-8')
    print('built', sorted(p.name for p in OUT.iterdir()))
