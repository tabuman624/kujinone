"""
景品の参考価格を取得して Supabase に保存する。
戦略:
  1. 駿河屋で検索 → 1件目のタイトルが関連していれば採用
  2. 未取得 or 無関係 → Yahoo! ショッピング API でフォールバック
  3. それでも取得できなければスキップ（次の番の日に再試行）
market_price が未設定（NULL）の賞のみ処理するため、毎日実行しても安全。

毎日試すのは、発売から60日以内と、14日以内に発売するくじの賞だけ。ほかは週に1回、くじの番号で曜日を分けて試す
（2026-12-30）。未設定の賞は約730件あり、全部を毎日試すと約32分かかっていた。半分近くは発売から3か月以上たって、
毎日試しても見つからない賞だった。リポジトリを非公開にすると、Actions の無料の時間（月2,000分）に収める必要がある。
"""
import os
import re
import unicodedata
import time
from datetime import date, datetime, timedelta, timezone
from statistics import median
from typing import Optional
import requests
from bs4 import BeautifulSoup
from urllib.parse import quote

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://jydztbogaxevxjsdjohy.supabase.co")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp5ZHp0Ym9nYXhldnhqc2Rqb2h5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3MDg5NzQsImV4cCI6MjA5NDI4NDk3NH0.9X1C_EwKKXk0h_g0ONNLT53BZctO9zu7o-2oLlZbl2s")
YAHOO_APP_ID = os.environ.get("YAHOO_APP_ID", "")

SB_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
}
WEB_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}

# ¥500 など下限ぎりぎりのノイズを避けるため、実用上あり得ない価格帯を除外
PRICE_MIN = 500
PRICE_MAX = 200_000


# 毎日試す範囲（発売日からの日数）。この外の賞は週に1回だけ試す
JST = timezone(timedelta(hours=9))
DAILY_PAST_DAYS = 60
DAILY_AHEAD_DAYS = 14


# ─── Supabase ───────────────────────────────────────────────────────────────

def get_kuji_rows() -> list:
    """kuji テーブルの id・title・release_at"""
    res = requests.get(
        f"{SUPABASE_URL}/rest/v1/kuji?select=id,title,release_at",
        headers=SB_HEADERS,
    )
    return res.json() if res.status_code == 200 else []


def pick_today(prizes: list, release_dates: dict, today: date) -> list:
    """今日試す賞。発売から60日以内・14日以内に発売・発売日なしは毎日、ほかは kuji_id を7で割った余りが今日の曜日のときだけ"""
    picked = []
    for p in prizes:
        ra = release_dates.get(p["kuji_id"])
        if not ra:
            picked.append(p)
            continue
        days = (today - date.fromisoformat(ra[:10])).days
        if -DAILY_AHEAD_DAYS <= days <= DAILY_PAST_DAYS or p["kuji_id"] % 7 == today.weekday():
            picked.append(p)
    return picked


def get_unpriced_prizes():
    """market_price が未設定の賞を取得"""
    res = requests.get(
        f"{SUPABASE_URL}/rest/v1/prizes"
        f"?market_price=is.null"
        f"&select=id,name,grade,kuji_id"
        f"&order=kuji_id.asc",
        headers=SB_HEADERS,
    )
    return res.json() if res.status_code == 200 else []


def get_siblings(kuji_id: int, cache: dict) -> list:
    """同じくじの賞の (等級, 賞の名前)。出品がどの賞のものかを確かめるのに使う（2026-12-28）"""
    if kuji_id not in cache:
        res = requests.get(f"{SUPABASE_URL}/rest/v1/prizes?kuji_id=eq.{kuji_id}&select=grade,name", headers=SB_HEADERS)
        rows = res.json() if res.status_code == 200 else []
        cache[kuji_id] = [(r.get("grade") or "", extract_item_name(r["name"])) for r in rows]
    return cache[kuji_id]


