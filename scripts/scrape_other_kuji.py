"""一番くじ以外のくじ（まずは Happyくじ）の取り込み（2026-12-27）。

一番くじの kuji / prizes とは別の表（other_kuji / other_prizes）に入れる。一番くじの画面や統計
（/data・取扱店・ランキング・X の投稿など、約35か所）に混ざらないようにするため。

取るのは事実だけ：くじの名前・作品名・発売日・値段・店・賞（等級・名前・全何種）。
説明文は取らない（説明文からは「全N種」の数字だけを読む）。出典として、ページに公式の商品ページへのリンクを出す。
画像は、一番くじと同じ運用にする（2026-12-27 オーナーが決めた）：画像のURLだけを記録し、サイトでは公式のサーバーから
そのまま表示する。画像そのものは保存しない。

公式サイト（h-kuji.com）への負担を小さくする：
- robots.txt で止められているのは /wp-admin/ だけ。検索エンジン向けに公開しているサイトマップから、くじのページを知る
- ふだんは、サイトマップの更新日（lastmod）が RECENT_DAYS 日以内のページだけを開く（新しいくじと、書き換えられたくじ）
- ページを開く間は REQUEST_INTERVAL 秒あける
- 最初の1回だけ --all で全部を開く

使い方:
  python scripts/scrape_other_kuji.py            # ふだん（毎日の取り込みの中で動く）
  python scripts/scrape_other_kuji.py --all      # 全部のページを開く（最初の1回）
  python scripts/scrape_other_kuji.py --dry-run  # 書き込まずに、読み取った中身を出すだけ
  python scripts/scrape_other_kuji.py --dry-run --only narumiya,haikyu2026
"""
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone

import requests
from bs4 import BeautifulSoup

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://jydztbogaxevxjsdjohy.supabase.co")
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

BRAND = "happy"
SITE = "https://www.h-kuji.com"
SITEMAP_URL = f"{SITE}/goods-sitemap.xml"
RECENT_DAYS = 3          # 1日1回の実行が2日止まっても拾えるように
REQUEST_INTERVAL = 2     # 秒
HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}


def sb_headers(prefer="return=minimal"):
    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": prefer,
    }


def fetch_sitemap():
    """[(slug, url, lastmod datetime | None)]"""
    res = requests.get(SITEMAP_URL, headers=HEADERS, timeout=30)
    res.raise_for_status()
    out = []
    for block in re.findall(r"<url>(.*?)</url>", res.text, re.S):
        loc = re.search(r"<loc>(?:<!\[CDATA\[)?\s*([^<\]\s]+)", block)
        if not loc:
            continue
        url = loc.group(1)
        m = re.match(re.escape(SITE) + r"/goods/([^/]+)/?$", url)
        if not m:
            continue
        lm = re.search(r"<lastmod>(?:<!\[CDATA\[)?\s*([^<\]\s]+)", block)
        lastmod = None
        if lm:
            try:
                lastmod = datetime.fromisoformat(lm.group(1).replace("Z", "+00:00"))
            except ValueError:
                pass
        out.append((m.group(1), url, lastmod))
    return out


def text_of(el):
    return re.sub(r"\s+", " ", el.get_text(" ", strip=True)).strip() if el else ""


def prize_image_url(cont):
    """賞のまとまりの最初の画像。300px 角の版があればそれを使う（一覧では 44px で出すため）"""
    section = cont.find_parent(class_="p-goodsPost__prize") or cont.parent
    img = section.select_one("img[data-selected-src]") if section else None
    if not img:
        return None
    for part in (img.get("data-selected-srcset") or "").split(","):
        bits = part.strip().split()
        if len(bits) == 2 and bits[1] == "300w":
            return bits[0]
    return img.get("data-selected-src")