def update_market_price(prize_id: int, price: int) -> bool:
    from datetime import datetime, timezone
    res = requests.patch(
        f"{SUPABASE_URL}/rest/v1/prizes?id=eq.{prize_id}",
        headers=SB_HEADERS,
        json={
            "market_price": price,
            "market_price_updated_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    return res.status_code in [200, 204]


# ─── キーワード生成 ─────────────────────────────────────────────────────────

def extract_item_name(prize_name: str) -> str:
    return re.sub(r'^[A-ZＡ-Ｚa-z\w]*賞\s*', '', prize_name).strip() or prize_name


def build_search_keyword(prize_name: str, kuji_title: str, grade: str) -> str:
    """
    検索キーワードを組み立てる。
    例: "一番くじ ドラゴンボール A賞 孫悟空フィギュア"
    - 「一番くじ」を先頭に付けて汎用商品との混入を防ぐ
    - 賞名（A賞など）を含めることで同くじ内の別商品との混同を防ぐ
      （賞の名前には記号が入っていないので、prizes.grade を使う。2026-11-28）
    """
    item_name = extract_item_name(prize_name)

    title_words = re.sub(r'^一番くじ\s*', '', kuji_title).strip()
    title_prefix = title_words.split()[0] if title_words else ''

    prefix = f"一番くじ {title_prefix}" if title_prefix else "一番くじ"
    # 賞名があればキーワードに含める
    if grade:
        return f"{prefix} {grade} {item_name}".strip()
    return f"{prefix} {item_name}".strip()


# ─── タイトル関連度チェック ──────────────────────────────────────────────────

def is_relevant(keyword: str, result_title: str, threshold: float = 0.35) -> bool:
    """
    検索キーワードの単語と検索結果タイトルの単語がどれだけ重なるかで関連度を判定。
    threshold: 0.35 = キーワード単語の35%以上が結果タイトルに含まれていれば OK
    """
    kw_words = set(re.split(r'[\s　・・「」【】（）()]+', keyword.lower()))
    kw_words.discard('')
    if not kw_words:
        return True
    title_lower = result_title.lower()
    matched = sum(1 for w in kw_words if w in title_lower)
    return (matched / len(kw_words)) >= threshold


# ─── 目当ての賞を 1 つだけ売っている出品か ─────────────────────────────────────
# app/lib/priceMatch.ts の isSingleItemListing と同じ判定（直すときは両方）。
# まとめ売り（「A賞 … B賞 …」「他多数」「3種」）や、フィギュアの賞に混ざる同じキャラのグッズを外す（2026-11-28）。

GRADE_PATTERN = re.compile(r'(?<![a-z])[a-z]賞|ラストワン賞|ダブルチャンス賞')
BUNDLE_PATTERNS = [re.compile(p) for p in [
    r'セット', r'まとめ', r'他多数', r'大量', r'一括', r'コンプ', r'全\d*種', r'各種',
    r'(?:[2-9]|\d{2,})(?:種|点|個|体)', r'\+', r'×\d',
]]


def normalize_for_match(text: str) -> str:
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text).lower())


# 賞の名前の2文字ずつの並びのうち、出品のタイトルに入っている割合（2026-12-28）
ITEM_MIN_COVERAGE = 0.5
ITEM_MIN_COVERAGE_WITH_GRADE = 0.25
SYMBOLS_RE = re.compile(r'[()［］\[\]「」『』【】〈〉・/&!?~〜:,.\'"#＊*_\-‐―]')


def strip_symbols(text: str) -> str:
    return SYMBOLS_RE.sub('', normalize_for_match(text))


def item_coverage(item: str, title: str) -> float:
    if len(item) < 2:
        return 1.0 if item and item in title else 0.0
    hit = sum(1 for i in range(len(item) - 1) if item[i:i + 2] in title)
    return hit / (len(item) - 1)


# フィギュアやぬいぐるみの型の名前。出品では「童磨 MASTERLISE」を「童磨 フィギュア」と書く人が多い
FIGURE_LINE_RE = re.compile(r'masterlise|expiece|gracemaster|masterelive|revible|sofvics?|displayful|dioramiquemaster|monsterlise|gigant|megaimpact|bustisan|acllect|potepotte|plus|extra')


def prize_coverage(item_name: str, listing_title: str) -> float:
    """賞の名前のままと、型の名前を外した名前の、入っている割合の高い方"""
    item = strip_symbols(item_name)
    title = strip_symbols(listing_title)
    core = FIGURE_LINE_RE.sub('', item)
    return max(item_coverage(item, title), item_coverage(core, title) if len(core) >= 2 and core != item else 0.0)


# くじの番号（「Part7」「vol.2」「第2弾」）
KUJI_NUMBER_RE = re.compile(r'(?<![a-z])(?:part|vol)\.?\s*(\d+)|第?\s*(\d+)\s*弾')


def kuji_numbers(text: str) -> list:
    return [str(int(m.group(1) or m.group(2))) for m in KUJI_NUMBER_RE.finditer(unicodedata.normalize('NFKC', text).lower())]


def listed_grades(listing_title: str) -> list:
    """出品のタイトルにある賞の記号。空白を消す前に探す（消すと「ANNIVERSARY E賞」が「anniversarye賞」になる）"""
    return [m.group(0) for m in GRADE_PATTERN.finditer(unicodedata.normalize('NFKC', listing_title).lower())]


def is_single_item_listing(listing_title: str, grade: str, item_name: str, siblings=None, kuji_title: str = '') -> bool:
    """siblings：同じくじの賞の (等級, 賞の名前) の一覧。kuji_title：くじの名前"""
    title = normalize_for_match(listing_title)
    target = normalize_for_match(grade or '')
    item = normalize_for_match(item_name)
    # ほかの賞の記号が入っている出品は、まとめ売りか別の賞
    grades = listed_grades(listing_title)
    if any(g != target for g in grades):
        return False
    # くじの番号がちがう出品は、同じ作品の別の弾
    own = kuji_numbers(kuji_title)
    if own:
        listed = kuji_numbers(listing_title)
        if listed and not any(n in own for n in listed):
            return False
    # ラストワン賞は上の賞の色違いのことが多いので、「ラストワン」の有無で分ける
    target_is_last = 'ラストワン' in target
    if target_is_last != ('ラストワン' in title):
        return False
    # どの賞の出品かがわかるものだけ。賞の名前の半分以上か、賞の記号と賞の名前の4分の1以上（2026-12-28）
    has_grade = target != '' and target in grades
    coverage = prize_coverage(item_name, listing_title)
    if coverage < ITEM_MIN_COVERAGE and not (has_grade and coverage >= ITEM_MIN_COVERAGE_WITH_GRADE):
        return False
    # 等級の書いていない出品は、同じくじのほかの賞の方がよく合うなら外す（ラストワン賞どうし・それ以外どうしでくらべる）
    if not has_grade and any(('ラストワン' in normalize_for_match(g)) == target_is_last and prize_coverage(n, listing_title) > coverage
                             for g, n in (siblings or [])):
        return False
    # フィギュアの賞に、フィギュアでない出品を混ぜない
    if 'フィギュア' in item and 'フィギュア' not in title and 'figure' not in title:
        return False
    # まとめ売りの言葉。賞の名前そのものに入っている言葉（例：「缶バッジ＆フォトカードセット」）は見ない
    return all(p.search(item) or not p.search(title) for p in BUNDLE_PATTERNS)


# ─── 駿河屋スクレイピング ────────────────────────────────────────────────────

def fetch_surugaya_price(keyword: str, grade: str, item_name: str, ctx: dict) -> Optional[int]:
    """
    駿河屋の検索結果から関連商品の最安値を返す。
    - 全結果の中からタイトルが関連しているものだけ価格を拾う
    - 関連する商品が1件もなければ None を返す
    """
    search_url = f"https://www.suruga-ya.jp/search?search_word={quote(keyword)}"
    try:
        res = requests.get(search_url, headers=WEB_HEADERS, timeout=12)
        if res.status_code != 200:
            return None
        soup = BeautifulSoup(res.text, "html.parser")

        items = soup.select("ul.itemList li")
        if not items:
            return None

        prices = []
        for item in items[:5]:  # 上位5件を対象に
            title_el = item.select_one("p.itemName")
            if not title_el:
                continue
            result_title = title_el.get_text(strip=True)
            if not is_relevant(keyword, result_title) or not is_single_item_listing(result_title, grade, item_name, **ctx):
                continue  # 関連しない商品・まとめ売りはスキップ

            # 価格取得（class に "price" を含む要素）
            for el in item.select("[class*='price']"):
                text = el.get_text(strip=True)
                m = re.search(r'(\d{1,3}(?:,\d{3})*)', text)
                if m:
                    val = int(m.group(1).replace(',', ''))
                    if PRICE_MIN <= val <= PRICE_MAX:
                        prices.append(val)

        # 中央値を採用（最安値は関係ない安い商品を拾いやすいため）
        return int(median(prices)) if prices else None

    except Exception as e:
        print(f"    駿河屋エラー ({keyword}): {e}")
        return None