def parse_goods(html, url):
    """くじのページから事実だけを読む。くじのページの形でないもの（名前も発売日の欄も無い）は None。
    賞がまだ載っていないくじは、prizes を空で返す（一番くじの取り込みと同じく、くじは記録する。2026-12-27）"""
    soup = BeautifulSoup(html, "html.parser")

    og = soup.select_one('meta[property="og:title"]')
    title = og["content"].strip() if og and og.get("content") else text_of(soup.select_one("h1"))
    title = re.sub(r"\s*[-|｜]\s*Happyくじ\s*$", "", title).strip()

    og_image = soup.select_one('meta[property="og:image"]')
    image_url = og_image["content"].strip() if og_image and og_image.get("content") else None

    series = text_of(soup.select_one(".p-goodsPost__series")) or None

    release_at = None
    m = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日", text_of(soup.select_one(".p-goodsPost__date")))
    if m:
        release_at = f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"

    price = None
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*円", text_of(soup.select_one(".p-goodsPost__price")))
    if m:
        price = int(float(m.group(1).replace(",", "")))

    # 「セブン-イレブン、イトーヨーカドー、ゆめタウン ※店舗により…」→ ※より前を「、」で分ける
    store_text = text_of(soup.select_one(".p-goodsPost__store")).split("※")[0]
    stores = [s.strip() for s in re.split(r"[、,，]", store_text) if s.strip()]
    stores = [re.sub(r"(など|等)$", "", s).strip() for s in stores]
    types = text_of(soup.select_one(".p-goodsPost__types"))
    if "オンライン" in types and not any("オンライン" in s for s in stores):
        stores.append("Happyくじオンライン")

    prizes = []
    seen = set()
    for cont in soup.select(".p-goodsPrize__cont"):
        tit = text_of(cont.select_one(".p-goodsPrize__tit"))
        if not tit:
            continue
        m = re.match(r"^(\S+?賞)\s*[：:]?\s*(.+)$", tit)
        grade, name = (m.group(1), m.group(2).strip()) if m else ("その他", tit)
        # 「A賞 〜が抽選で10名様に当たる！」のような告知は賞ではない（マンダロリアンで2つ目のA賞として入っていた、2026-12-28）
        if re.search(r"抽選で|名様に?当た", name):
            continue
        key = (grade, name)
        if key in seen:  # Last賞は2回出てくる
            continue
        seen.add(key)
        km = re.search(r"全\s*(\d+)\s*種", text_of(cont.select_one(".p-goodsPrize__desc")))
        prizes.append({
            "grade": grade,
            "name": name,
            "kinds": int(km.group(1)) if km else 1,
            "sort_order": len(prizes),
            "image_url": prize_image_url(cont),
        })

    if not title or (not prizes and not soup.select_one(".p-goodsPost__date")):
        return None
    return {
        "title": title,
        "series": series,
        "release_at": release_at,
        "price": price,
        "stores": stores,
        "source_url": url,
        "image_url": image_url,
        "prizes": prizes,
    }


def upsert_kuji(slug, data):
    """変わったときだけ書く（updated_at は revalidate-changed がページの作り直しに使う）。id を返す"""
    q = f"{SUPABASE_URL}/rest/v1/other_kuji?brand=eq.{BRAND}&slug=eq.{slug}&select=id,title,series,release_at,price,stores,source_url,image_url"
    res = requests.get(q, headers=sb_headers(), timeout=30)
    res.raise_for_status()
    rows = res.json()
    fields = {k: data[k] for k in ("title", "series", "release_at", "price", "stores", "source_url", "image_url")}
    now = datetime.now(timezone.utc).isoformat()
    if rows:
        row = rows[0]
        if all(row.get(k) == v for k, v in fields.items()):
            return row["id"], "same"
        r = requests.patch(
            f"{SUPABASE_URL}/rest/v1/other_kuji?id=eq.{row['id']}",
            headers=sb_headers(), json={**fields, "updated_at": now}, timeout=30,
        )
        r.raise_for_status()
        return row["id"], "updated"
    r = requests.post(
        f"{SUPABASE_URL}/rest/v1/other_kuji",
        headers=sb_headers("return=representation"),
        json={"brand": BRAND, "slug": slug, **fields}, timeout=30,
    )
    r.raise_for_status()
    return r.json()[0]["id"], "inserted"


def reconcile_prizes(kuji_id, prizes):
    """(等級, 名前) で突き合わせる。相場の列（auction_price_*）は消さずに残す"""
    res = requests.get(
        f"{SUPABASE_URL}/rest/v1/other_prizes?other_kuji_id=eq.{kuji_id}&select=id,grade,name,kinds,sort_order,image_url",
        headers=sb_headers(), timeout=30,
    )
    res.raise_for_status()
    existing = {(r["grade"], r["name"]): r for r in res.json()}
    scraped = {(p["grade"], p["name"]): p for p in prizes}
    ins = [p for k, p in scraped.items() if k not in existing]
    cols = ("kinds", "sort_order", "image_url")
    upd = [(existing[k], p) for k, p in scraped.items() if k in existing and tuple(existing[k][c] for c in cols) != tuple(p[c] for c in cols)]
    dele = [r for k, r in existing.items() if k not in scraped]
    if ins:
        r = requests.post(f"{SUPABASE_URL}/rest/v1/other_prizes", headers=sb_headers(),
                          json=[{"other_kuji_id": kuji_id, **p} for p in ins], timeout=30)
        r.raise_for_status()
    for ex, p in upd:
        r = requests.patch(f"{SUPABASE_URL}/rest/v1/other_prizes?id=eq.{ex['id']}", headers=sb_headers(),
                           json={c: p[c] for c in cols}, timeout=30)
        r.raise_for_status()
    for ex in dele:
        r = requests.delete(f"{SUPABASE_URL}/rest/v1/other_prizes?id=eq.{ex['id']}", headers=sb_headers(), timeout=30)
        r.raise_for_status()
    return f"賞 追加{len(ins)}/更新{len(upd)}/削除{len(dele)}"


def main():
    dry_run = "--dry-run" in sys.argv
    fetch_all = "--all" in sys.argv
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    if not dry_run and not SUPABASE_KEY:
        print("::error::SUPABASE_SERVICE_ROLE_KEY がありません（other_kuji に書き込めません）")
        sys.exit(1)

    print("Happyくじのサイトマップを読んでいます…")
    goods = fetch_sitemap()
    print(f"くじのページ：{len(goods)}件")
    # サイトマップが読めない・0件なら、サイトの作りが変わったとみなし、失敗で終える（GitHub からメールが届く）
    if not goods:
        print("::error::Happyくじのサイトマップに、くじのページが0件でした。サイトの作りが変わった可能性があります。")
        sys.exit(1)

    since = datetime.now(timezone.utc) - timedelta(days=RECENT_DAYS)
    if only:
        targets = [g for g in goods if g[0] in only]
    elif fetch_all:
        targets = goods
    else:
        targets = [g for g in goods if g[2] is None or g[2] >= since]
    print(f"開くページ：{len(targets)}件" + ("（全部）" if fetch_all else ""))

    ok, skipped, no_prizes, errors = 0, 0, 0, []
    for i, (slug, url, _) in enumerate(targets):
        if i:
            time.sleep(REQUEST_INTERVAL)
        try:
            res = requests.get(url, headers=HEADERS, timeout=30)
            res.raise_for_status()
            data = parse_goods(res.text, url)
            if data is None:
                print(f"- {slug}: くじのページの形でないので飛ばします")
                skipped += 1
                continue
            if not data["prizes"]:
                no_prizes += 1
            if dry_run:
                print(f"- {slug}: {data['title']}｜{data['series']}｜{data['release_at']}｜{data['price']}円｜{'、'.join(data['stores'])}")
                print(f"    画像: {data['image_url']}")
                for p in data["prizes"]:
                    print(f"    {p['grade']} {p['name']}（全{p['kinds']}種）{p['image_url'] or '画像なし'}")
                ok += 1
                continue
            kuji_id, state = upsert_kuji(slug, data)
            # 賞が0件のときは、賞を消さずに今のままにする（一番くじの取り込みと同じ。読み損ねで賞を消さないため）
            summary = reconcile_prizes(kuji_id, data["prizes"]) if data["prizes"] else "賞はまだ（今のまま）"
            print(f"- {slug}: {state}（id={kuji_id}、{summary}）")
            ok += 1
        except Exception as e:
            print(f"- {slug}: エラー（飛ばします）: {e}")
            errors.append(slug)

    print(f"\n読めた {ok}件（うち賞がまだ {no_prizes}件） / くじのページでない {skipped}件 / エラー {len(errors)}件")
    # 開いたページが全部エラーなら、読み方が合わなくなったとみなし、失敗で終える
    if targets and len(errors) == len(targets):
        print("::error::Happyくじのページがすべて読めませんでした。サイトの作りが変わった可能性があります。")
        sys.exit(1)
    # 3件以上読めたのに、どれも賞が0件なら、賞の読み方が合わなくなったとみなす（賞が載る前のくじは、ふつう1〜2件）
    if ok >= 3 and no_prizes == ok:
        print("::error::読めたHappyくじのページが、どれも賞が0件でした。賞の欄の作りが変わった可能性があります。")
        sys.exit(1)


if __name__ == "__main__":
    main()