# ─── Yahoo! ショッピング API ─────────────────────────────────────────────────

def fetch_yahoo_price(keyword: str, grade: str, item_name: str, ctx: dict) -> Optional[int]:
    """
    Yahoo! ショッピング API で価格を取得する（YAHOO_APP_ID が必要）。
    安い順の最初の 1 件だと、同じキャラの安いグッズを拾って低く出る（2026-11-28、To LOVEる A賞 1,180 円）。
    おすすめ順の 20 件から、目当ての賞を 1 つだけ売っている出品の中央値を取る（app/api/market-price と同じ）。
    """
    if not YAHOO_APP_ID:
        return None
    try:
        res = requests.get(
            "https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch",
            params={
                "appid": YAHOO_APP_ID,
                "query": keyword,
                "results": 20,
                "sort": "-score",   # おすすめ順
            },
            timeout=12,
        )
        if res.status_code != 200:
            return None
        data = res.json()
        prices = []
        for hit in data.get("hits", []):
            price = hit.get("price")
            name = hit.get("name", "")
            if price and PRICE_MIN <= price <= PRICE_MAX and is_relevant(keyword, name) and is_single_item_listing(name, grade, item_name, **ctx):
                prices.append(price)
        return int(median(prices)) if prices else None
    except Exception as e:
        print(f"    Yahoo APIエラー ({keyword}): {e}")
        return None


# ─── メイン ──────────────────────────────────────────────────────────────────

def main():
    kuji_rows = get_kuji_rows()
    kuji_titles = {row["id"]: row["title"] for row in kuji_rows}
    release_dates = {row["id"]: row.get("release_at") for row in kuji_rows}
    unpriced = get_unpriced_prizes()
    prizes = pick_today(unpriced, release_dates, datetime.now(JST).date())
    print(f"market_price 未設定の賞: {len(unpriced)}件（今日試すのは {len(prizes)}件）")

    if not prizes:
        print("処理対象なし。終了します。")
        return

    updated = 0
    skipped = 0
    yahoo_used = 0
    sibling_cache = {}

    for prize in prizes:
        kuji_title = kuji_titles.get(prize["kuji_id"], "")
        grade = prize.get("grade") or ""
        item_name = extract_item_name(prize["name"])
        keyword = build_search_keyword(prize["name"], kuji_title, grade)
        ctx = {"siblings": get_siblings(prize["kuji_id"], sibling_cache), "kuji_title": kuji_title}

        # ① 駿河屋
        price = fetch_surugaya_price(keyword, grade, item_name, ctx)
        source = "駿河屋"

        # ② Yahoo フォールバック
        if price is None and YAHOO_APP_ID:
            time.sleep(0.5)
            price = fetch_yahoo_price(keyword, grade, item_name, ctx)
            if price:
                source = "Yahoo"
                yahoo_used += 1

        if price:
            ok = update_market_price(prize["id"], price)
            status = "✅" if ok else "⚠️"
            print(f"  {status} [{prize['grade']}] {prize['name']}  →  ¥{price:,}  [{source}]  ({keyword})")
            if ok:
                updated += 1
        else:
            print(f"  -  [{prize['grade']}] {prize['name']}  価格未取得  ({keyword})")
            skipped += 1

        time.sleep(1.2)

    print(f"\n完了: {updated}件更新 / {skipped}件スキップ（Yahoo使用: {yahoo_used}件）")


if __name__ == "__main__":
    main()
